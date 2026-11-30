"use server";

import { del, put } from "@vercel/blob";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

const types: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };
const kinds = ["NID front", "NID back", "Agreement", "Photo", "Other"];

function done(result: string): never {
  revalidatePath("/units");
  redirect(`/units?${result}`);
}

export async function addDocument(f: FormData) {
  const admin = await requireUser("admin");
  const tenancy = Number(f.get("tenancy_id"));
  const kind = String(f.get("kind"));
  const file = f.get("file");
  if (!tenancy || !kinds.includes(kind) || !(file instanceof File) || !file.size ||
      !types[file.type] || file.size > 4 * 1024 * 1024) done("error=document");
  let url = "";
  try {
    const blob = await put(`tenants/document.${types[file.type]}`, file, {
      access: "private", addRandomSuffix: true, contentType: file.type,
    });
    url = blob.url;
  } catch (e) {
    console.error(e);
    done("error=upload");
  }
  const [row] = await db()`insert into tenant_documents (tenancy_id, kind, file_url)
    values (${tenancy}, ${kind}, ${url}) returning id`;
  await db()`insert into activity_logs (user_id, action, table_name, record_id)
    values (${admin.id}, 'create', 'tenant_documents', ${row.id})`;
  done("ok=saved");
}

export async function deleteDocument(f: FormData) {
  const admin = await requireUser("admin");
  const id = Number(f.get("id"));
  const [row] = await db()`delete from tenant_documents where id = ${id} returning file_url`;
  if (row) {
    try { await del(row.file_url as string); } catch (e) { console.error(e); }
    await db()`insert into activity_logs (user_id, action, table_name, record_id)
      values (${admin.id}, 'delete', 'tenant_documents', ${id})`;
  }
  done("ok=saved");
}
