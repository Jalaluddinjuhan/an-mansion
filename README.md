# A.N. Mansion Accounts

`Accounts.xlsx` sheet-er data diye banano website. 2022–2027 porjonto month-wise ledger, dashboard, rent, expenses, bank, reports, login — sob kichu ek jaygay.

## Cholano (Local — kono setup lagbe na)

```powershell
npm install
npm run dev
```

Browser-e khulo: **http://localhost:3000**
Login: **admin** / **admin1234** (local mode-ei; online database use korle `npm run create-admin` diye admin banate hobe)

## Ek jaygai likhlei sob jaygay update hoy (Auto-sync)

`Accounts.xlsx` ar website ek-i data — duto-i direction-e auto-sync hoy, kono manual import ba `.data` delete korte hobe na:

1. **Excel-e edit kore save koro** → site refresh korlei notun data chole ashe (dashboard, ledger, rent, expenses, reports sob update hoy).
2. **Site-er `/ledger` page-e month edit kore Save koro** → `Accounts.xlsx` file-ta nije-i update hoye jay — **Excel khola thakleo** (khola Excel window-e live update hoye jay, close korte hobe na). Jodi Excel read-only / Protected View-e thake, tokhon Excel band kore **Sync Excel now** button-e click koro.

Sheet-er path badlate hobe: `ACCOUNTS_XLSX` environment variable set koro. Prothom bar ba backup-er jonno `npm run import-sheet` diye `data/accounts.json` abar banana jay (`npm run import-sheet -- "path\to\Accounts.xlsx"`).

## Data kothay thake

- `data/accounts.json` — `Accounts.xlsx` ER exact copy (72 months, advance, note).
- `data/tenants.json` — active tenant name o shuru date: B1 `Family (Kamal)` (01 Nov 2026), C1 `Bachelor (Samad + Sanim + Topu)` (01 Oct 2026). Purono placeholder `Tenant B1/C1` ar nei.
- `data/unpaid-rent.json` — sheet-e likha na thaka rent rate o baki month (ekhon: B1 11,500/mo, Nov + Dec 2026 unpaid). Edit korle `.data` delete kore `npm run dev` abar cholao.
- `.data/pglite/` — local embedded Postgres database (auto-create hoy, ignore kora hoyeche). Sheet-er data prothom bar-e etate load hoy; tarpor `Accounts.xlsx` ↔ site auto-sync thake.
- `DATABASE_URL` set korle site automatically **Neon Postgres**-e switch kore jay (production). Tobe Neon-e prothom bar `db/schema.sql`, `db/002_login.sql`, `db/003_documents.sql`, `db/004_ledger.sql` run korte hobe.

## Pages

| Page | Kaj |
|---|---|
| `/` | Dashboard — Balance (41,795), Advance (17,500), Balance + Advance (59,295), due list |
| `/ledger` | **Sheet-er exact ledger** — year tab, sob column, running balance, print, CSV download, month edit |
| `/rent` | Unit-wise rent & gas charges, payment, receipt |
| `/expenses` | Gas / WASA / Electric / City Corporation / Maintenance kharch + bill photo |
| `/deposits` | Bank deposit |
| `/units` | Units, tenants, rent rate, advance, documents |
| `/reports` | Year-wise report + CSV export |
| `/users`, `/activity` | Login user & audit log |

## Sheet-er column mapping

| Sheet | Site |
|---|---|
| C/D/E/F — B1 & C1 House Rent, Gas Bill (Credit) | `ledger_months.b1_rent`, `b1_gas`, `c1_rent`, `c1_gas` → rent/gas charges & cash payments |
| G/H/I/J/K/L — Gas, Wasa, Electric, Bank, City Corp., Maintenance (Debit) | `ledger_months.gas`, `wasa`, `electric`, `bank`, `city`, `maintenance` → expenses & bank deposits |
| M — Description, T — Note | `description`, `note` |
| N/O/P — Total Credit/Debit/Net | Auto-calculated |
| Q — Balance (41,795), R — Advance (17,500), S — Balance + Advance (59,295) | Auto-calculated; Advance `ledger_meta` + `advances` table-e save hoy |
