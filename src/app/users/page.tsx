import { Nav } from "@/components/Nav";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { addUser, renameUser, resetPassword, setActive } from "../actions";

const messages: Record<string, string> = {
  invalid: "Check the form: username 3-30 letters or numbers, password at least 8 characters.",
  taken: "That username is already used.",
  self: "You cannot disable your own account.",
  added: "User added.",
  renamed: "Name changed.",
  password: "Password changed.",
};

export default async function Users({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const me = await requireUser("admin");
  const { error, ok } = await searchParams;
  const users = await db()`select id, name, username, role, active from users order by id`;
  const message = messages[error ?? ok ?? ""];

  return (
    <main className="mx-auto max-w-2xl p-8">
      <Nav user={me} />
      <h1 className="mt-3 text-2xl font-semibold">Users</h1>
      {message && <p className={`mt-3 ${error ? "text-red-600" : "text-green-700"}`}>{message}</p>}

      <form action={addUser} className="mt-6 grid gap-3 sm:grid-cols-2">
        <input name="name" placeholder="Full name" required className="rounded border p-2" />
        <input name="username" placeholder="Username" autoComplete="off" required className="rounded border p-2" />
        <input name="password" type="password" placeholder="Password (min 8)" autoComplete="new-password" minLength={8} required className="rounded border p-2" />
        <select name="role" defaultValue="viewer" className="rounded border bg-transparent p-2">
          <option value="viewer">Viewer (family, owner)</option>
          <option value="tenant">Tenant</option>
          <option value="admin">Admin</option>
        </select>
        <button className="rounded bg-blue-700 p-2 text-white sm:col-span-2">Add user</button>
      </form>

      <ul className="mt-8 divide-y">
        {users.map((u) => (
          <li key={u.id as number} className="flex flex-wrap items-center gap-3 py-3">
            <span className="grow">
              {u.name as string} ({u.username as string}), {u.role as string}
              {!u.active && ", disabled"}
            </span>
            <form action={renameUser} className="flex gap-2">
              <input type="hidden" name="id" value={u.id as number} />
              <input name="name" defaultValue={u.name as string} required aria-label="Full name" className="w-36 rounded border p-1" />
              <button className="underline">Rename</button>
            </form>
            <form action={resetPassword} className="flex gap-2">
              <input type="hidden" name="id" value={u.id as number} />
              <input name="password" type="password" placeholder="New password" autoComplete="new-password" minLength={8} required className="w-36 rounded border p-1" />
              <button className="underline">Change</button>
            </form>
            {u.id !== me.id && (
              <form action={setActive}>
                <input type="hidden" name="id" value={u.id as number} />
                <input type="hidden" name="active" value={String(!u.active)} />
                <button className="underline">{u.active ? "Disable" : "Enable"}</button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}
