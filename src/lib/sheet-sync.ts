import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import type { Sql } from "./db";
import {
  CREDIT_FIELDS, DEBIT_FIELDS, MONTH_NAMES, NUMERIC_FIELDS,
  syncAdvance, syncMonthToDerived, type LedgerRow,
} from "./ledger";

export const SHEET_PATH = process.env.ACCOUNTS_XLSX ||
  "C:\\Users\\USER\\OneDrive\\Documents\\A N Mantion\\Accounts.xlsx";
const JSON_PATH = path.join(process.cwd(), "data", "accounts.json");
const SHEET_XML = "xl/worksheets/sheet1.xml";
const WORKBOOK_XML = "xl/workbook.xml";

const decodeXml = (s: string) => s
  .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'");
const encodeXml = (s: string) => s
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const colIndex = (col: string) => col.split("").reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
const amount = (v: string | undefined) => {
  const s = String(v ?? "").trim();
  if (!s || s.toLowerCase() === "null") return 0;
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
};

export type SheetData = {
  months: LedgerRow[];
  advance: number;
  note: string;
  footnote: string;
};

// Reads A1:T1000 of the real Accounts.xlsx (shared strings + inline strings).
export function parseSheetXml(xml: string, sharedXml: string): SheetData {
  const strings = [...sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => decodeXml(t[1])).join("")
  );
  const rows = new Map<number, Record<string, string>>();
  for (const m of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
    const r = Number(m[1].match(/\br="(\d+)"/)?.[1]);
    const cells: Record<string, string> = {};
    for (const c of m[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = Object.fromEntries([...c[1].matchAll(/(\w+)="([^"]*)"/g)].map((a) => [a[1], a[2]]));
      const col = (attrs.r || "").replace(/\d+/g, "");
      const body = c[2] || "";
      let value = "";
      if (attrs.t === "inlineStr") {
        value = [...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => decodeXml(t[1])).join("");
      } else {
        const v = body.match(/<v>([\s\S]*?)<\/v>/);
        if (v) value = attrs.t === "s" ? strings[Number(v[1])] ?? "" : decodeXml(v[1]);
      }
      cells[col] = value;
    }
    rows.set(r, cells);
  }
  const months: LedgerRow[] = [];
  let year = 0;
  for (let r = 5; r <= 76; r++) {
    const c = rows.get(r) || {};
    if (c.A) year = Number(c.A);
    const month = MONTH_NAMES.indexOf(String(c.B ?? "").trim()) + 1;
    if (!year || !month) continue;
    const row = {
      year, month, month_name: MONTH_NAMES[month - 1],
      b1_rent: amount(c.C), b1_gas: amount(c.D), c1_rent: amount(c.E), c1_gas: amount(c.F),
      gas: amount(c.G), wasa: amount(c.H), electric: amount(c.I),
      bank: amount(c.J), city: amount(c.K), maintenance: amount(c.L),
      description: String(c.M ?? "").trim(), note: String(c.T ?? "").trim(),
    };
    months.push(row);
  }
  return {
    months,
    advance: amount(rows.get(5)?.R),
    note: String(rows.get(5)?.T ?? "").trim(),
    footnote: String(rows.get(80)?.C ?? "").trim(),
  };
}

export function readExcel(source = SHEET_PATH): { data: SheetData; files: Record<string, Uint8Array> } {
  const files = unzipSync(new Uint8Array(fs.readFileSync(/*turbopackIgnore: true*/ source)));
  const xml = strFromU8(files[SHEET_XML]);
  const sharedXml = strFromU8(files["xl/sharedStrings.xml"] ?? new Uint8Array());
  return { data: parseSheetXml(xml, sharedXml), files };
}

function cellXml(ref: string, style: string, value: number | string): string {
  const s = style ? ` s="${style}"` : "";
  if (typeof value === "number") return `<c r="${ref}"${s}><v>${value}</v></c>`;
  if (!value) return `<c r="${ref}"${s}/>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${encodeXml(value)}</t></is></c>`;
}

function patchRow(rowXml: string, rowNum: number, cells: Record<string, number | string>) {
  let out = rowXml;
  for (const [col, val] of Object.entries(cells)) {
    const ref = `${col}${rowNum}`;
    const pattern = new RegExp(`<c\\b([^>]*?\\br="${ref}"[^>]*?)(?:\\/>|>[\\s\\S]*?<\\/c>)`);
    const found = out.match(pattern);
    const style = found?.[1].match(/\bs="([^"]*)"/)?.[1] ?? "";
    const replacement = cellXml(ref, style, val);
    if (found) {
      out = out.replace(pattern, () => replacement);
    } else {
      // Insert in column order inside the row.
      const cellRefs = [...out.matchAll(/<c\b[^>]*\br="([A-Z]+)\d+"/g)].map((m) => colIndex(m[1]));
      const at = cellRefs.findIndex((i) => i > colIndex(col));
      if (at >= 0) {
        const target = out.matchAll(/<c\b[^>]*\br="([A-Z]+)\d+"/g);
        let k = 0, pos = 0;
        for (const m of target) { if (k === at) { pos = m.index!; break; } k++; }
        out = out.slice(0, pos) + replacement + out.slice(pos);
      } else {
        out = out.replace(/<\/row>$/, `${replacement}</row>`);
      }
    }
  }
  return out;
}

// Updates only the cached <v> of a formula cell, preserving shared formulas (<f t="shared">).
function patchCachedValue(rowXml: string, ref: string, value: number): string {
  const pattern = new RegExp(`(<c\\b[^>]*\\br="${ref}"[^>]*?>)([\\s\\S]*?)(<\\/c>)`);
  return rowXml.replace(pattern, (_all, open: string, body: string, close: string) => {
    const v = `<v>${value}</v>`;
    return /<v>[\s\S]*?<\/v>/.test(body) ? `${open}${body.replace(/<v>[\s\S]*?<\/v>/, v)}${close}`
      : `${open}${body}${v}${close}`;
  });
}

// Reads one cell from a row XML, resolving shared strings (year and month columns use them).
function cellText(rowXml: string, col: string, sharedStrings: string[]): string {
  const m = rowXml.match(new RegExp(`<c\\b([^>]*?\\br="${col}\\d+"[^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/c>)`));
  if (!m) return "";
  const attrs = Object.fromEntries([...m[1].matchAll(/(\w+)="([^"]*)"/g)].map((a) => [a[1], a[2]]));
  const body = m[2] || "";
  if (attrs.t === "inlineStr") {
    return [...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => decodeXml(t[1])).join("");
  }
  const v = body.match(/<v>([\s\S]*?)<\/v>/);
  if (!v) return "";
  const raw = decodeXml(v[1]);
  return attrs.t === "s" ? sharedStrings[Number(raw)] ?? "" : raw;
}

export function writeExcelBytes(files: Record<string, Uint8Array>, data: SheetData): Uint8Array {
  let xml = strFromU8(files[SHEET_XML]);
  const shared = strFromU8(files["xl/sharedStrings.xml"] ?? new Uint8Array());
  const sharedStrings = [...shared.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((s) =>
    [...s[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => decodeXml(t[1])).join("")
  );
  const byKey = new Map(data.months.map((m) => [`${m.year}-${m.month}`, m]));
  let running = 0;
  let year = 0;
  let row5 = "";
  for (let r = 5; r <= 76; r++) {
    const rowMatch = xml.match(new RegExp(`<row\\b[^>]*\\br="${r}"[^>]*>[\\s\\S]*?<\\/row>`));
    if (!rowMatch) continue;
    let rowXml = rowMatch[0];
    const yearCell = cellText(rowXml, "A", sharedStrings);
    if (yearCell) year = Number(yearCell);
    const monthName = cellText(rowXml, "B", sharedStrings);
    const m = byKey.get(`${year}-${MONTH_NAMES.indexOf(monthName) + 1}`);
    if (!m) continue;
    const cells: Record<string, number | string> = {};
    for (const k of NUMERIC_FIELDS) cells[cellLetter(k)] = m[k];
    cells.M = m.description;
    cells.T = m.note;
    const credit = CREDIT_FIELDS.reduce((s, k) => s + m[k], 0);
    const debit = DEBIT_FIELDS.reduce((s, k) => s + m[k], 0);
    running += credit - debit;
    if (r === 5) {
      cells.R = data.advance;
      cells.T = data.note;
    }
    rowXml = patchRow(rowXml, r, cells);
    rowXml = patchCachedValue(rowXml, `N${r}`, credit);
    rowXml = patchCachedValue(rowXml, `O${r}`, debit);
    rowXml = patchCachedValue(rowXml, `P${r}`, credit - debit);
    if (r === 5) {
      rowXml = patchCachedValue(rowXml, "Q5", running);
      rowXml = patchCachedValue(rowXml, "S5", running + data.advance);
      row5 = rowXml;
    }
    xml = xml.replace(rowMatch[0], () => rowXml);
  }
  // Q5/S5 are whole-sheet summary formulas (SUM(P5:P76), SUM(Q5:R76)); update after the loop.
  if (row5) {
    xml = xml.replace(row5, () =>
      patchCachedValue(patchCachedValue(row5, "Q5", running), "S5", running + data.advance));
  }
  // Footnote on C80.
  const row80 = xml.match(/<row\b[^>]*\br="80"[^>]*>[\s\S]*?<\/row>/);
  if (row80) xml = xml.replace(row80[0], () => patchRow(row80[0], 80, { C: data.footnote }));
  files[SHEET_XML] = strToU8(xml);

  const workbook = strFromU8(files[WORKBOOK_XML] ?? new Uint8Array());
  if (workbook && !/fullCalcOnLoad/.test(workbook)) {
    files[WORKBOOK_XML] = strToU8(workbook.replace(/<calcPr\b([^>]*)\/>/, '<calcPr$1 fullCalcOnLoad="1"/>'));
  }
  return zipSync(files, { level: 6 });
}

const CELLS = ["C", "D", "E", "F", "G", "H", "I", "J", "K", "L"] as const;
const cellLetter = (k: string) => CELLS[NUMERIC_FIELDS.indexOf(k as typeof NUMERIC_FIELDS[number])];

// Windows: Excel keeps Accounts.xlsx exclusively locked while it is open.
// Update the already-open workbook through Excel COM and let Excel save it (formulas recalc automatically).
function writeExcelViaCom(data: SheetData, source: string) {
  const letters = "CDEFGHIJKL".split("");
  const payload = {
    fileName: path.basename(source),
    fullName: source,
    advance: data.advance,
    note: data.note,
    footnote: data.footnote,
    rows: data.months.map((m) => ({
      ...Object.fromEntries(NUMERIC_FIELDS.map((k, i) => [letters[i], m[k]])),
      M: m.description, T: m.note,
    })),
  };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "an-mansion-"));
  const payloadFile = path.join(dir, "payload.json");
  const script = path.join(process.cwd(), "scripts", "sync-excel-com.ps1");
  try {
    fs.writeFileSync(payloadFile, JSON.stringify(payload), "utf8");
    const out = execFileSync("powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script, payloadFile],
      { encoding: "utf8", timeout: 30_000, windowsHide: true });
    if (!out.includes("OK")) throw new Error(out.trim() || "Excel COM sync returned no confirmation");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export function writeExcelFile(data: SheetData, source = SHEET_PATH) {
  const tmp = `${source}.tmp`;
  try {
    const { files } = readExcel(source);
    const bytes = writeExcelBytes(files, data);
    fs.writeFileSync(/*turbopackIgnore: true*/ tmp, Buffer.from(bytes));
    fs.renameSync(/*turbopackIgnore: true*/ tmp, source);
  } catch {
    try { fs.rmSync(/*turbopackIgnore: true*/ tmp, { force: true }); } catch { /* ignore */ }
    writeExcelViaCom(data, source);
  }
  // Keep data/accounts.json aligned with the sheet for the standalone importer / backup.
  fs.mkdirSync(path.dirname(JSON_PATH), { recursive: true });
  fs.writeFileSync(JSON_PATH, JSON.stringify({
    source: path.basename(source), imported_at: new Date().toISOString(),
    advance: data.advance, note: data.note, footnote: data.footnote, months: data.months,
  }, null, 2) + "\n");
}

export function sheetSignature(source = SHEET_PATH): string | null {
  try {
    const s = fs.statSync(/*turbopackIgnore: true*/ source, { bigint: true });
    return `${s.mtimeNs}:${s.size}`;
  } catch {
    return null;
  }
}

export async function readDbSheet(sql: Sql): Promise<SheetData> {
  const rows = await sql`select * from ledger_months order by year, month`;
  const meta = await sql`select key, value from ledger_meta`;
  const get = (k: string) => String(meta.find((m) => m.key === k)?.value ?? "");
  return {
    months: rows.map((r) => ({
      year: Number(r.year), month: Number(r.month), month_name: String(r.month_name),
      b1_rent: Number(r.b1_rent), b1_gas: Number(r.b1_gas),
      c1_rent: Number(r.c1_rent), c1_gas: Number(r.c1_gas),
      gas: Number(r.gas), wasa: Number(r.wasa), electric: Number(r.electric),
      bank: Number(r.bank), city: Number(r.city), maintenance: Number(r.maintenance),
      description: String(r.description ?? ""), note: String(r.note ?? ""),
    })),
    advance: Number(get("advance")), note: get("note"), footnote: get("footnote"),
  };
}

const setMeta = (sql: Sql, pairs: [string, string][]) =>
  Promise.all(pairs.map(([key, value]) => sql`insert into ledger_meta (key, value)
    values (${key}, ${value}) on conflict (key) do update set value = excluded.value`));

const equalMonth = (a: LedgerRow, b: LedgerRow) =>
  NUMERIC_FIELDS.every((k) => Number(a[k]) === Number(b[k])) &&
  a.description === b.description && a.note === b.note;

// Pulls Excel changes into the site (only months that actually changed are re-synced).
export async function syncFromExcelIfChanged(sql: Sql): Promise<boolean> {
  const sig = sheetSignature();
  if (!sig) return false;
  const meta = await sql`select key, value from ledger_meta where key in ('sheet_sig','sheet_dirty')`;
  const get = (k: string) => String(meta.find((m) => m.key === k)?.value ?? "");
  if (get("sheet_sig") === sig && get("sheet_dirty") !== "1") return false;

  let excel: SheetData;
  try { excel = readExcel().data; } catch { return false; }
  if (!excel.months.length) return false;

  const dbSheet = await readDbSheet(sql);
  const dbByKey = new Map(dbSheet.months.map((m) => [`${m.year}-${m.month}`, m]));
  const excelKeys = new Set(excel.months.map((m) => `${m.year}-${m.month}`));

  for (const m of excel.months) {
    const key = `${m.year}-${m.month}`;
    const existing = dbByKey.get(key);
    if (existing && equalMonth(existing, m)) continue;
    await sql`insert into ledger_months (year, month, month_name, b1_rent, b1_gas, c1_rent, c1_gas,
      gas, wasa, electric, bank, city, maintenance, description, note)
      values (${m.year},${m.month},${m.month_name},${m.b1_rent},${m.b1_gas},${m.c1_rent},${m.c1_gas},
        ${m.gas},${m.wasa},${m.electric},${m.bank},${m.city},${m.maintenance},${m.description},${m.note})
      on conflict (year, month) do update set
        b1_rent=excluded.b1_rent, b1_gas=excluded.b1_gas, c1_rent=excluded.c1_rent, c1_gas=excluded.c1_gas,
        gas=excluded.gas, wasa=excluded.wasa, electric=excluded.electric, bank=excluded.bank,
        city=excluded.city, maintenance=excluded.maintenance,
        description=excluded.description, note=excluded.note`;
    await syncMonthToDerived(sql, m);
  }
  for (const m of dbSheet.months) {
    const key = `${m.year}-${m.month}`;
    if (!excelKeys.has(key)) {
      const day = `${m.year}-${String(m.month).padStart(2, "0")}-01`;
      await sql`delete from payments where charge_id in (select id from charges where ledger_month = ${day}::date)`;
      await sql`delete from charges where ledger_month = ${day}::date`;
      await sql`delete from expenses where ledger_month = ${day}::date`;
      await sql`delete from bank_deposits where ledger_month = ${day}::date`;
      await sql`delete from ledger_months where year = ${m.year} and month = ${m.month}`;
    }
  }
  if (dbSheet.advance !== excel.advance) await syncAdvance(sql, excel.advance);
  await setMeta(sql, [
    ["advance", String(excel.advance)], ["note", excel.note], ["footnote", excel.footnote],
    ["sheet_sig", sig], ["sheet_dirty", "0"],
  ]);
  fs.mkdirSync(path.dirname(JSON_PATH), { recursive: true });
  fs.writeFileSync(JSON_PATH, JSON.stringify({
    source: path.basename(SHEET_PATH), imported_at: new Date().toISOString(), ...excel,
  }, null, 2) + "\n");
  const state = globalThis.__anMansionDb as { sheetSig?: string | null; dirty?: boolean } | undefined;
  if (state) { state.sheetSig = sig; state.dirty = false; }
  return true;
}

// Pushes site /ledger edits back into Accounts.xlsx.
export async function syncToExcel(sql: Sql): Promise<{ ok: boolean; error?: string }> {
  const data = await readDbSheet(sql);
  const state = globalThis.__anMansionDb as { sheetSig?: string | null; dirty?: boolean } | undefined;
  try {
    writeExcelFile(data);
    const sig = sheetSignature();
    await setMeta(sql, [["sheet_sig", sig ?? ""], ["sheet_dirty", "0"]]);
    if (state) { state.sheetSig = sig; state.dirty = false; }
    return { ok: true };
  } catch (e) {
    await setMeta(sql, [["sheet_dirty", "1"]]);
    if (state) state.dirty = true;
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
