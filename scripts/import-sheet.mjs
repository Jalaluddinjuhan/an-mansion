// Converts the A.N. Mansion Accounts.xlsx ledger into data/accounts.json.
// Usage: npm run import-sheet [path-to-Accounts.xlsx]
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const DEFAULT_XLSX = "C:\\Users\\USER\\OneDrive\\Documents\\A N Mantion\\Accounts.xlsx";
const source = path.resolve(process.argv[2] || DEFAULT_XLSX);
const out = path.resolve("data/accounts.json");

function unzip(buffer) {
  const files = new Map();
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65558); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("Not a valid .xlsx (no ZIP end record)");
  const count = buffer.readUInt16LE(eocd + 10);
  let pos = buffer.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    if (buffer.readUInt32LE(pos) !== 0x02014b50) throw new Error("Bad ZIP central directory");
    const method = buffer.readUInt16LE(pos + 10);
    const size = buffer.readUInt32LE(pos + 20);
    const nameLen = buffer.readUInt16LE(pos + 28);
    const extraLen = buffer.readUInt16LE(pos + 30);
    const commentLen = buffer.readUInt16LE(pos + 32);
    const local = buffer.readUInt32LE(pos + 42);
    const name = buffer.toString("utf8", pos + 46, pos + 46 + nameLen);
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const raw = buffer.subarray(start, start + size);
    files.set(name, method === 8 ? zlib.inflateRawSync(raw) : raw);
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

const decode = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'");

const files = unzip(fs.readFileSync(source));
const ssXml = files.get("xl/sharedStrings.xml")?.toString("utf8") ?? "";
const strings = [...ssXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
  [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => decode(t[1])).join("")
);
const sheetXml = files.get("xl/worksheets/sheet1.xml")?.toString("utf8");
if (!sheetXml) throw new Error("xl/worksheets/sheet1.xml not found in workbook");

const rows = new Map();
for (const m of sheetXml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
  const r = Number(m[1].match(/\br="(\d+)"/)?.[1]);
  const cells = {};
  for (const c of m[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const attrs = Object.fromEntries([...c[1].matchAll(/(\w+)="([^"]*)"/g)].map((a) => [a[1], a[2]]));
    const col = (attrs.r || "").replace(/\d+/g, "");
    const body = c[2] || "";
    let value = "";
    if (attrs.t === "inlineStr") {
      value = [...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => decode(t[1])).join("");
    } else {
      const v = body.match(/<v>([\s\S]*?)<\/v>/);
      if (v) value = attrs.t === "s" ? strings[Number(v[1])] : decode(v[1]);
    }
    cells[col] = value;
  }
  rows.set(r, cells);
}

const MONTHS = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];
const amount = (v) => {
  const s = String(v ?? "").trim();
  if (!s || s.toLowerCase() === "null") return 0;
  const n = Number(s);
  if (!Number.isFinite(n)) throw new Error(`Non-numeric value in sheet: ${s}`);
  return n;
};
const text = (v) => String(v ?? "").trim();

const months = [];
let year = 0;
for (let r = 5; r <= 76; r++) {
  const c = rows.get(r) || {};
  if (c.A) year = Number(c.A);
  const month = MONTHS.indexOf(text(c.B)) + 1;
  if (!year || !month) throw new Error(`Missing year/month on row ${r}`);
  months.push({
    year, month, month_name: MONTHS[month - 1],
    b1_rent: amount(c.C), b1_gas: amount(c.D),
    c1_rent: amount(c.E), c1_gas: amount(c.F),
    gas: amount(c.G), wasa: amount(c.H), electric: amount(c.I),
    bank: amount(c.J), city: amount(c.K), maintenance: amount(c.L),
    description: text(c.M), note: text(c.T),
  });
}

const result = {
  source: path.basename(source),
  imported_at: new Date().toISOString(),
  advance: amount(rows.get(5)?.R),
  note: text(rows.get(5)?.T),
  footnote: text(rows.get(80)?.C),
  months,
};

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(result, null, 2) + "\n");
const credit = months.reduce((n, m) => n + m.b1_rent + m.b1_gas + m.c1_rent + m.c1_gas, 0);
const debit = months.reduce((n, m) => n + m.gas + m.wasa + m.electric + m.bank + m.city + m.maintenance, 0);
console.log(`Imported ${months.length} months (${months[0].year}-${months[0].month} .. ${months.at(-1).year}-${months.at(-1).month})`);
console.log(`Total credit ${credit}, debit ${debit}, balance ${credit - debit}, advance ${result.advance}, total ${credit - debit + result.advance}`);
