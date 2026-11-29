import { get } from "@vercel/blob";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

// Bill photos are private: only logged in admin and viewers can open them.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireUser("admin", "viewer");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return new Response("Not found", { status: 404 });
  const [row] = await db()`select receipt_url from expenses where id = ${id}`;
  const file = row?.receipt_url ? await get(row.receipt_url as string, { access: "private" }) : null;
  if (file?.statusCode !== 200) return new Response("Not found", { status: 404 });
  return new Response(file.stream, {
    headers: {
      "Content-Type": file.blob.contentType,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
