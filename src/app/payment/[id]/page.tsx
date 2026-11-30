import { notFound } from "next/navigation";
import { Nav } from "@/components/Nav";
import { PrintButton } from "@/components/PrintButton";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { taka } from "@/lib/format";

// Money receipt for one payment. A tenant can open only their own.
export default async function Receipt({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [p] = await db()`
    select p.id, p.amount, p.method, to_char(p.paid_on, 'DD Mon YYYY') as day,
      to_char(c.month, 'FMMonth YYYY') as month, c.type, t.tenant_name, t.user_id, u.code, d.due
    from payments p
    join charges c on c.id = p.charge_id
    join charge_dues d on d.charge_id = c.id
    join tenancies t on t.id = c.tenancy_id
    join units u on u.id = t.unit_id
    where p.id = ${id}`;
  if (!p || (user.role === "tenant" && p.user_id !== user.id)) notFound();
  const lines = [
    ["Receipt no", String(p.id)],
    ["Date", p.day as string],
    ["Received from", p.tenant_name as string],
    ["Unit", p.code as string],
    ["For", `${p.type === "gas" ? "Gas bill" : "House rent"}, ${p.month}`],
    ["Amount (BDT)", taka(p.amount)],
    ["Paid by", p.method === "advance" ? "Adjusted from advance" : "Cash"],
    ["Still due for this month", taka(p.due)],
  ];

  return (
    <main className="mx-auto max-w-xl p-4">
      <Nav user={user} />
      <h1 className="text-center text-2xl font-semibold">A.N. Mansion</h1>
      <p className="mb-4 text-center">Money receipt</p>
      <table className="w-full">
        <tbody>
          {lines.map(([k, v]) => (
            <tr key={k} className="border-t"><th className="py-2 text-left font-normal">{k}</th><td className="py-2 text-right">{v}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="mt-16 w-48 border-t pt-1">Received by</p>
      <div className="mt-6"><PrintButton /></div>
    </main>
  );
}
