import { Message } from "@/components/Message";
import { Nav } from "@/components/Nav";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { taka, today } from "@/lib/format";
import { addPayment, createCharges, deletePayment, editCharge } from "../rent-actions";

const box = "rounded border bg-transparent p-2";
const btn = "rounded bg-blue-700 px-3 py-2 text-white";

export default async function Rent({ searchParams }: { searchParams: Promise<{ month?: string; error?: string; ok?: string }> }) {
  const user = await requireUser("admin", "viewer");
  const admin = user.role === "admin";
  const params = await searchParams;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month ?? "") ? params.month! : today().slice(0, 7);
  const sql = db();
  const charges = await sql`
    select c.id, c.type, c.amount, c.discount, c.note, u.code, t.tenant_name, d.due, d.past_due_date
    from charges c
    join charge_dues d on d.charge_id = c.id
    join tenancies t on t.id = c.tenancy_id
    join units u on u.id = t.unit_id
    where c.month = ${month + "-01"}
    order by u.floor, u.code, c.type`;
  const payments = await sql`
    select p.id, p.charge_id, p.amount, p.method, to_char(p.paid_on, 'DD Mon YYYY') as day
    from payments p join charges c on c.id = p.charge_id
    where c.month = ${month + "-01"} order by p.paid_on, p.id`;
  const hidden = <input type="hidden" name="back" value={`/rent?month=${month}`} />;

  return (
    <main className="mx-auto max-w-3xl p-4">
      <Nav user={user} />
      <h1 className="mb-4 text-2xl font-semibold">Rent</h1>
      <Message {...params} />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form className="flex gap-2">
          <input name="month" type="month" defaultValue={month} className={box} />
          <button className={btn}>Show</button>
        </form>
        {admin && (
          <form action={createCharges}>
            {hidden}<input type="hidden" name="month" value={month} />
            <button className={btn}>Create rent for this month</button>
          </form>
        )}
      </div>

      {!charges.length && <p>No rent for this month yet.</p>}
      {charges.map((c) => {
        const due = Number(c.due);
        const status = due === 0 ? "Paid" : c.past_due_date ? `Due ${taka(due)}` : `Unpaid ${taka(due)}`;
        return (
          <section key={c.id as number} className="mb-3 rounded border p-4">
            <p className="font-semibold">
              {c.code as string} · {c.tenant_name as string} · {c.type as string}
              <span className={`float-right ${due === 0 ? "text-green-700" : c.past_due_date ? "text-red-600" : ""}`}>{status}</span>
            </p>
            <p>Amount {taka(c.amount)}{Number(c.discount) > 0 && `, discount ${taka(c.discount)}`}{c.note ? `, ${c.note}` : ""}</p>
            {payments.filter((p) => p.charge_id === c.id).map((p) => (
              <div key={p.id as number} className="flex items-center gap-3 text-sm">
                <span>{taka(p.amount)} on {p.day as string} ({p.method as string})</span>
                <a href={`/payment/${p.id}`} className="underline">Receipt</a>
                {admin && (
                  <details>
                    <summary className="cursor-pointer underline">Remove</summary>
                    <form action={deletePayment}>{hidden}<input type="hidden" name="payment_id" value={p.id as number} />
                      <button className="text-red-600 underline">Yes, remove this payment</button></form>
                  </details>
                )}
              </div>
            ))}
            {admin && due > 0 && (
              <form action={addPayment} className="mt-2 flex flex-wrap gap-2">
                {hidden}<input type="hidden" name="charge_id" value={c.id as number} />
                <input name="amount" type="number" min="0.01" step="0.01" defaultValue={due} required className={`${box} w-32`} />
                <input name="paid_on" type="date" defaultValue={today()} required className={box} />
                <select name="method" className={box}><option value="cash">Cash</option><option value="advance">From advance</option></select>
                <button className={btn}>Receive</button>
              </form>
            )}
            {admin && (
              <details className="mt-2">
                <summary className="cursor-pointer text-sm underline">Edit amount or discount</summary>
                <form action={editCharge} className="mt-2 flex flex-wrap gap-2">
                  {hidden}<input type="hidden" name="charge_id" value={c.id as number} />
                  <label>Amount <input name="amount" type="number" min="0" step="0.01" defaultValue={Number(c.amount)} required className={`${box} w-28`} /></label>
                  <label>Discount <input name="discount" type="number" min="0" step="0.01" defaultValue={Number(c.discount)} required className={`${box} w-28`} /></label>
                  <input name="note" placeholder="Reason" defaultValue={(c.note as string) ?? ""} className={box} />
                  <button className={btn}>Save</button>
                </form>
              </details>
            )}
          </section>
        );
      })}
    </main>
  );
}
