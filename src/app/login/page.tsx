import { login } from "../actions";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="mx-auto max-w-sm p-8">
      <h1 className="text-2xl font-semibold">A.N. Mansion Accounts</h1>
      <form action={login} className="mt-6 flex flex-col gap-3">
        <input name="username" placeholder="Username" autoComplete="username" required className="rounded border p-2" />
        <input name="password" type="password" placeholder="Password" autoComplete="current-password" required className="rounded border p-2" />
        <button className="rounded bg-blue-700 p-2 text-white">Log in</button>
        {error && (
          <p className="text-red-600">
            {error === "locked" ? "Too many attempts. Try again in 15 minutes." : "Wrong username or password."}
          </p>
        )}
      </form>
    </main>
  );
}
