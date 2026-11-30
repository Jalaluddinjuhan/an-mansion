-- run once in the Neon SQL Editor
create table tenant_documents (
  id serial primary key,
  tenancy_id int not null references tenancies(id) on delete cascade,
  kind text not null check (kind in ('NID front','NID back','Agreement','Photo','Other')),
  file_url text not null,
  created_at timestamptz not null default now()
);
