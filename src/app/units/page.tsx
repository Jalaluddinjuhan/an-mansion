import { Message } from "@/components/Message";
import { Nav } from "@/components/Nav";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { taka, today } from "@/lib/format";
import { addDocument, deleteDocument } from "../document-actions";
import { addAdvance, addUnit, changeRent, changeStart, deleteTenancy, editAdvance, editTenancy, endTenancy, linkLogin, startTenancy } from "../rent-actions";

const box = "rounded border bg-transparent p-2";
const btn = "rounded bg-blue-700 px-3 py-2 text-white";
const back = <input type="hidden" name="back" value="/units" />;

export default async function Units({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const user = await requireUser("admin", "viewer");
  const admin = user.role === "admin";
  const sql = db();
  const units = await sql`select id, floor, code, owner_occupied from units order by floor, code`;
  const tenancies = await sql`
    select t.id, t.unit_id, t.user_id, t.tenant_name, t.phone,
      to_char(t.start_date, 'DD Mon YYYY') as start, to_char(t.end_date, 'DD Mon YYYY') as end,
      to_char(t.start_date, 'YYYY-MM-DD') as start_value,
      (select amount from rent_rates r where r.tenancy_id = t.id order by effective_from desc limit 1) as latest_rent,
      (select amount from rent_rates r where r.tenancy_id = t.id
        and r.effective_from <= ${today()}::date order by effective_from desc limit 1) as rent,
      (select coalesce(sum(case when type = 'received' then amount else -amount end), 0)
        from advances a where a.tenancy_id = t.id) as advance
    from tenancies t order by t.start_date desc`;
  const advances = admin ? await sql`
    select id, tenancy_id, type, amount, to_char(entry_date, 'DD Mon YYYY') as day
    from advances where type <> 'adjusted' order by entry_date, id` : [];
  const documents = admin ? await sql`select id, tenancy_id, kind from tenant_documents order by id` : [];
  const logins = admin ? await sql`select id, name, username from users where role = 'tenant' and active` : [];

  return (
    <main className="mx-auto max-w-3xl p-4">
      <Nav user={user} />
      <h1 className="mb-4 text-2xl font-semibold">Units and tenants</h1>
      <Message {...await searchParams} />

      {units.map((u) => {
        const list = tenancies.filter((t) => t.unit_id === u.id);
        const active = list.find((t) => !t.end);
        return (
          <section key={u.id as number} className="mb-4 rounded border p-4">
            <h2 className="text-lg font-semibold">{u.code as string} <span className="text-sm font-normal">floor {u.floor === 0 ? "G" : (u.floor as number)}</span></h2>
            {u.owner_occupied && <p>Owner occupied</p>}
            {!u.owner_occupied && !active && <p>Vacant</p>}

            {list.map((t) => (
              <div key={t.id as number} className="mt-2">
                <p>
                  {t.tenant_name as string}{t.phone ? `, ${t.phone}` : ""} · from {t.start as string}
                  {t.end ? ` to ${t.end}` : ""} · rent {taka(t.rent ?? 0)} · advance {taka(t.advance)}
                </p>
                {admin && (
                  <details className="mt-1">
                    <summary className="cursor-pointer underline">Manage</summary>
                    <div className="mt-2 flex flex-col gap-2">
                      <p className="font-semibold">Fix a mistake</p>
                      <form action={editTenancy} className="grid gap-2 sm:grid-cols-2">
                        {back}<input type="hidden" name="tenancy_id" value={t.id as number} />
                        <label>Name <input name="tenant_name" defaultValue={t.tenant_name as string} required className={`${box} w-full`} /></label>
                        <label>Phone <input name="phone" defaultValue={(t.phone as string) ?? ""} className={`${box} w-full`} /></label>
                        <label>Rent <input name="rent" type="number" min="0" step="0.01" defaultValue={Number(t.latest_rent ?? 0)} required className={`${box} w-full`} /></label>
                        <input type="hidden" name="start_date" value={t.start_value as string} />
                        <button className={`${btn} sm:col-span-2`}>Save name, phone and rent</button>
                      </form>
                      <form action={changeStart} className="flex flex-wrap items-center gap-2">
                        {back}<input type="hidden" name="tenancy_id" value={t.id as number} />
                        <label className="flex items-center gap-2">Start date <input name="start_date" type="date" defaultValue={t.start_value as string} required className={box} /></label>
                        <button className={btn}>Change start date</button>
                        <span className="text-sm">Rent months before this date go to the previous tenant.</span>
                      </form>
                      {advances.filter((a) => a.tenancy_id === t.id).map((a) => (
                        <form key={a.id as number} action={editAdvance} className="flex flex-wrap items-center gap-2">
                          {back}<input type="hidden" name="advance_id" value={a.id as number} />
                          <span>Advance {a.type as string}, {a.day as string}</span>
                          <input name="amount" type="number" min="0" step="0.01" defaultValue={Number(a.amount)} required aria-label="Advance amount" className={`${box} w-32`} />
                          <button className={btn}>Correct</button>
                          <button name="remove" value="1" formNoValidate className="text-red-600 underline">Remove this entry</button>
                        </form>
                      ))}
                      <details>
                        <summary className="cursor-pointer text-red-600">Delete this tenant entry</summary>
                        <p className="text-sm">Only for a wrong entry with no payments. For a tenant who left, use End tenancy.</p>
                        <form action={deleteTenancy}>
                          {back}<input type="hidden" name="tenancy_id" value={t.id as number} />
                          <button className="text-red-600 underline">Yes, delete {t.tenant_name as string} from {u.code as string}</button>
                        </form>
                      </details>
                      <p className="mt-2 font-semibold">Documents (only admin can see)</p>
                      {documents.filter((d) => d.tenancy_id === t.id).map((d) => (
                        <div key={d.id as number} className="flex items-center gap-4">
                          <a href={`/document/${d.id}`} target="_blank" className="underline">{d.kind as string}</a>
                          <details className="text-sm">
                            <summary className="cursor-pointer text-red-600">Delete</summary>
                            <form action={deleteDocument}><input type="hidden" name="id" value={d.id as number} />
                              <button className="text-red-600 underline">Yes, delete this file</button></form>
                          </details>
                        </div>
                      ))}
                      <form action={addDocument} className="flex flex-wrap gap-2">
                        <input type="hidden" name="tenancy_id" value={t.id as number} />
                        <select name="kind" aria-label="Document type" className={box}>
                          <option>NID front</option><option>NID back</option><option>Agreement</option><option>Photo</option><option>Other</option>
                        </select>
                        <input name="file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required className={box} />
                        <button className={btn}>Upload</button>
                      </form>
                      <p className="mt-2 font-semibold">Other actions</p>
                      {!t.end && (
                        <>
                          <form action={changeRent} className="flex flex-wrap gap-2">
                            {back}<input type="hidden" name="tenancy_id" value={t.id as number} />
                            <input name="amount" type="number" min="0" step="0.01" placeholder="New rent" required className={box} />
                            <label className="flex items-center gap-1">from <input name="month" type="month" required className={box} /></label>
                            <button className={btn}>Change rent</button>
                          </form>
                          <form action={endTenancy} className="flex flex-wrap gap-2">
                            {back}<input type="hidden" name="tenancy_id" value={t.id as number} />
                            <label className="flex items-center gap-1">Left on <input name="end_date" type="date" required className={box} /></label>
                            <button className={btn}>End tenancy</button>
                          </form>
                        </>
                      )}
                      <form action={addAdvance} className="flex flex-wrap gap-2">
                        {back}<input type="hidden" name="tenancy_id" value={t.id as number} />
                        <select name="type" className={box}><option value="received">Advance received</option><option value="refunded">Advance refunded</option></select>
                        <input name="amount" type="number" min="0.01" step="0.01" placeholder="Amount" required className={box} />
                        <input name="entry_date" type="date" defaultValue={today()} required className={box} />
                        <button className={btn}>Save advance</button>
                      </form>
                      <form action={linkLogin} className="flex flex-wrap gap-2">
                        {back}<input type="hidden" name="tenancy_id" value={t.id as number} />
                        <select name="user_id" defaultValue={(t.user_id as number) ?? ""} className={box}>
                          <option value="">No login</option>
                          {logins.map((l) => <option key={l.id as number} value={l.id as number}>{l.name as string} ({l.username as string})</option>)}
                        </select>
                        <button className={btn}>Link login</button>
                      </form>
                    </div>
                  </details>
                )}
              </div>
            ))}

            {admin && !u.owner_occupied && !active && (
              <details className="mt-3">
                <summary className="cursor-pointer underline">Add tenant</summary>
                <form action={startTenancy} className="mt-2 grid gap-2 sm:grid-cols-2">
                  {back}<input type="hidden" name="unit_id" value={u.id as number} />
                  <input name="tenant_name" placeholder="Tenant name" required className={box} />
                  <input name="phone" placeholder="Phone (optional)" className={box} />
                  <input name="rent" type="number" min="0" step="0.01" placeholder="Monthly rent" required className={box} />
                  <input name="advance" type="number" min="0" step="0.01" placeholder="Advance (optional)" className={box} />
                  <label className="flex items-center gap-2">Start <input name="start_date" type="date" required className={box} /></label>
                  <button className={btn}>Save tenant</button>
                </form>
              </details>
            )}
          </section>
        );
      })}

      {admin && (
        <form action={addUnit} className="flex flex-wrap items-center gap-2">
          {back}
          <input name="code" placeholder="Unit code (A2)" required className={box} />
          <input name="floor" type="number" min="0" step="1" placeholder="Floor (0 = ground)" required className={box} />
          <label className="flex items-center gap-1"><input name="owner" type="checkbox" /> Owner occupied</label>
          <button className={btn}>Add unit</button>
        </form>
      )}
    </main>
  );
}
