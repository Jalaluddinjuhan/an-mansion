import { get } from "@vercel/blob";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

// Tenant documents (NID etc.) can be opened by the admin only.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireUser("admin");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return new Response("Not found", { status: 404 });
  const [row] = await db()`select file_url from tenant_documents where id = ${id}`;
  const file = row ? await get(row.file_url as string, { access: "private" }) : null;
  if (file?.statusCode !== 200) return new Response("Not found", { status: 404 });
  return new Response(file.stream, {
    headers: {
      "Content-Type": file.blob.contentType,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
