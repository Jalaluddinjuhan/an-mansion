import { Message } from "@/components/Message";
import { Nav } from "@/components/Nav";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { taka, today } from "@/lib/format";
import { deleteDeposit, saveDeposit } from "../money-actions";

const box = "rounded border bg-transparent p-2";
const btn = "rounded bg-blue-700 px-3 py-2 text-white";
const hidden = <input type="hidden" name="back" value="/deposits" />;

export default async function Deposits({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const user = await requireUser("admin", "viewer");
  const admin = user.role === "admin";
  const rows = await db()`
    select id, amount, note, to_char(deposited_on, 'DD Mon YYYY') as day, to_char(deposited_on, 'YYYY-MM-DD') as day_value
    from bank_deposits order by deposited_on desc, id desc`;
  const total = rows.reduce((n, r) => n + Number(r.amount), 0);

  const fields = (r?: Record<string, unknown>) => (
    <>
      <input name="date" type="date" defaultValue={(r?.day_value as string) ?? today()} required aria-label="Date" className={box} />
      <input name="amount" type="number" min="0.01" step="0.01" defaultValue={r ? Number(r.amount) : undefined} placeholder="Amount" required className={box} />
      <input name="note" defaultValue={(r?.note as string) ?? ""} placeholder="Note (optional)" className={box} />
    </>
  );

  return (
    <main className="mx-auto max-w-3xl p-4">
      <Nav user={user} />
      <h1 className="mb-4 text-2xl font-semibold">Bank deposits</h1>
      <Message {...await searchParams} />
      {admin && (
        <form action={saveDeposit} className="mb-6 flex flex-wrap gap-2">
          {hidden}{fields()}
          <button className={btn}>Add deposit</button>
        </form>
      )}
      <p className="mb-3 font-semibold">Total deposited {taka(total)}</p>
      {rows.map((r) => (
        <section key={r.id as number} className="mb-2 rounded border p-3">
          <p>{r.day as string}{r.note ? ` · ${r.note}` : ""}<span className="float-right font-semibold">{taka(r.amount)}</span></p>
          {admin && (
            <details className="text-sm">
              <summary className="cursor-pointer underline">Edit or delete</summary>
              <form action={saveDeposit} className="mt-2 flex flex-wrap gap-2">
                {hidden}<input type="hidden" name="id" value={r.id as number} />{fields(r)}
                <button className={btn}>Save changes</button>
              </form>
              <details className="mt-2">
                <summary className="cursor-pointer text-red-600">Delete</summary>
                <form action={deleteDeposit}>{hidden}<input type="hidden" name="id" value={r.id as number} />
                  <button className="text-red-600 underline">Yes, delete this deposit</button></form>
              </details>
            </details>
          )}
        </section>
      ))}
    </main>
  );
}
