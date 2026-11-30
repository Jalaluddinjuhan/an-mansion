import { Nav } from "@/components/Nav";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { taka } from "@/lib/format";

export default async function MyAccount() {
  const user = await requireUser("tenant");
  const sql = db();
  // every query is limited to this login
  const [a] = await sql`
    select coalesce(sum(case when a.type = 'received' then a.amount else -a.amount end), 0) as advance
    from advances a join tenancies t on t.id = a.tenancy_id where t.user_id = ${user.id}`;
  const rows = await sql`
    select c.id, to_char(c.month, 'Mon YYYY') as month, c.type, c.amount - c.discount as total, d.due, u.code
    from charges c
    join charge_dues d on d.charge_id = c.id
    join tenancies t on t.id = c.tenancy_id
    join units u on u.id = t.unit_id
    where t.user_id = ${user.id}
    order by c.month desc`;
  const paid = await sql`
    select p.id, p.amount, p.method, to_char(p.paid_on, 'DD Mon YYYY') as day, c.type
    from payments p join charges c on c.id = p.charge_id join tenancies t on t.id = c.tenancy_id
    where t.user_id = ${user.id} order by p.paid_on desc, p.id desc`;
  const due = rows.reduce((n, r) => n + Number(r.due), 0);

  return (
    <main className="mx-auto max-w-xl p-4">
      <Nav user={user} />
      <h1 className="text-2xl font-semibold">My account</h1>
      <p className="mt-3">Advance: {taka(a.advance)} · Unpaid: {taka(due)}</p>
      <table className="mt-4 w-full text-left">
        <thead><tr><th>Month</th><th>Unit</th><th>Type</th><th>Amount</th><th>Unpaid</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id as number} className="border-t">
              <td>{r.month as string}</td><td>{r.code as string}</td><td>{r.type as string}</td>
              <td>{taka(r.total)}</td><td>{taka(r.due)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className="mt-3">Nothing to show yet.</p>}
      <h2 className="mt-6 mb-2 text-lg font-semibold">Receipts</h2>
      {paid.map((p) => (
        <p key={p.id as number} className="border-t py-2">
          {p.day as string} · {p.type as string} · {taka(p.amount)}
          <a href={`/payment/${p.id}`} className="float-right underline">Receipt</a>
        </p>
      ))}
    </main>
  );
}
