"use server";

import { del, put } from "@vercel/blob";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const types: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };

function back(f: FormData, result: string): never {
  const path = text(f, "back");
  const safe = /^\/(deposits|expenses(\?month=\d{4}-\d{2})?)$/.test(path) ? path : "/";
  revalidatePath("/", "layout");
  redirect(`${safe}${safe.includes("?") ? "&" : "?"}${result}`);
}

function amount(f: FormData) {
  const n = Number(text(f, "amount"));
  if (!Number.isFinite(n) || n <= 0 || n > 100_000_000) back(f, "error=invalid");
  return Math.round(n * 100) / 100;
}

function date(f: FormData) {
  const v = text(f, "date");
  const d = new Date(`${v}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) {
    back(f, "error=invalid");
  }
  return v;
}

async function log(userId: number, action: string, table: string, id: number) {
  await db()`insert into activity_logs (user_id, action, table_name, record_id)
    values (${userId}, ${action}, ${table}, ${id})`;
}

// returns the private file link, or null when no file was chosen
async function upload(f: FormData) {
  const file = f.get("receipt");
  if (!(file instanceof File) || !file.size) return null;
  if (!types[file.type] || file.size > 4 * 1024 * 1024) back(f, "error=file");
  try {
    const blob = await put(`receipts/bill.${types[file.type]}`, file, {
      access: "private", addRandomSuffix: true, contentType: file.type,
    });
    return blob.url;
  } catch (e) {
    console.error(e);
    back(f, "error=upload");
  }
}

async function removeFile(url: unknown) {
  if (!url) return;
  try { await del(url as string); } catch (e) { console.error(e); }
}

export async function saveExpense(f: FormData) {
  const admin = await requireUser("admin");
  const id = Number(text(f, "id")) || 0;
  const category = Number(text(f, "category_id"));
  const day = date(f);
  const value = amount(f);
  const description = text(f, "description") || null;
  if (!category) back(f, "error=invalid");
  const url = await upload(f);
  const sql = db();
  if (id) {
    const [old] = await sql`select receipt_url from expenses where id = ${id}`;
    if (!old) back(f, "error=invalid");
    await sql`update expenses set category_id = ${category}, spent_on = ${day}, amount = ${value},
      description = ${description}, receipt_url = coalesce(${url}::text, receipt_url) where id = ${id}`;
    if (url) await removeFile(old.receipt_url);
    await log(admin.id, "edit", "expenses", id);
  } else {
    const [row] = await sql`insert into expenses (category_id, spent_on, amount, description, receipt_url)
      values (${category}, ${day}, ${value}, ${description}, ${url}) returning id`;
    await log(admin.id, "create", "expenses", row.id as number);
  }
  back(f, "ok=saved");
}

export async function deleteExpense(f: FormData) {
  const admin = await requireUser("admin");
  const id = Number(text(f, "id"));
  const [row] = await db()`delete from expenses where id = ${id} returning receipt_url`;
  if (row) {
    await removeFile(row.receipt_url);
    await log(admin.id, "delete", "expenses", id);
  }
  back(f, "ok=saved");
}

export async function addCategory(f: FormData) {
  const admin = await requireUser("admin");
  const name = text(f, "name");
  if (!name) back(f, "error=invalid");
  const [row] = await db()`insert into expense_categories (name) values (${name})
    on conflict (name) do nothing returning id`;
  if (row) await log(admin.id, "create", "expense_categories", row.id as number);
  back(f, "ok=saved");
}

export async function saveDeposit(f: FormData) {
  const admin = await requireUser("admin");
  const id = Number(text(f, "id")) || 0;
  const day = date(f);
  const value = amount(f);
  const note = text(f, "note") || null;
  const [row] = id
    ? await db()`update bank_deposits set deposited_on = ${day}, amount = ${value}, note = ${note} where id = ${id} returning id`
    : await db()`insert into bank_deposits (deposited_on, amount, note) values (${day}, ${value}, ${note}) returning id`;
  if (row) await log(admin.id, id ? "edit" : "create", "bank_deposits", row.id as number);
  back(f, "ok=saved");
}

export async function deleteDeposit(f: FormData) {
  const admin = await requireUser("admin");
  const id = Number(text(f, "id"));
  await db()`delete from bank_deposits where id = ${id}`;
  await log(admin.id, "delete", "bank_deposits", id);
  back(f, "ok=saved");
}
