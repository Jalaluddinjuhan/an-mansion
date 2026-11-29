-- run once in the Neon SQL Editor, after schema.sql
alter table users
  add column active boolean not null default true,
  add column failed_attempts int not null default 0,
  add column locked_until timestamptz;
