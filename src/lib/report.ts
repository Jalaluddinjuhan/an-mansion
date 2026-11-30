import { db } from "./db";

export const reportYear = (v: string | null | undefined) =>
  /^20\d{2}$/.test(v ?? "") ? Number(v) : Number(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" }).slice(0, 4));

// Income = rent received (cash or from advance). Net = income - expense - bank deposit.
export async function yearReport(year: number) {
  const from = `${year}-01-01`;
  const sql = db();
  const [open] = await sql`select
    (select coalesce(sum(amount), 0) from payments where paid_on < ${from})
    - (select coalesce(sum(amount), 0) from expenses where spent_on < ${from})
    - (select coalesce(sum(amount), 0) from bank_deposits where deposited_on < ${from}) as balance`;
  const entries = await sql`
    select to_char(day, 'YYYY-MM-DD') as day, kind, name, details, amount from (
      select p.paid_on as day, 'Income' as kind, u.code || ' ' || c.type as name,
        t.tenant_name || ', ' || to_char(c.month, 'Mon YYYY') as details, p.amount
      from payments p join charges c on c.id = p.charge_id
        join tenancies t on t.id = c.tenancy_id join units u on u.id = t.unit_id
      union all
      select e.spent_on, 'Expense', x.name, coalesce(e.description, ''), e.amount
      from expenses e join expense_categories x on x.id = e.category_id
      union all
      select deposited_on, 'Bank deposit', 'Bank', coalesce(note, ''), amount from bank_deposits
    ) q
    where day >= ${from}::date and day < ${from}::date + interval '1 year'
    order by day, kind`;

  let balance = Number(open.balance);
  const months = Array.from({ length: 12 }, (_, i) => {
    const key = `${year}-${String(i + 1).padStart(2, "0")}`;
    const sum = (kind: string) => entries
      .filter((e) => e.kind === kind && (e.day as string).startsWith(key))
      .reduce((n, e) => n + Number(e.amount), 0);
    const income = sum("Income"), expense = sum("Expense"), deposit = sum("Bank deposit");
    balance += income - expense - deposit;
    return { key, income, expense, deposit, balance, empty: !income && !expense && !deposit };
  });
  const categories = new Map<string, number>();
  for (const e of entries) {
    if (e.kind === "Expense") categories.set(e.name as string, (categories.get(e.name as string) ?? 0) + Number(e.amount));
  }
  return { opening: Number(open.balance), months, categories, entries };
}
