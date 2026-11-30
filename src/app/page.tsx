import Link from "next/link";
import { Nav } from "@/components/Nav";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { taka } from "@/lib/format";

export default async function Home() {
  const user = await requireUser("admin", "viewer");
  const sql = db();
  const [s] = await sql`select cash_in_hand, advance_held, balance from cash_summary`;
  const [d] = await sql`select coalesce(sum(due), 0) as due from charge_dues where past_due_date`;
  const dues = await sql`
    select c.charge_id, u.code, t.tenant_name, c.type, c.due, to_char(c.month, 'Mon YYYY') as label,
      to_char(c.month, 'YYYY-MM') as month
    from charge_dues c join tenancies t on t.id = c.tenancy_id join units u on u.id = t.unit_id
    where c.due > 0 and c.past_due_date order by c.month, u.code`;
  const cards = [
    ["Cash in hand", s.cash_in_hand],
    ["Advance", s.advance_held],
    ["Balance", s.balance],
    ["Rent due", d.due],
  ] as const;

  return (
    <main className="mx-auto max-w-3xl p-4">
      <Nav user={user} />
      <h1 className="mb-4 text-2xl font-semibold">A.N. Mansion Accounts</h1>
      <div className="grid gap-3 sm:grid-cols-2">
        {cards.map(([label, value]) => (
          <div key={label} className="rounded border p-4">
            <p className="text-sm">{label}</p>
            <p className="text-xl font-semibold">{taka(value)}</p>
          </div>
        ))}
      </div>
      <h2 className="mt-6 mb-2 text-lg font-semibold">Due list</h2>
      {!dues.length && <p>No rent is due.</p>}
      {dues.map((r) => (
        <p key={r.charge_id as number} className="border-t py-2">
          <Link href={`/rent?month=${r.month}`} className="underline">{r.code as string} · {r.tenant_name as string} · {r.type as string} · {r.label as string}</Link>
          <span className="float-right text-red-600">{taka(r.due)}</span>
        </p>
      ))}
    </main>
  );
}
