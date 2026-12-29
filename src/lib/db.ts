import { neon } from "@neondatabase/serverless";
import { PGlite } from "@electric-sql/pglite";
import bcrypt from "bcryptjs";
import fs from "node:fs";
import path from "node:path";
import sheet from "../../data/accounts.json";
import unpaid from "../../data/unpaid-rent.json";
import tenants from "../../data/tenants.json";
import { syncAllToDerived } from "./ledger";
import { sheetSignature, syncFromExcelIfChanged, syncToExcel } from "./sheet-sync";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
type QuerySpec = { text: string; values: unknown[] };
type SqlResult = Promise<Row[]> & { spec: QuerySpec };
export type Sql = ((strings: TemplateStringsArray, ...values: unknown[]) => SqlResult) & {
  transaction: (queries: SqlResult[]) => Promise<Row[]>;
};

type Runner = { query: (text: string, values?: unknown[]) => Promise<{ rows: unknown[] }> };

function specOf(strings: TemplateStringsArray, values: unknown[]): QuerySpec {
  let text = strings[0] ?? "";
  for (let i = 0; i < values.length; i++) text += `$${i + 1}${strings[i + 1] ?? ""}`;
  return { text, values };
}

function run(runner: Runner, spec: QuerySpec): Promise<Row[]> {
  return runner.query(spec.text, spec.values).then((r) => r.rows as Row[]);
}

export function makeSql(runner: Runner): Sql {
  const fn = ((strings: TemplateStringsArray, ...values: unknown[]) => {
    const spec = specOf(strings, values);
    return Object.assign(run(runner, spec), { spec }) as SqlResult;
  }) as Sql;
  fn.transaction = async (queries: SqlResult[]) => {
    let last: Row[] = [];
    if ("transaction" in runner && typeof runner.transaction === "function") {
      await (runner as PGlite).transaction(async (tx) => {
        for (const q of queries) last = await run(tx as unknown as Runner, q.spec);
      });
    } else {
      for (const q of queries) last = await run(runner, q.spec);
    }
    return last;
  };
  return fn;
}

const migration = (file: string) => {
  const raw = fs.readFileSync(path.join(process.cwd(), "db", file), "utf8");
  return raw
    .replace(/^insert into .*?;$/gim, "")
    .replace(/create table (?!if not exists )/gi, "create table if not exists ")
    .replace(/create view (?!or replace )/gi, "create or replace view ")
    .replace(/create unique index (?!if not exists )/gi, "create unique index if not exists ")
    .replace(/add column (?!if not exists )/gi, "add column if not exists ");
};

declare global {
  var __anMansionDb: {
    pg: PGlite;
    ready: Promise<void>;
    sheetSig?: string | null;
    dirty?: boolean;
  } | undefined;
}

async function bootstrap(pg: PGlite) {
  for (const file of ["schema.sql", "002_login.sql", "003_documents.sql", "004_ledger.sql"]) {
    await pg.exec(migration(file));
  }

  await pg.query(`insert into units (floor, code, owner_occupied) values (0,'A1',true), (0,'B1',false), (0,'C1',false)
    on conflict (code) do nothing`);
  await pg.query(`insert into expense_categories (name) values ('Gas'), ('Electric'), ('WASA'), ('City Corporation'), ('Maintenance')
    on conflict (name) do nothing`);

  const sheetRows = (await pg.query<{ count: number }>(`select count(*)::int as count from ledger_months`)).rows[0].count;
  if (!sheetRows) {
    for (const m of sheet.months) {
      await pg.query(
        `insert into ledger_months (year, month, month_name, b1_rent, b1_gas, c1_rent, c1_gas,
          gas, wasa, electric, bank, city, maintenance, description, note)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         on conflict (year, month) do nothing`,
        [m.year, m.month, m.month_name, m.b1_rent, m.b1_gas, m.c1_rent, m.c1_gas,
          m.gas, m.wasa, m.electric, m.bank, m.city, m.maintenance, m.description, m.note]
      );
    }
    await pg.query(`insert into ledger_meta (key, value) values ('advance', $1), ('note', $2), ('footnote', $3)
      on conflict (key) do nothing`, [String(sheet.advance), sheet.note, sheet.footnote]);
  }

  const charges = (await pg.query<{ count: number }>(`select count(*)::int as count from charges`)).rows[0].count;
  if (!charges) await syncAllToDerived(makeSql(pg as unknown as Runner));

  // Real tenant names/move-in dates for the active tenancies (replaces placeholder "Tenant B1/C1").
  for (const t of tenants.tenants) {
    await pg.query(`update tenancies set tenant_name = $1, start_date = $2::date
      where end_date is null
        and unit_id = (select id from units where code = $3)
        and tenant_name = $4`, [t.name, t.start_date, t.unit, `Tenant ${t.unit}`]);
  }

  // Rent increases and unpaid months recorded outside the sheet (e.g. B1 Nov–Dec 2026 @ 11,500).
  for (const r of unpaid.rent_rates) {
    await pg.query(`insert into rent_rates (tenancy_id, amount, effective_from)
      select id, $1, $2::date from tenancies
      where unit_id = (select id from units where code = $3) and end_date is null
      on conflict (tenancy_id, effective_from) do nothing`, [r.amount, r.effective_from, r.unit]);
  }
  for (const c of unpaid.unpaid_charges) {
    await pg.query(`insert into charges (tenancy_id, month, type, amount, note)
      select id, $1::date, $2, $3, $4 from tenancies
      where unit_id = (select id from units where code = $5) and end_date is null
        and not exists (select 1 from charges x where x.tenancy_id = tenancies.id
          and x.month = $1::date and x.type = $2)
      on conflict (tenancy_id, month, type) do nothing`,
      [c.month, c.type, c.amount, c.note, c.unit]);
  }

  const users = (await pg.query<{ count: number }>(`select count(*)::int as count from users`)).rows[0].count;
  if (!users) {
    const hash = await bcrypt.hash("admin1234", 10);
    await pg.query(`insert into users (name, username, password_hash, role)
      values ('Admin', 'admin', $1, 'admin') on conflict (username) do nothing`, [hash]);
  }
}

function local() {
  if (!globalThis.__anMansionDb) {
    const dir = path.join(process.cwd(), ".data", "pglite");
    fs.mkdirSync(path.dirname(dir), { recursive: true });
    const pg = new PGlite(dir);
    globalThis.__anMansionDb = { pg, ready: bootstrap(pg) };
  }
  return globalThis.__anMansionDb;
}

export function isLocalDb() {
  return !process.env.DATABASE_URL;
}

// With DATABASE_URL -> Neon (production). Without it -> local embedded Postgres seeded from Accounts.xlsx.
// In local mode every request checks whether Accounts.xlsx changed, and pulls new rows automatically.
export function db(): Sql {
  if (process.env.DATABASE_URL) return neon(process.env.DATABASE_URL) as unknown as Sql;
  const state = local();
  const sql = makeSql(state.pg as unknown as Runner);
  const ensure = async () => {
    await state.ready;
    const sig = sheetSignature();
    if (sig !== state.sheetSig || state.dirty) {
      await syncFromExcelIfChanged(sql);
      if (state.dirty) await syncToExcel(sql); // retry a pending write-back once Excel is closed
      state.sheetSig = sheetSignature();
    }
  };
  return Object.assign(
    ((strings: TemplateStringsArray, ...values: unknown[]) => {
      const spec = specOf(strings, values);
      const promise = ensure().then(() => run(state.pg as unknown as Runner, spec)) as SqlResult;
      return Object.assign(promise, { spec });
    }) as Sql,
    { transaction: (queries: SqlResult[]) => ensure().then(() => sql.transaction(queries)) }
  );
}
