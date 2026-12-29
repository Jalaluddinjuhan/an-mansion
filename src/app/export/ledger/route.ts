import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { CREDIT_FIELDS, DEBIT_FIELDS, loadLedger } from "@/lib/ledger";

export async function GET(req: Request) {
  await requireUser("admin", "viewer");
  const yearParam = new URL(req.url).searchParams.get("year");
  const ledger = await loadLedger(db());
  const years = [...new Set(ledger.months.map((m) => m.year))];
  const year = years.includes(Number(yearParam)) ? Number(yearParam) : years.at(-1);
  const rows = ledger.months.filter((m) => m.year === year);
  const head = ["Year", "Month", ...CREDIT_FIELDS, ...DEBIT_FIELDS,
    "Description", "Total Credit", "Total Debit", "Total Net", "Balance", "Advance", "Balance + Advance", "Note"];
  const cell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [head.map(cell).join(","), ...rows.map((m) => [
    m.year, m.month_name, ...CREDIT_FIELDS.map((k) => m[k]), ...DEBIT_FIELDS.map((k) => m[k]),
    m.description, m.total_credit, m.total_debit, m.total_net, m.balance,
    m.month === 1 && m.year === ledger.months[0]?.year ? ledger.advance : "",
    m.year === ledger.months.at(-1)?.year && m.month === ledger.months.at(-1)?.month ? ledger.withAdvance : "",
    m.note,
  ].map(cell).join(","))].join("\r\n");

  return new Response("\uFEFF" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="A-N-Mansion-Ledger-${year}.csv"`,
    },
  });
}
