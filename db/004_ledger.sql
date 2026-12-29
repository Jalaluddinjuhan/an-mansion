-- Sheet-faithful monthly ledger (imported from Accounts.xlsx)
create table if not exists ledger_months (
  year int not null,
  month int not null check (month between 1 and 12),
  month_name text not null,
  b1_rent numeric(12,2) not null default 0,
  b1_gas numeric(12,2) not null default 0,
  c1_rent numeric(12,2) not null default 0,
  c1_gas numeric(12,2) not null default 0,
  gas numeric(12,2) not null default 0,
  wasa numeric(12,2) not null default 0,
  electric numeric(12,2) not null default 0,
  bank numeric(12,2) not null default 0,
  city numeric(12,2) not null default 0,
  maintenance numeric(12,2) not null default 0,
  description text not null default '',
  note text not null default '',
  primary key (year, month)
);

create table if not exists ledger_meta (
  key text primary key,
  value text not null
);

-- Rows generated from the sheet are tagged so manual entries stay untouched when a sheet month is edited.
alter table charges add column if not exists ledger_month date;
alter table expenses add column if not exists ledger_month date;
alter table bank_deposits add column if not exists ledger_month date;
alter table advances add column if not exists ledger_synced boolean not null default false;
