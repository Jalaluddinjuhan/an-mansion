import Link from "next/link";
import { logout } from "@/app/actions";
import type { User } from "@/lib/auth";

export function Nav({ user }: { user: User }) {
  return (
    <nav className="mb-6 flex flex-wrap items-center gap-4 border-b pb-3 print:hidden">
      {user.role !== "tenant" && (
        <>
          <Link href="/">Dashboard</Link>
          <Link href="/ledger">Sheet Ledger</Link>
          <Link href="/rent">Rent</Link>
          <Link href="/expenses">Expenses</Link>
          <Link href="/deposits">Bank</Link>
          <Link href="/units">Units</Link>
          <Link href="/reports">Reports</Link>
        </>
      )}
      {user.role === "admin" && (
        <>
          <Link href="/users">Users</Link>
          <Link href="/activity">Activity</Link>
        </>
      )}
      {user.role === "tenant" && <Link href="/my">My account</Link>}
      <span className="ml-auto text-sm">{user.name} ({user.role})</span>
      <form action={logout}><button className="text-sm underline">Log out</button></form>
    </nav>
  );
}
