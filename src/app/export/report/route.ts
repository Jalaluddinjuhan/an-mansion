import { requireUser } from "@/lib/auth";
import { reportYear, yearReport } from "@/lib/report";

// quotes every cell, and stops Excel from running text as a formula
const cell = (v: unknown) => {
  const s = String(v);
  return `"${(/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`;
};

export async function GET(request: Request) {
  await requireUser("admin", "viewer");
  const year = reportYear(new URL(request.url).searchParams.get("year"));
  const { entries } = await yearReport(year);
  const rows = [["Date", "Type", "Name", "Details", "Amount"],
    ...entries.map((e) => [e.day, e.kind, e.name, e.details, Number(e.amount)])];
  return new Response("﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="an-mansion-${year}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
