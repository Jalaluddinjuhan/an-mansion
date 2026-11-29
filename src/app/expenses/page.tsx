import { Message } from "@/components/Message";
import { Nav } from "@/components/Nav";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { taka, today } from "@/lib/format";
import { addCategory, deleteExpense, saveExpense } from "../money-actions";

const box = "rounded border bg-transparent p-2";
const btn = "rounded bg-blue-700 px-3 py-2 text-white";

export default async function Expenses({ searchParams }: { searchParams: Promise<{ month?: string; error?: string; ok?: string }> }) {
  const user = await requireUser("admin", "viewer");
  const admin = user.role === "admin";
  const params = await searchParams;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month ?? "") ? params.month! : today().slice(0, 7);
  const first = month + "-01";
  const sql = db();
  const categories = await sql`select id, name from expense_categories order by id`;
  const rows = await sql`
    select e.id, e.category_id, c.name, e.amount, e.description, e.receipt_url is not null as has_file,
      to_char(e.spent_on, 'DD Mon YYYY') as day, to_char(e.spent_on, 'YYYY-MM-DD') as day_value
    from expenses e join expense_categories c on c.id = e.category_id
    where e.spent_on >= ${first}::date and e.spent_on < ${first}::date + interval '1 month'
    order by e.spent_on, e.id`;
  const totals = new Map<string, number>();
  for (const r of rows) totals.set(r.name as string, (totals.get(r.name as string) ?? 0) + Number(r.amount));
  const total = [...totals.values()].reduce((a, b) => a + b, 0);
  const hidden = <input type="hidden" name="back" value={`/expenses?month=${month}`} />;

  const fields = (r?: Record<string, unknown>) => (
    <>
      <select name="category_id" defaultValue={r?.category_id as number} required aria-label="Category" className={box}>
        {categories.map((c) => <option key={c.id as number} value={c.id as number}>{c.name as string}</option>)}
      </select>
      <input name="date" type="date" defaultValue={(r?.day_value as string) ?? today()} required aria-label="Date" className={box} />
      <input name="amount" type="number" min="0.01" step="0.01" defaultValue={r ? Number(r.amount) : undefined} placeholder="Amount" required className={box} />
      <input name="description" defaultValue={(r?.description as string) ?? ""} placeholder="Description (paint, pipe...)" className={box} />
      <label className="text-sm sm:col-span-2">Bill photo or PDF (optional, max 4 MB)
        <input name="receipt" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className={`${box} w-full`} />
      </label>
    </>
  );

  return (
    <main className="mx-auto max-w-3xl p-4">
      <Nav user={user} />
      <h1 className="mb-4 text-2xl font-semibold">Expenses</h1>
      <Message {...params} />
      <form className="mb-4 flex gap-2">
        <input name="month" type="month" defaultValue={month} className={box} />
        <button className={btn}>Show</button>
      </form>

      {admin && (
        <form action={saveExpense} className="mb-6 grid gap-2 sm:grid-cols-2">
          {hidden}{fields()}
          <button className={`${btn} sm:col-span-2`}>Add expense</button>
        </form>
      )}

      <p className="mb-3 font-semibold">
        Total {taka(total)}
        {[...totals].map(([name, v]) => <span key={name} className="ml-3 text-sm font-normal">{name} {taka(v)}</span>)}
      </p>
      {!rows.length && <p>No expense in this month.</p>}
      {rows.map((r) => (
        <section key={r.id as number} className="mb-2 rounded border p-3">
          <p>
            {r.day as string} · {r.name as string}{r.description ? ` · ${r.description}` : ""}
            <span className="float-right font-semibold">{taka(r.amount)}</span>
          </p>
          {r.has_file && <a href={`/receipt/${r.id}`} target="_blank" className="mr-4 text-sm underline">View bill</a>}
          {admin && (
            <details className="text-sm">
              <summary className="cursor-pointer underline">Edit or delete</summary>
              <form action={saveExpense} className="mt-2 grid gap-2 sm:grid-cols-2">
                {hidden}<input type="hidden" name="id" value={r.id as number} />{fields(r)}
                <button className={`${btn} sm:col-span-2`}>Save changes</button>
              </form>
              <details className="mt-2">
                <summary className="cursor-pointer text-red-600">Delete</summary>
                <form action={deleteExpense}>{hidden}<input type="hidden" name="id" value={r.id as number} />
                  <button className="text-red-600 underline">Yes, delete this expense</button></form>
              </details>
            </details>
          )}
        </section>
      ))}

      {admin && (
        <form action={addCategory} className="mt-6 flex gap-2">
          {hidden}<input name="name" placeholder="New category" required className={box} />
          <button className={btn}>Add category</button>
        </form>
      )}
    </main>
  );
}
