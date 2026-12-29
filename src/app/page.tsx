import Link from "next/link";
import { Nav } from "@/components/Nav";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { taka, today } from "@/lib/format";
import { loadLedger } from "@/lib/ledger";

const panel = "rounded-xl border bg-neutral-50/70 p-4 dark:bg-neutral-900/40";

export default async function Home() {
  const user = await requireUser("admin", "viewer");
  const sql = db();
  const ledger = await loadLedger(sql);
  const [d] = await sql`select coalesce(sum(due), 0) as due from charge_dues where past_due_date`;
  const dues = await sql`
    select c.charge_id, u.code, t.tenant_name, c.type, c.due, to_char(c.month, 'Mon YYYY') as label,
      to_char(c.month, 'YYYY-MM') as month
    from charge_dues c join tenancies t on t.id = c.tenancy_id join units u on u.id = t.unit_id
    where c.due > 0 and c.past_due_date order by c.month, u.code`;
  const units = await sql`select id, floor, code, owner_occupied from units order by floor, code`;
  const renters = await sql`
    select t.id, t.unit_id, u.code, t.tenant_name, t.phone,
      to_char(t.start_date, 'DD Mon YYYY') as start,
      (select amount from rent_rates r where r.tenancy_id = t.id
        and r.effective_from <= ${today()}::date order by r.effective_from desc limit 1) as rent,
      (select coalesce(sum(case when type = 'received' then amount else -amount end), 0)
        from advances a where a.tenancy_id = t.id) as advance,
      (select coalesce(sum(due), 0) from charge_dues d where d.tenancy_id = t.id and d.past_due_date) as due
    from tenancies t join units u on u.id = t.unit_id
    where t.end_date is null order by u.floor, u.code`;
  const year = Number(today().slice(0, 4));
  const categoryBreakdown = await sql`
    select c.name, sum(e.amount) as total
    from expenses e join expense_categories c on c.id = e.category_id
    where e.spent_on >= ${`${year}-01-01`}::date and e.spent_on < ${`${year + 1}-01-01`}::date
    group by c.name order by total desc`;

  const rentedUnits = new Set(renters.map((r) => r.unit_id as number)).size;
  const ownerUnits = units.filter((u) => u.owner_occupied).length;
  const vacantUnits = Math.max(0, units.length - rentedUnits - ownerUnits);
  const activeMonths = ledger.months.filter((m) => m.total_credit || m.total_debit);
  const chartMonths = activeMonths.slice(-12);
  const maxBar = Math.max(1, ...chartMonths.flatMap((m) => [m.total_credit, m.total_debit]));
  const recent = [...activeMonths].slice(-6).reverse();
  const categoryMax = Math.max(1, ...categoryBreakdown.map((c) => Number(c.total)));
  const now = new Date(`${today()}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  });

  const cards = [
    { label: "Balance", value: ledger.balance, hint: "Cash balance from sheet", accent: "text-emerald-700 dark:text-emerald-400", bg: "border-emerald-200 dark:border-emerald-900" },
    { label: "Advance", value: ledger.advance, hint: "Advance held from tenants", accent: "text-sky-700 dark:text-sky-400", bg: "border-sky-200 dark:border-sky-900" },
    { label: "Balance + Advance", value: ledger.withAdvance, hint: "Total in hand", accent: "text-blue-700 dark:text-blue-400", bg: "border-blue-200 dark:border-blue-900" },
    { label: "Rent due", value: d.due, hint: Number(d.due) > 0 ? `${dues.length} overdue ${dues.length === 1 ? "charge" : "charges"}` : "All clear", accent: Number(d.due) > 0 ? "text-red-600" : "text-neutral-700 dark:text-neutral-300", bg: Number(d.due) > 0 ? "border-red-200 dark:border-red-900" : "border-neutral-200 dark:border-neutral-800" },
  ];

  return (
    <main className="mx-auto max-w-6xl p-4 sm:p-6">
      <Nav user={user} />

      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-blue-700 dark:text-blue-400">A.N. Mansion · Accounts</p>
          <h1 className="text-3xl font-semibold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">As of {now} · Data from Accounts.xlsx</p>
        </div>
        <Link href="/ledger" className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800">
          Open sheet ledger →
        </Link>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className={`rounded-xl border bg-white p-4 shadow-xs dark:bg-neutral-950 ${c.bg}`}>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">{c.label}</p>
            <p className={`mt-1 text-2xl font-semibold tracking-tight ${c.accent}`}>৳ {taka(c.value)}</p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">{c.hint}</p>
          </div>
        ))}
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <section className={`${panel} lg:col-span-2`}>
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold">Income vs expenses</h2>
              <p className="text-xs text-neutral-500">Last {chartMonths.length} months with entries</p>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Credit</span>
              <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-rose-500" /> Debit</span>
            </div>
          </div>
          <div className="flex h-48 items-end gap-2 overflow-x-auto pb-1">
            {chartMonths.map((m) => (
              <div key={`${m.year}-${m.month}`} className="flex min-w-[44px] flex-1 flex-col items-center gap-1" title={`${m.month_name} ${m.year}: Credit ${taka(m.total_credit)}, Debit ${taka(m.total_debit)}`}>
                <div className="flex h-36 w-full items-end justify-center gap-0.5">
                  <div className="w-1/2 rounded-t bg-emerald-500" style={{ height: `${Math.max(2, (m.total_credit / maxBar) * 100)}%` }} />
                  <div className="w-1/2 rounded-t bg-rose-500" style={{ height: `${Math.max(2, (m.total_debit / maxBar) * 100)}%` }} />
                </div>
                <span className="text-[10px] text-neutral-500">{m.month_name.slice(0, 3)} {String(m.year).slice(2)}</span>
              </div>
            ))}
          </div>
        </section>

        <section className={panel}>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold">Property</h2>
            <Link href="/units" className="text-xs underline">Manage</Link>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[
              ["Units", units.length, "text-blue-700 dark:text-blue-400"],
              ["Rented", rentedUnits, "text-emerald-700 dark:text-emerald-400"],
              ["Renters", renters.length, "text-emerald-700 dark:text-emerald-400"],
              ["Owner", ownerUnits, "text-amber-700 dark:text-amber-400"],
              ["Vacant", vacantUnits, "text-neutral-500"],
              ["Due", dues.length, Number(dues.length) ? "text-red-600" : "text-neutral-500"],
            ].map(([label, value, color]) => (
              <div key={label as string} className="rounded-lg border bg-white p-2 dark:bg-neutral-950">
                <p className={`text-xl font-semibold ${color as string}`}>{value as number}</p>
                <p className="text-[11px] text-neutral-500">{label as string}</p>
              </div>
            ))}
          </div>
          <h3 className="mt-4 mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">Active tenants</h3>
          <div className="space-y-2">
            {renters.map((r) => (
              <div key={r.id as number} className="flex items-center gap-3 rounded-lg border bg-white px-3 py-2 dark:bg-neutral-950">
                <span className="rounded bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-800 dark:bg-blue-950 dark:text-blue-300">{r.code as string}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{r.tenant_name as string}</p>
                  <p className="text-[11px] text-neutral-500">from {r.start as string}{r.phone ? ` · ${r.phone as string}` : ""}</p>
                </div>
                <div className="text-right text-xs">
                  <p className="font-semibold">{r.rent ? `৳ ${taka(r.rent)}/mo` : "—"}</p>
                  <p className="text-neutral-500">Adv {taka(r.advance)}</p>
                </div>
              </div>
            ))}
            {units.filter((u) => u.owner_occupied).map((u) => (
              <div key={u.id as number} className="flex items-center gap-3 rounded-lg border border-dashed px-3 py-2 text-sm text-neutral-500">
                <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">{u.code as string}</span>
                Owner occupied
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <section className={`${panel} lg:col-span-2`}>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold">Recent months</h2>
            <Link href="/ledger" className="text-xs underline">Full ledger</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="text-xs text-neutral-500">
                <tr><th className="py-2 text-left">Month</th><th>Credit</th><th>Debit</th><th>Net</th><th>Balance</th></tr>
              </thead>
              <tbody>
                {recent.map((m) => (
                  <tr key={`${m.year}-${m.month}`} className="border-t">
                    <td className="py-2 text-left"><Link href={`/ledger?year=${m.year}`} className="underline">{m.month_name} {m.year}</Link></td>
                    <td>{taka(m.total_credit)}</td>
                    <td>{taka(m.total_debit)}</td>
                    <td className={m.total_net < 0 ? "text-red-600" : ""}>{taka(m.total_net)}</td>
                    <td className="font-semibold">{taka(m.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="space-y-6">
          <section className={panel}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Due list</h2>
              <Link href="/rent" className="text-xs underline">Rent page</Link>
            </div>
            {!dues.length && <p className="text-sm text-emerald-700 dark:text-emerald-400">No rent is due.</p>}
            <div className="space-y-2">
              {dues.map((r) => (
                <Link key={r.charge_id as number} href={`/rent?month=${r.month}`}
                  className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50/60 px-3 py-2 text-sm dark:border-red-900 dark:bg-red-950/30">
                  <span>{r.code as string} · {r.tenant_name as string} · {r.label as string}</span>
                  <span className="font-semibold text-red-600">{taka(r.due)}</span>
                </Link>
              ))}
            </div>
          </section>

          <section className={panel}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Expenses {year}</h2>
              <Link href="/reports" className="text-xs underline">Reports</Link>
            </div>
            {!categoryBreakdown.length && <p className="text-sm text-neutral-500">No expenses recorded.</p>}
            <div className="space-y-2">
              {categoryBreakdown.slice(0, 5).map((c) => (
                <div key={c.name as string}>
                  <div className="flex justify-between text-xs">
                    <span>{c.name as string}</span>
                    <span className="font-medium">{taka(c.total)}</span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-neutral-200 dark:bg-neutral-800">
                    <div className="h-1.5 rounded-full bg-blue-600" style={{ width: `${(Number(c.total) / categoryMax) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
