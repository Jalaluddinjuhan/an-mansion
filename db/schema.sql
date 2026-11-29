-- A.N. Mansion accounts: run once in the Neon SQL Editor
create table users (
  id serial primary key,
  name text not null,
  username text not null unique,
  password_hash text not null,
  role text not null check (role in ('admin','viewer','tenant')),
  created_at timestamptz not null default now()
);

create table units (
  id serial primary key,
  floor int not null default 0,
  code text not null unique,
  owner_occupied boolean not null default false
);

create table tenancies (
  id serial primary key,
  unit_id int not null references units(id),
  user_id int references users(id),
  tenant_name text not null,
  phone text,
  start_date date not null,
  end_date date check (end_date >= start_date)
);
-- one active tenant per unit
create unique index one_active_tenancy on tenancies(unit_id) where end_date is null;

create table rent_rates (
  id serial primary key,
  tenancy_id int not null references tenancies(id),
  amount numeric(12,2) not null check (amount >= 0),
  effective_from date not null,
  unique (tenancy_id, effective_from)
);

create table charges (
  id serial primary key,
  tenancy_id int not null references tenancies(id),
  month date not null check (extract(day from month) = 1),
  type text not null check (type in ('rent','gas')),
  amount numeric(12,2) not null check (amount >= 0),
  discount numeric(12,2) not null default 0 check (discount >= 0 and discount <= amount),
  note text,
  unique (tenancy_id, month, type)
);

create table payments (
  id serial primary key,
  charge_id int not null references charges(id),
  paid_on date not null,
  amount numeric(12,2) not null check (amount > 0),
  method text not null check (method in ('cash','advance'))
);

create table advances (
  id serial primary key,
  tenancy_id int not null references tenancies(id),
  entry_date date not null,
  type text not null check (type in ('received','adjusted','refunded')),
  amount numeric(12,2) not null check (amount > 0),
  payment_id int references payments(id)
);

create table expense_categories (
  id serial primary key,
  name text not null unique
);

create table expenses (
  id serial primary key,
  category_id int not null references expense_categories(id),
  spent_on date not null,
  amount numeric(12,2) not null check (amount > 0),
  description text,
  receipt_url text
);

create table bank_deposits (
  id serial primary key,
  deposited_on date not null,
  amount numeric(12,2) not null check (amount > 0),
  note text
);

create table activity_logs (
  id serial primary key,
  user_id int references users(id),
  action text not null,
  table_name text not null,
  record_id int,
  created_at timestamptz not null default now()
);

create view cash_summary as
with t as (
  select
    (select coalesce(sum(amount),0) from payments where method = 'cash') as cash_in,
    (select coalesce(sum(amount),0) from advances where type = 'received') as adv_in,
    (select coalesce(sum(amount),0) from advances where type = 'adjusted') as adv_adjusted,
    (select coalesce(sum(amount),0) from advances where type = 'refunded') as adv_refunded,
    (select coalesce(sum(amount),0) from expenses) as spent,
    (select coalesce(sum(amount),0) from bank_deposits) as deposited
)
select
  cash_in + adv_in - adv_refunded - spent - deposited as cash_in_hand,
  adv_in - adv_adjusted - adv_refunded as advance_held,
  cash_in + adv_adjusted - spent - deposited as balance
from t;

create view charge_dues as
select c.id as charge_id, c.tenancy_id, c.month, c.type,
  c.amount - c.discount - coalesce(sum(p.amount),0) as due,
  -- due only after the 10th of that month (Bangladesh time)
  (now() at time zone 'Asia/Dhaka')::date > c.month + 9 as past_due_date
from charges c left join payments p on p.charge_id = c.id
group by c.id;

insert into units (floor, code, owner_occupied) values (0,'A1',true), (0,'B1',false), (0,'C1',false);
insert into expense_categories (name) values ('Gas'), ('Electric'), ('WASA'), ('City Corporation'), ('Maintenance');
