import { Nav } from "@/components/Nav";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { taka } from "@/lib/format";

export default async function Home() {
  const user = await requireUser("admin", "viewer");
  const sql = db();
  const [s] = await sql`select cash_in_hand, advance_held, balance from cash_summary`;
  const [d] = await sql`select coalesce(sum(due), 0) as due from charge_dues where past_due_date`;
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
    </main>
  );
}
