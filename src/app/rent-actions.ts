"use server";

import { del } from "@vercel/blob";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

// Every form sends "back" (the page to return to). Only our own pages are allowed.
function back(f: FormData, result: string): never {
  const path = text(f, "back");
  const safe = /^\/(units|rent(\?month=\d{4}-\d{2})?)$/.test(path) ? path : "/";
  revalidatePath("/", "layout");
  redirect(`${safe}${safe.includes("?") ? "&" : "?"}${result}`);
}

function num(f: FormData, k: string, min = 0) {
  const raw = text(f, k);
  const n = Number(raw);
  if (!raw || !Number.isFinite(n) || n < min || n > 100_000_000) back(f, "error=invalid");
  return Math.round(n * 100) / 100;
}

function date(f: FormData, k: string) {
  const v = text(f, k);
  const d = new Date(`${v}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) {
    back(f, "error=invalid");
  }
  return v;
}

async function log(userId: number, action: string, table: string, id: unknown) {
  await db()`insert into activity_logs (user_id, action, table_name, record_id)
    values (${userId}, ${action}, ${table}, ${id as number})`;
}

export async function addUnit(f: FormData) {
  const admin = await requireUser("admin");
  const code = text(f, "code").toUpperCase();
  const floor = num(f, "floor");
  if (!code || !Number.isInteger(floor)) back(f, "error=invalid");
  const [row] = await db()`insert into units (floor, code, owner_occupied)
    values (${floor}, ${code}, ${f.get("owner") === "on"})
    on conflict (code) do nothing returning id`;
  if (!row) back(f, "error=taken");
  await log(admin.id, "create", "units", row.id);
  back(f, "ok=saved");
}

export async function startTenancy(f: FormData) {
  const admin = await requireUser("admin");
  const unit = num(f, "unit_id", 1);
  const name = text(f, "tenant_name");
  const phone = text(f, "phone") || null;
  const start = date(f, "start_date");
  const rent = num(f, "rent");
  const advance = text(f, "advance") ? num(f, "advance") : 0;
  if (!name) back(f, "error=invalid");
  // one statement, so tenant, rent and advance are saved together or not at all
  const [row] = await db()`
    with t as (
      insert into tenancies (unit_id, tenant_name, phone, start_date)
      select id, ${name}, ${phone}, ${start}::date from units u
      where u.id = ${unit} and not u.owner_occupied
        and not exists (select 1 from tenancies x where x.unit_id = u.id
          and (x.end_date is null or x.end_date >= ${start}::date))
      returning id
    ), r as (
      insert into rent_rates (tenancy_id, amount, effective_from)
      select id, ${rent}::numeric, date_trunc('month', ${start}::date)::date from t
    ), a as (
      insert into advances (tenancy_id, entry_date, type, amount)
      select id, ${start}::date, 'received', ${advance}::numeric from t where ${advance}::numeric > 0
    )
    select id from t`;
  if (!row) back(f, "error=occupied");
  await log(admin.id, "create", "tenancies", row.id);
  back(f, "ok=saved");
}

export async function endTenancy(f: FormData) {
  const admin = await requireUser("admin");
  const id = num(f, "tenancy_id", 1);
  const end = date(f, "end_date");
  const [row] = await db()`update tenancies set end_date = ${end}::date
    where id = ${id} and end_date is null and start_date <= ${end}::date returning id`;
  if (!row) back(f, "error=invalid");
  await log(admin.id, "end", "tenancies", id);
  back(f, "ok=saved");
}

export async function changeRent(f: FormData) {
  const admin = await requireUser("admin");
  const id = num(f, "tenancy_id", 1);
  const amount = num(f, "amount");
  const month = text(f, "month");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) back(f, "error=invalid");
  await db()`insert into rent_rates (tenancy_id, amount, effective_from)
    values (${id}, ${amount}, ${month + "-01"})
    on conflict (tenancy_id, effective_from) do update set amount = excluded.amount`;
  await log(admin.id, "change rent", "tenancies", id);
  back(f, "ok=saved");
}

export async function linkLogin(f: FormData) {
  const admin = await requireUser("admin");
  const id = num(f, "tenancy_id", 1);
  const userId = text(f, "user_id") ? num(f, "user_id", 1) : null;
  await db()`update tenancies set user_id = ${userId}::int
    where id = ${id} and (${userId}::int is null
      or exists (select 1 from users where id = ${userId}::int and role = 'tenant'))`;
  await log(admin.id, "link login", "tenancies", id);
  back(f, "ok=saved");
}

export async function addAdvance(f: FormData) {
  const admin = await requireUser("admin");
  const id = num(f, "tenancy_id", 1);
  const amount = num(f, "amount", 0.01);
  const day = date(f, "entry_date");
  const type = text(f, "type");
  if (type !== "received" && type !== "refunded") back(f, "error=invalid");
  // a refund cannot be more than the advance we hold
  const [row] = await db()`
    insert into advances (tenancy_id, entry_date, type, amount)
    select ${id}::int, ${day}::date, ${type}::text, ${amount}::numeric
    where ${type}::text = 'received' or ${amount}::numeric <= (
      select coalesce(sum(case when type = 'received' then amount else -amount end), 0)
      from advances where tenancy_id = ${id}::int)
    returning id`;
  if (!row) back(f, "error=advance");
  await log(admin.id, type, "advances", row.id);
  back(f, "ok=saved");
}

export async function createCharges(f: FormData) {
  const admin = await requireUser("admin");
  const month = text(f, "month");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) back(f, "error=invalid");
  const first = month + "-01";
  const rows = await db()`
    insert into charges (tenancy_id, month, type, amount)
    select t.id, ${first}::date, 'rent', r.amount
    from tenancies t
    join lateral (select amount from rent_rates
      where tenancy_id = t.id and effective_from <= ${first}::date
      order by effective_from desc limit 1) r on true
    where t.start_date < ${first}::date + interval '1 month'
      and (t.end_date is null or t.end_date >= ${first}::date)
    on conflict (tenancy_id, month, type) do nothing
    returning id`;
  for (const r of rows) await log(admin.id, "create", "charges", r.id);
  back(f, `ok=created`);
}

export async function editCharge(f: FormData) {
  const admin = await requireUser("admin");
  const id = num(f, "charge_id", 1);
  const amount = num(f, "amount");
  const discount = num(f, "discount");
  const note = text(f, "note") || null;
  // the new total cannot be less than what is already paid
  const [row] = await db()`update charges set amount = ${amount}, discount = ${discount}, note = ${note}
    where id = ${id} and ${discount}::numeric <= ${amount}::numeric
      and ${amount}::numeric - ${discount}::numeric >=
        (select coalesce(sum(amount), 0) from payments where charge_id = ${id})
    returning id`;
  if (!row) back(f, "error=invalid");
  await log(admin.id, "edit", "charges", id);
  back(f, "ok=saved");
}

export async function addPayment(f: FormData) {
  const admin = await requireUser("admin");
  const id = num(f, "charge_id", 1);
  const amount = num(f, "amount", 0.01);
  const day = date(f, "paid_on");
  const method = text(f, "method");
  if (method !== "cash" && method !== "advance") back(f, "error=invalid");
  // not more than the due; from advance, not more than the advance held
  const [row] = await db()`
    with c as (
      select c.id, c.tenancy_id from charges c
      where c.id = ${id}
        and ${amount}::numeric <= c.amount - c.discount -
          (select coalesce(sum(amount), 0) from payments where charge_id = c.id)
        and (${method}::text = 'cash' or ${amount}::numeric <= (
          select coalesce(sum(case when type = 'received' then amount else -amount end), 0)
          from advances where tenancy_id = c.tenancy_id))
    ), p as (
      insert into payments (charge_id, paid_on, amount, method)
      select id, ${day}::date, ${amount}::numeric, ${method}::text from c returning id
    ), a as (
      insert into advances (tenancy_id, entry_date, type, amount, payment_id)
      select c.tenancy_id, ${day}::date, 'adjusted', ${amount}::numeric, p.id from c, p
      where ${method}::text = 'advance'
    )
    select id from p`;
  if (!row) back(f, method === "advance" ? "error=advance" : "error=toomuch");
  await log(admin.id, "create", "payments", row.id);
  back(f, "ok=saved");
}

export async function deletePayment(f: FormData) {
  const admin = await requireUser("admin");
  const id = num(f, "payment_id", 1);
  await db()`with a as (delete from advances where payment_id = ${id})
    delete from payments where id = ${id}`;
  await log(admin.id, "delete", "payments", id);
  back(f, "ok=saved");
}

// Correct a typing mistake. This is not a rent increase (use "Change rent" for that).
export async function editTenancy(f: FormData) {
  const admin = await requireUser("admin");
  const id = num(f, "tenancy_id", 1);
  const name = text(f, "tenant_name");
  const phone = text(f, "phone") || null;
  const start = date(f, "start_date");
  const rent = num(f, "rent");
  if (!name) back(f, "error=invalid");
  // latest rent is corrected; unpaid charges made with the wrong amount are corrected too
  const [row] = await db()`
    with ok as (
      select t.id, t.start_date as old_start from tenancies t
      where t.id = ${id}
        and (t.end_date is null or t.end_date >= ${start}::date)
        and not exists (select 1 from charges c where c.tenancy_id = t.id
          and c.month < date_trunc('month', ${start}::date)::date)
        and not exists (select 1 from tenancies x where x.unit_id = t.unit_id and x.id <> t.id
          and x.start_date < t.start_date and x.end_date >= ${start}::date)
    ), old as (
      select r.id, r.amount, r.effective_from from rent_rates r join ok on ok.id = r.tenancy_id
      order by r.effective_from desc limit 1
    ), first as (
      select r.id from rent_rates r join ok on ok.id = r.tenancy_id order by r.effective_from limit 1
    ), t as (
      update tenancies set tenant_name = ${name}, phone = ${phone}, start_date = ${start}::date
      where id in (select id from ok) returning id
    ), r as (
      update rent_rates set
        amount = case when id in (select id from old) then ${rent}::numeric else amount end,
        effective_from = case when id in (select id from first)
          then date_trunc('month', ${start}::date)::date else effective_from end
      where id in (select id from old union select id from first)
    ), c as (
      update charges set amount = ${rent}::numeric
      where tenancy_id in (select id from ok) and type = 'rent' and discount <= ${rent}::numeric
        and amount = (select amount from old) and month >= (select effective_from from old)
        and not exists (select 1 from payments p where p.charge_id = charges.id)
    )
    select id from t`;
  if (!row) back(f, "error=invalid");
  await log(admin.id, "edit", "tenancies", id);
  back(f, "ok=saved");
}

// amount 0 removes the entry
export async function editAdvance(f: FormData) {
  const admin = await requireUser("admin");
  const id = num(f, "advance_id", 1);
  const amount = f.get("remove") ? 0 : num(f, "amount");
  // entries made by a payment are changed from the Rent page; advance held must not go below 0
  const check = await db()`
    select a.id from advances a
    where a.id = ${id} and a.type <> 'adjusted' and (
      select coalesce(sum(case when x.type = 'received' then 1 else -1 end *
        case when x.id = a.id then ${amount}::numeric else x.amount end), 0)
      from advances x where x.tenancy_id = a.tenancy_id) >= 0`;
  if (!check.length) back(f, "error=advance");
  if (amount === 0) await db()`delete from advances where id = ${id}`;
  else await db()`update advances set amount = ${amount} where id = ${id}`;
  await log(admin.id, amount === 0 ? "delete" : "edit", "advances", id);
  back(f, "ok=saved");
}

// Only for a wrong entry: not allowed once any payment exists.
export async function deleteTenancy(f: FormData) {
  const admin = await requireUser("admin");
  const id = num(f, "tenancy_id", 1);
  const files = await db()`select file_url from tenant_documents where tenancy_id = ${id}`;
  const [row] = await db()`
    with ok as (
      select id from tenancies t where t.id = ${id} and not exists (
        select 1 from payments p join charges c on c.id = p.charge_id where c.tenancy_id = t.id)
    ), a as (delete from advances where tenancy_id in (select id from ok)
    ), c as (delete from charges where tenancy_id in (select id from ok)
    ), r as (delete from rent_rates where tenancy_id in (select id from ok))
    delete from tenancies where id in (select id from ok) returning id`;
  if (!row) back(f, "error=haspayment");
  for (const x of files) {
    try { await del(x.file_url as string); } catch (e) { console.error(e); }
  }
  await log(admin.id, "delete", "tenancies", id);
  back(f, "ok=saved");
}

// Move the date a tenant moved in. Rent months move between this tenant and the one before.
export async function changeStart(f: FormData) {
  const admin = await requireUser("admin");
  const id = num(f, "tenancy_id", 1);
  const start = date(f, "start_date");
  const month = start.slice(0, 7) + "-01";
  const sql = db();
  const [t] = await sql`select unit_id, to_char(start_date, 'YYYY-MM-DD') as start,
    to_char(end_date, 'YYYY-MM-DD') as end from tenancies where id = ${id}`;
  if (!t || (t.end && start > t.end)) back(f, "error=invalid");
  const [prev] = await sql`select id, to_char(start_date, 'YYYY-MM-DD') as start from tenancies
    where unit_id = ${t.unit_id} and id <> ${id} and start_date < ${t.start}::date
    order by start_date desc limit 1`;
  const prevId = (prev?.id as number) ?? 0;
  if (prev && month.slice(0, 7) <= (prev.start as string).slice(0, 7)) back(f, "error=prevtenant");

  // months that would change hands
  const moved = await sql`select c.id, c.tenancy_id,
      exists (select 1 from payments p where p.charge_id = c.id and p.method = 'advance') as from_advance
    from charges c
    where (c.tenancy_id = ${id} and c.month < ${month}::date)
       or (c.tenancy_id = ${prevId} and c.month >= ${month}::date)`;
  if (moved.some((c) => c.from_advance)) back(f, "error=advancemonth");
  if (!prev && moved.length) back(f, "error=nobefore");
  const later = start > (t.start as string);

  const rebuild = (tid: number) => [
    sql`delete from rent_rates where tenancy_id = ${tid}
      and effective_from <= (select max(month) from charges where tenancy_id = ${tid} and type = 'rent')`,
    sql`insert into rent_rates (tenancy_id, amount, effective_from)
      select ${tid}::int, amount,
        case when n = 1 then (select date_trunc('month', start_date)::date from tenancies where id = ${tid}) else month end
      from (select month, amount, lag(amount) over (order by month) as before,
              row_number() over (order by month) as n
            from charges where tenancy_id = ${tid} and type = 'rent') x
      where before is distinct from amount
      on conflict (tenancy_id, effective_from) do update set amount = excluded.amount`,
  ];

  await sql.transaction([
    sql`update tenancies set end_date = case when end_date >= ${start}::date or ${later}::boolean
        then ${start}::date - 1 else end_date end where id = ${prevId}`,
    sql`update tenancies set start_date = ${start}::date where id = ${id}`,
    sql`update charges set tenancy_id = case when month < ${month}::date then ${prevId}::int else ${id}::int end
      where (tenancy_id = ${id} and month < ${month}::date)
         or (tenancy_id = ${prevId} and month >= ${month}::date)`,
    sql`update rent_rates set effective_from = ${month}::date
      where tenancy_id = ${id} and not exists (select 1 from charges where tenancy_id = ${id} and type = 'rent')
        and effective_from = date_trunc('month', ${t.start}::date)::date`,
    ...rebuild(id),
    ...(prevId ? rebuild(prevId) : []),
  ]);
  await log(admin.id, "change start date", "tenancies", id);
  back(f, "ok=saved");
}
