import { Message } from "@/components/Message";
import { Nav } from "@/components/Nav";
import { PrintButton } from "@/components/PrintButton";
import { requireUser } from "@/lib/auth";
import { db, isLocalDb } from "@/lib/db";
import { taka } from "@/lib/format";
import { CREDIT_FIELDS, DEBIT_FIELDS, MONTH_NAMES, NUMERIC_FIELDS, loadLedger, type ComputedMonth } from "@/lib/ledger";
import { clearMonth, saveMeta, saveMonth, syncNow } from "../ledger-actions";

const box = "rounded border bg-transparent px-2 py-1";
const btn = "rounded bg-blue-700 px-3 py-2 text-white";

function monthForm(m: ComputedMonth) {
  return (
    <details className="print:hidden">
      <summary className="cursor-pointer text-xs underline">Edit</summary>
      <form action={saveMonth} className="mt-2 grid gap-2 rounded border p-3 sm:grid-cols-3">
        <input type="hidden" name="year" value={m.year} />
        <input type="hidden" name="month" value={m.month} />
        {NUMERIC_FIELDS.map((k) => (
          <label key={k} className="text-xs">
            {k.replace(/_/g, " ")}
            <input name={k} type="number" min="0" step="0.01" defaultValue={m[k]} className={`${box} w-full`} />
          </label>
        ))}
        <label className="text-xs sm:col-span-3">Description
          <input name="description" defaultValue={m.description} className={`${box} w-full`} />
        </label>
        <label className="text-xs sm:col-span-3">Note
          <input name="note" defaultValue={m.note} className={`${box} w-full`} />
        </label>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
          <button className={btn}>Save month</button>
          <details className="text-xs">
            <summary className="cursor-pointer text-red-600 underline">Clear month</summary>
            <button formAction={clearMonth} className="text-red-600 underline">Yes, clear {m.month_name} {m.year}</button>
          </details>
        </div>
      </form>
    </details>
  );
}

export default async function LedgerPage({ searchParams }: { searchParams: Promise<{ year?: string; ok?: string; error?: string }> }) {
  const user = await requireUser("admin", "viewer");
  const admin = user.role === "admin";
  const params = await searchParams;
  const sql = db();
  const ledger = await loadLedger(sql);
  const years = [...new Set(ledger.months.map((m) => m.year))].sort((a, b) => a - b);
  const year = years.includes(Number(params.year)) ? Number(params.year) : (years.at(-1) ?? 2026);
  const shown = ledger.months.filter((m) => m.year === year);
  const sum = (k: keyof ComputedMonth) => shown.reduce((s, m) => s + Number(m[k] ?? 0), 0);

  return (
    <main className="mx-auto max-w-[1600px] p-4">
      <Nav user={user} />
      <h1 className="mb-1 text-2xl font-semibold">A.N. Mansion — Sheet Ledger</h1>
      <p className="mb-4 text-sm">{isLocalDb() ? "Accounts.xlsx ↔ site auto-sync" : "Online database"} · {ledger.months[0]?.year}–{ledger.months.at(-1)?.year}</p>
      <Message ok={params.ok} error={params.error} />

      <div className="mb-4 grid gap-3 sm:grid-cols-5 print:hidden">
        {[
          ["Balance", ledger.balance], ["Advance", ledger.advance],
          ["Balance + Advance", ledger.withAdvance], ["Total Credit", ledger.credit], ["Total Debit", ledger.debit],
        ].map(([label, value]) => (
          <div key={label as string} className="rounded border p-3">
            <p className="text-xs">{label as string}</p>
            <p className="text-lg font-semibold">{taka(value as number)}</p>
          </div>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        {years.map((y) => (
          <a key={y} href={`/ledger?year=${y}`}
            className={`rounded border px-3 py-1 ${y === year ? "bg-blue-700 text-white" : ""}`}>{y}</a>
        ))}
        <span className="ml-auto flex flex-wrap gap-3">
          {admin && isLocalDb() && (
            <form action={syncNow}>
              <input type="hidden" name="year" value={year} />
              <button className="rounded border px-3 py-2">Sync Excel now</button>
            </form>
          )}
          <PrintButton />
          <a href={`/export/ledger?year=${year}`} className="rounded border px-3 py-2">Download CSV</a>
        </span>
      </div>

      <div className="overflow-x-auto rounded border">
        <table className="w-full border-collapse text-right text-xs">
          <thead>
            <tr className="bg-neutral-100 dark:bg-neutral-900">
              <th rowSpan={3} className="border px-2 py-1 text-left">Year</th>
              <th rowSpan={3} className="border px-2 py-1 text-left">Month</th>
              <th colSpan={4} className="border px-2 py-1">Credit (B1 / C1)</th>
              <th colSpan={6} className="border px-2 py-1">Debit</th>
              <th rowSpan={3} className="border px-2 py-1 text-left">Description</th>
              <th rowSpan={3} className="border px-2 py-1">Total Credit</th>
              <th rowSpan={3} className="border px-2 py-1">Total Debit</th>
              <th rowSpan={3} className="border px-2 py-1">Total Net</th>
              <th rowSpan={3} className="border px-2 py-1">Balance</th>
              <th rowSpan={3} className="border px-2 py-1">Advance</th>
              <th rowSpan={3} className="border px-2 py-1">Balance + Advance</th>
              <th rowSpan={3} className="border px-2 py-1 text-left">Note</th>
              {admin && <th rowSpan={3} className="border px-2 py-1 print:hidden"> </th>}
            </tr>
            <tr className="bg-neutral-50 dark:bg-neutral-950">
              <th colSpan={2} className="border px-2 py-1">B1</th>
              <th colSpan={2} className="border px-2 py-1">C1</th>
              <th colSpan={6} className="border px-2 py-1">Expenses &amp; Bank</th>
            </tr>
            <tr>
              <th className="border px-2 py-1">House Rent</th><th className="border px-2 py-1">Gas Bill</th>
              <th className="border px-2 py-1">House Rent</th><th className="border px-2 py-1">Gas Bill</th>
              <th className="border px-2 py-1">Gas Bill</th><th className="border px-2 py-1">Wasa Bill</th>
              <th className="border px-2 py-1">Electric Bill</th><th className="border px-2 py-1">Bank</th>
              <th className="border px-2 py-1">City Corp.</th><th className="border px-2 py-1">Maintenance</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((m) => (
              <tr key={`${m.year}-${m.month}`} className="border-t align-top">
                <td className="border px-2 py-1 text-left">{m.year}</td>
                <td className="border px-2 py-1 text-left">{m.month_name}</td>
                {CREDIT_FIELDS.map((k) => <td key={k} className="border px-2 py-1">{m[k] ? taka(m[k]) : ""}</td>)}
                {DEBIT_FIELDS.map((k) => <td key={k} className="border px-2 py-1">{m[k] ? taka(m[k]) : ""}</td>)}
                <td className="border px-2 py-1 text-left">{m.description}</td>
                <td className="border px-2 py-1 font-medium">{m.total_credit ? taka(m.total_credit) : ""}</td>
                <td className="border px-2 py-1 font-medium">{m.total_debit ? taka(m.total_debit) : ""}</td>
                <td className={`border px-2 py-1 font-medium ${m.total_net < 0 ? "text-red-600" : ""}`}>
                  {m.total_net ? taka(m.total_net) : ""}
                </td>
                <td className="border px-2 py-1 font-semibold">{m.balance ? taka(m.balance) : ""}</td>
                <td className="border px-2 py-1">{m.month === 1 && m.year === ledger.months[0]?.year ? taka(ledger.advance) : ""}</td>
                <td className="border px-2 py-1">
                  {m.year === ledger.months.at(-1)?.year && m.month === ledger.months.at(-1)?.month ? taka(ledger.withAdvance) : ""}
                </td>
                <td className="border px-2 py-1 text-left">{m.note}</td>
                {admin && <td className="border px-2 py-1 print:hidden">{monthForm(m)}</td>}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 font-semibold">
              <td className="border px-2 py-1 text-left" colSpan={2}>{year} Total</td>
              {[...CREDIT_FIELDS, ...DEBIT_FIELDS].map((k) => <td key={k} className="border px-2 py-1">{taka(sum(k))}</td>)}
              <td className="border px-2 py-1" />
              <td className="border px-2 py-1">{taka(sum("total_credit"))}</td>
              <td className="border px-2 py-1">{taka(sum("total_debit"))}</td>
              <td className="border px-2 py-1">{taka(sum("total_net"))}</td>
              <td className="border px-2 py-1">{taka(shown.at(-1)?.balance ?? 0)}</td>
              <td className="border px-2 py-1">{taka(ledger.advance)}</td>
              <td className="border px-2 py-1">{taka(shown.at(-1) ? Number(shown.at(-1)?.balance) + ledger.advance : 0)}</td>
              <td className="border px-2 py-1" />
              {admin && <td className="border px-2 py-1 print:hidden" />}
            </tr>
          </tfoot>
        </table>
      </div>

      {ledger.note && <p className="mt-3 text-sm"><strong>Note:</strong> {ledger.note}</p>}
      {ledger.footnote && <p className="text-sm"><strong>Footnote:</strong> {ledger.footnote}</p>}

      {admin && (
        <details className="mt-6 rounded border p-4 print:hidden">
          <summary className="cursor-pointer font-semibold">Add / change a month or summary</summary>
          <div className="mt-3 grid gap-6 lg:grid-cols-2">
            <form action={saveMonth} className="grid gap-2 sm:grid-cols-3">
              <h2 className="font-semibold sm:col-span-3">Save a month</h2>
              <label className="text-xs">Year <input name="year" type="number" min="2020" max="2100" defaultValue={year} required className={`${box} w-full`} /></label>
              <label className="text-xs">Month <select name="month" className={`${box} w-full`}>
                {MONTH_NAMES.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
              </select></label>
              <div className="sm:col-span-3" />
              {NUMERIC_FIELDS.map((k) => (
                <label key={k} className="text-xs">{k.replace(/_/g, " ")}
                  <input name={k} type="number" min="0" step="0.01" defaultValue="0" className={`${box} w-full`} />
                </label>
              ))}
              <label className="text-xs sm:col-span-3">Description <input name="description" className={`${box} w-full`} /></label>
              <label className="text-xs sm:col-span-3">Note <input name="note" className={`${box} w-full`} /></label>
              <button className={`${btn} sm:col-span-3`}>Save month</button>
            </form>

            <form action={saveMeta} className="flex flex-col gap-2">
              <h2 className="font-semibold">Summary (Advance &amp; notes)</h2>
              <input type="hidden" name="year" value={year} />
              <label className="text-xs">Advance <input name="advance" type="number" min="0" step="0.01" defaultValue={ledger.advance} className={`${box} w-full`} /></label>
              <label className="text-xs">Note <textarea name="note" defaultValue={ledger.note} rows={3} className={`${box} w-full`} /></label>
              <label className="text-xs">Footnote <input name="footnote" defaultValue={ledger.footnote} className={`${box} w-full`} /></label>
              <button className={btn}>Save summary</button>
            </form>
          </div>
        </details>
      )}
    </main>
  );
}
