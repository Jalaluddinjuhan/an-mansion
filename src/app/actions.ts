"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { createSession, deleteSession } from "@/lib/session";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function login(f: FormData) {
  const username = text(f, "username").toLowerCase();
  const password = String(f.get("password") ?? "");
  const sql = db();
  const [u] = await sql`
    select id, role, password_hash, coalesce(locked_until > now(), false) as locked
    from users where username = ${username} and active`;

  if (u?.locked) redirect("/login?error=locked");
  if (!u || !(await bcrypt.compare(password, u.password_hash as string))) {
    // 5 wrong passwords lock the account for 15 minutes
    if (u) {
      await sql`update users set
        locked_until = case when failed_attempts >= 4 then now() + interval '15 minutes' end,
        failed_attempts = case when failed_attempts >= 4 then 0 else failed_attempts + 1 end
        where id = ${u.id}`;
    }
    redirect("/login?error=wrong");
  }

  await sql`update users set failed_attempts = 0, locked_until = null where id = ${u.id}`;
  await createSession(u.id as number);
  redirect(u.role === "tenant" ? "/my" : "/");
}

export async function logout() {
  await deleteSession();
  redirect("/login");
}

export async function addUser(f: FormData) {
  const admin = await requireUser("admin");
  const name = text(f, "name");
  const username = text(f, "username").toLowerCase();
  const password = String(f.get("password") ?? "");
  const role = text(f, "role");
  if (!name || !/^[a-z0-9._-]{3,30}$/.test(username) || password.length < 8 ||
      !["admin", "viewer", "tenant"].includes(role)) {
    redirect("/users?error=invalid");
  }
  const hash = await bcrypt.hash(password, 12);
  const sql = db();
  const [row] = await sql`
    insert into users (name, username, password_hash, role)
    values (${name}, ${username}, ${hash}, ${role})
    on conflict (username) do nothing returning id`;
  if (!row) redirect("/users?error=taken");
  await sql`insert into activity_logs (user_id, action, table_name, record_id)
    values (${admin.id}, 'create', 'users', ${row.id})`;
  redirect("/users?ok=added");
}

export async function setActive(f: FormData) {
  const admin = await requireUser("admin");
  const id = Number(f.get("id"));
  const active = f.get("active") === "true";
  if (id === admin.id) redirect("/users?error=self");
  const sql = db();
  await sql`update users set active = ${active}, failed_attempts = 0, locked_until = null where id = ${id}`;
  await sql`insert into activity_logs (user_id, action, table_name, record_id)
    values (${admin.id}, ${active ? "enable" : "disable"}, 'users', ${id})`;
  revalidatePath("/users");
}

export async function resetPassword(f: FormData) {
  const admin = await requireUser("admin");
  const id = Number(f.get("id"));
  const password = String(f.get("password") ?? "");
  if (password.length < 8) redirect("/users?error=invalid");
  const hash = await bcrypt.hash(password, 12);
  const sql = db();
  await sql`update users set password_hash = ${hash}, failed_attempts = 0, locked_until = null where id = ${id}`;
  await sql`insert into activity_logs (user_id, action, table_name, record_id)
    values (${admin.id}, 'reset password', 'users', ${id})`;
  redirect("/users?ok=password");
}

export async function renameUser(f: FormData) {
  const admin = await requireUser("admin");
  const id = Number(f.get("id"));
  const name = text(f, "name");
  if (!name) redirect("/users?error=invalid");
  const sql = db();
  await sql`update users set name = ${name} where id = ${id}`;
  await sql`insert into activity_logs (user_id, action, table_name, record_id)
    values (${admin.id}, 'rename', 'users', ${id})`;
  redirect("/users?ok=renamed");
}
