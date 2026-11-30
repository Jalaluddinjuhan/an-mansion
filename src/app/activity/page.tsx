import { Nav } from "@/components/Nav";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

export default async function Activity() {
  const user = await requireUser("admin");
  const rows = await db()`
    select l.id, coalesce(u.name, 'System') as name, l.action, l.table_name, l.record_id,
      to_char(l.created_at at time zone 'Asia/Dhaka', 'DD Mon YYYY HH12:MI AM') as at
    from activity_logs l left join users u on u.id = l.user_id
    order by l.id desc limit 200`;
  return (
    <main className="mx-auto max-w-3xl p-4">
      <Nav user={user} />
      <h1 className="mb-4 text-2xl font-semibold">Activity and backup</h1>
      <a href="/export/backup" className="underline">Download full backup</a>
      <table className="mt-4 w-full text-left text-sm">
        <thead><tr><th>Time</th><th>Who</th><th>What</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id as number} className="border-t">
              <td>{r.at as string}</td><td>{r.name as string}</td>
              <td>{r.action as string} {r.table_name as string}{r.record_id ? ` #${r.record_id}` : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
