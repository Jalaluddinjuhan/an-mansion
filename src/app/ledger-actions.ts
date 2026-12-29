"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db, isLocalDb } from "@/lib/db";
import { NUMERIC_FIELDS, type LedgerRow, MONTH_NAMES, syncAdvance, syncMonthToDerived } from "@/lib/ledger";
import { syncFromExcelIfChanged, syncToExcel } from "@/lib/sheet-sync";

async function pushExcel(sql: ReturnType<typeof db>) {
  return isLocalDb() ? syncToExcel(sql) : { ok: true };
}

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

function amount(f: FormData, k: string): number {
  const raw = text(f, k).replace(/,/g, "");
  if (!raw) return 0;
  const v = Number(raw);
  if (!Number.isFinite(v) || v < 0 || v > 100_000_000) throw new Error("Invalid amount");
  return Math.round(v * 100) / 100;
}

function yearMonth(f: FormData) {
  const year = Number(text(f, "year"));
  const month = Number(text(f, "month"));
  if (!Number.isInteger(year) || year < 2020 || year > 2100 || !Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error("Invalid year or month");
  }
  return { year, month };
}

export async function saveMonth(f: FormData) {
  const admin = await requireUser("admin");
  const { year, month } = yearMonth(f);
  const row: LedgerRow = {
    year, month, month_name: MONTH_NAMES[month - 1],
    b1_rent: 0, b1_gas: 0, c1_rent: 0, c1_gas: 0,
    gas: 0, wasa: 0, electric: 0, bank: 0, city: 0, maintenance: 0,
    description: text(f, "description"), note: text(f, "note"),
  };
  for (const k of NUMERIC_FIELDS) row[k] = amount(f, k);

  const sql = db();
  await sql`
    insert into ledger_months (year, month, month_name, b1_rent, b1_gas, c1_rent, c1_gas,
      gas, wasa, electric, bank, city, maintenance, description, note)
    values (${year}, ${month}, ${row.month_name}, ${row.b1_rent}, ${row.b1_gas}, ${row.c1_rent}, ${row.c1_gas},
      ${row.gas}, ${row.wasa}, ${row.electric}, ${row.bank}, ${row.city}, ${row.maintenance},
      ${row.description}, ${row.note})
    on conflict (year, month) do update set
      month_name = excluded.month_name, b1_rent = excluded.b1_rent, b1_gas = excluded.b1_gas,
      c1_rent = excluded.c1_rent, c1_gas = excluded.c1_gas, gas = excluded.gas, wasa = excluded.wasa,
      electric = excluded.electric, bank = excluded.bank, city = excluded.city,
      maintenance = excluded.maintenance, description = excluded.description, note = excluded.note`;
  await syncMonthToDerived(sql, row);
  const synced = await pushExcel(sql);
  await sql`insert into activity_logs (user_id, action, table_name, record_id)
    values (${admin.id}, 'save sheet month', 'ledger_months', ${year * 100 + month})`;
  revalidatePath("/", "layout");
  redirect(`/ledger?year=${year}&${synced.ok ? "ok=saved" : "error=excel-locked"}`);
}

export async function clearMonth(f: FormData) {
  const admin = await requireUser("admin");
  const { year, month } = yearMonth(f);
  const sql = db();
  await sql`delete from ledger_months where year = ${year} and month = ${month}`;
  await syncMonthToDerived(sql, {
    year, month, month_name: MONTH_NAMES[month - 1],
    b1_rent: 0, b1_gas: 0, c1_rent: 0, c1_gas: 0,
    gas: 0, wasa: 0, electric: 0, bank: 0, city: 0, maintenance: 0,
    description: "", note: "",
  });
  const synced = await pushExcel(sql);
  await sql`insert into activity_logs (user_id, action, table_name, record_id)
    values (${admin.id}, 'clear sheet month', 'ledger_months', ${year * 100 + month})`;
  revalidatePath("/", "layout");
  redirect(`/ledger?year=${year}&${synced.ok ? "ok=saved" : "error=excel-locked"}`);
}

export async function saveMeta(f: FormData) {
  const admin = await requireUser("admin");
  const advance = amount(f, "advance");
  const note = text(f, "note");
  const footnote = text(f, "footnote");
  const sql = db();
  for (const [key, value] of [["advance", String(advance)], ["note", note], ["footnote", footnote]] as const) {
    await sql`insert into ledger_meta (key, value) values (${key}, ${value})
      on conflict (key) do update set value = excluded.value`;
  }
  await syncAdvance(sql, advance);
  const synced = await pushExcel(sql);
  await sql`insert into activity_logs (user_id, action, table_name, record_id)
    values (${admin.id}, 'update sheet summary', 'ledger_meta', 1)`;
  revalidatePath("/", "layout");
  redirect(`/ledger?year=${Number(text(f, "year")) || 2026}&${synced.ok ? "ok=saved" : "error=excel-locked"}`);
}

export async function syncNow(f: FormData) {
  const admin = await requireUser("admin");
  const sql = db();
  const year = Number(text(f, "year")) || 2026;
  let synced = { ok: true };
  if (isLocalDb()) {
    await syncFromExcelIfChanged(sql);
    synced = await syncToExcel(sql);
  }
  await sql`insert into activity_logs (user_id, action, table_name, record_id)
    values (${admin.id}, 'sync Excel', 'ledger_meta', 1)`;
  revalidatePath("/", "layout");
  redirect(`/ledger?year=${year}&${synced.ok ? "ok=saved" : "error=excel-locked"}`);
}
