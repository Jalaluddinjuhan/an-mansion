import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { today } from "@/lib/format";

// Full data backup for the admin. Passwords are left out. Photos stay in Vercel Blob.
export async function GET() {
  await requireUser("admin");
  const sql = db();
  const data = {
    users: await sql`select id, name, username, role, active from users`,
    units: await sql`select * from units`,
    tenancies: await sql`select * from tenancies`,
    rent_rates: await sql`select * from rent_rates`,
    charges: await sql`select * from charges`,
    payments: await sql`select * from payments`,
    advances: await sql`select * from advances`,
    expense_categories: await sql`select * from expense_categories`,
    expenses: await sql`select * from expenses`,
    bank_deposits: await sql`select * from bank_deposits`,
    tenant_documents: await sql`select * from tenant_documents`,
    activity_logs: await sql`select * from activity_logs`,
  };
  return new Response(JSON.stringify(data, null, 1), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="an-mansion-backup-${today()}.json"`,
      "Cache-Control": "private, no-store",
    },
  });
}
