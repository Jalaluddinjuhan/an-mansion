import { Nav } from "@/components/Nav";
import { PrintButton } from "@/components/PrintButton";
import { requireUser } from "@/lib/auth";
import { taka } from "@/lib/format";
import { reportYear, yearReport } from "@/lib/report";

export default async function Reports({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const user = await requireUser("admin", "viewer");
  const year = reportYear((await searchParams).year);
  const { opening, months, categories } = await yearReport(year);
  const shown = months.filter((m) => !m.empty);
  const total = (k: "income" | "expense" | "deposit") => shown.reduce((n, m) => n + m[k], 0);
  const closing = shown.length ? shown[shown.length - 1].balance : opening;

  return (
    <main className="mx-auto max-w-3xl p-4">
      <Nav user={user} />
      <h1 className="mb-4 text-2xl font-semibold">A.N. Mansion report {year}</h1>
      <div className="mb-4 flex flex-wrap items-center gap-3 print:hidden">
        <form className="flex gap-2">
          <input name="year" type="number" min="2022" max="2099" defaultValue={year} aria-label="Year" className="w-28 rounded border bg-transparent p-2" />
          <button className="rounded bg-blue-700 px-3 py-2 text-white">Show</button>
        </form>
        <PrintButton />
        <a href={`/export/report?year=${year}`} className="underline">Download for Excel (CSV)</a>
      </div>

      <p className="mb-2">Opening balance: {taka(opening)}</p>
      <table className="w-full text-right">
        <thead><tr><th className="text-left">Month</th><th>Income</th><th>Expense</th><th>Bank</th><th>Balance</th></tr></thead>
        <tbody>
          {shown.map((m) => (
            <tr key={m.key} className="border-t">
              <td className="text-left">{new Date(`${m.key}-01T00:00:00Z`).toLocaleString("en-US", { month: "short", timeZone: "UTC" })}</td>
              <td>{taka(m.income)}</td><td>{taka(m.expense)}</td><td>{taka(m.deposit)}</td><td>{taka(m.balance)}</td>
            </tr>
          ))}
          <tr className="border-t-2 font-semibold">
            <td className="text-left">Total</td><td>{taka(total("income"))}</td><td>{taka(total("expense"))}</td>
            <td>{taka(total("deposit"))}</td><td>{taka(closing)}</td>
          </tr>
        </tbody>
      </table>
      <p className="mt-2 text-sm">Balance does not include advance held.</p>

      <h2 className="mt-6 mb-2 text-lg font-semibold">Expense by category</h2>
      <table className="w-full">
        <tbody>
          {[...categories].sort((a, b) => b[1] - a[1]).map(([name, value]) => (
            <tr key={name} className="border-t"><td>{name}</td><td className="text-right">{taka(value)}</td></tr>
          ))}
        </tbody>
      </table>
      {!categories.size && <p>No expense in {year}.</p>}
    </main>
  );
}
