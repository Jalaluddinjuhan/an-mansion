import type { Sql } from "./db";

export const CREDIT_FIELDS = ["b1_rent", "b1_gas", "c1_rent", "c1_gas"] as const;
export const DEBIT_FIELDS = ["gas", "wasa", "electric", "bank", "city", "maintenance"] as const;
export const NUMERIC_FIELDS = [...CREDIT_FIELDS, ...DEBIT_FIELDS] as const;

export type LedgerRow = {
  year: number;
  month: number;
  month_name: string;
  b1_rent: number; b1_gas: number; c1_rent: number; c1_gas: number;
  gas: number; wasa: number; electric: number; bank: number; city: number; maintenance: number;
  description: string;
  note: string;
};
export type ComputedMonth = LedgerRow & {
  total_credit: number; total_debit: number; total_net: number; balance: number;
};
export type Ledger = {
  months: ComputedMonth[];
  advance: number;
  balance: number;
  withAdvance: number;
  credit: number;
  debit: number;
  note: string;
  footnote: string;
};

export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];
export const n = (v: unknown) => Number(v ?? 0);
export const pad = (v: number) => String(v).padStart(2, "0");

export function asLedgerRow(r: Record<string, unknown>): LedgerRow {
  const out: Record<string, unknown> = { year: Number(r.year), month: Number(r.month), month_name: String(r.month_name) };
  for (const k of NUMERIC_FIELDS) out[k] = n(r[k]);
  out.description = String(r.description ?? "");
  out.note = String(r.note ?? "");
  return out as unknown as LedgerRow;
}

export function computeLedger(rows: LedgerRow[], advance = 0, note = "", footnote = ""): Ledger {
  let balance = 0;
  let credit = 0;
  let debit = 0;
  const months: ComputedMonth[] = rows.map((r) => {
    const total_credit = CREDIT_FIELDS.reduce((s, k) => s + r[k], 0);
    const total_debit = DEBIT_FIELDS.reduce((s, k) => s + r[k], 0);
    balance += total_credit - total_debit;
    credit += total_credit;
    debit += total_debit;
    return { ...r, total_credit, total_debit, total_net: total_credit - total_debit, balance };
  });
  return { months, advance, balance, withAdvance: balance + advance, credit, debit, note, footnote };
}

export async function loadLedger(sql: Sql): Promise<Ledger> {
  const rows = await sql`select * from ledger_months order by year, month`;
  const meta = await sql`select key, value from ledger_meta`;
  const get = (k: string) => String(meta.find((m) => m.key === k)?.value ?? "");
  return computeLedger(rows.map(asLedgerRow), n(get("advance")), get("note"), get("footnote"));
}

async function tenancyId(sql: Sql, code: string): Promise<number> {
  const [active] = await sql`select id from tenancies
    where unit_id = (select id from units where code = ${code}) and end_date is null order by id desc limit 1`;
  if (active) return Number(active.id);
  const [created] = await sql`insert into tenancies (unit_id, tenant_name, start_date)
    select id, ${`Tenant ${code}`}, '2022-01-01'::date from units where code = ${code} returning id`;
  return Number(created.id);
}

// Rebuilds the derived rent/expense/bank rows for one sheet month. Manual entries (ledger_month is null) stay untouched.
export async function syncMonthToDerived(sql: Sql, m: LedgerRow) {
  const day = `${m.year}-${pad(m.month)}-01`;
  await sql`delete from payments where charge_id in (select id from charges where ledger_month = ${day}::date)`;
  await sql`delete from charges where ledger_month = ${day}::date`;
  await sql`delete from expenses where ledger_month = ${day}::date`;
  await sql`delete from bank_deposits where ledger_month = ${day}::date`;

  for (const [code, rent, gasBill] of [["B1", m.b1_rent, m.b1_gas], ["C1", m.c1_rent, m.c1_gas]] as const) {
    const tid = await tenancyId(sql, code);
    for (const [type, amount] of [["rent", rent], ["gas", gasBill]] as const) {
      if (amount <= 0) continue;
      // If the sheet now records this payment, drop the placeholder unpaid charge seeded outside the sheet.
      await sql`delete from charges where tenancy_id = ${tid} and month = ${day}::date
        and type = ${type} and note = 'auto-unpaid'`;
      const [c] = await sql`insert into charges (tenancy_id, month, type, amount, ledger_month)
        values (${tid}, ${day}::date, ${type}, ${amount}, ${day}::date)
        on conflict (tenancy_id, month, type) do update
          set amount = excluded.amount, ledger_month = excluded.ledger_month
        returning id`;
      await sql`delete from payments where charge_id = ${c.id as number}`;
      await sql`insert into payments (charge_id, paid_on, amount, method)
        values (${c.id as number}, ${day}::date, ${amount}, 'cash')`;
    }
  }

  for (const [name, amount] of [
    ["Gas", m.gas], ["WASA", m.wasa], ["Electric", m.electric],
    ["City Corporation", m.city], ["Maintenance", m.maintenance],
  ] as const) {
    if (amount <= 0) continue;
    await sql`insert into expenses (category_id, spent_on, amount, description, ledger_month)
      select id, ${day}::date, ${amount}, ${name === "Maintenance" ? m.description : ""}, ${day}::date
      from expense_categories where name = ${name}`;
  }

  if (m.bank > 0) {
    await sql`insert into bank_deposits (deposited_on, amount, ledger_month)
      values (${day}::date, ${m.bank}, ${day}::date)`;
  }
}

export async function syncAdvance(sql: Sql, advance: number) {
  await sql`delete from advances where ledger_synced`;
  const b1Advance = Math.min(11500, advance);
  const c1Advance = advance - b1Advance;
  for (const [code, amount] of [["B1", b1Advance], ["C1", c1Advance]] as const) {
    if (amount <= 0) continue;
    await sql`insert into advances (tenancy_id, entry_date, type, amount, ledger_synced)
      select id, '2026-10-01'::date, 'received', ${amount}, true
      from tenancies where unit_id = (select id from units where code = ${code}) and end_date is null limit 1`;
  }
}

export async function syncAllToDerived(sql: Sql) {
  const { months, advance } = await loadLedger(sql);
  for (const code of ["B1", "C1"] as const) {
    const tid = await tenancyId(sql, code);
    let prev: number | null = null;
    for (const m of months) {
      const amount = code === "B1" ? m.b1_rent : m.c1_rent;
      if (amount > 0 && amount !== prev) {
        await sql`insert into rent_rates (tenancy_id, amount, effective_from)
          values (${tid}, ${amount}, ${`${m.year}-${pad(m.month)}-01`}::date)
          on conflict (tenancy_id, effective_from) do update set amount = excluded.amount`;
      }
      prev = amount;
    }
  }
  for (const m of months) await syncMonthToDerived(sql, m);
  await syncAdvance(sql, advance);
}
