import { redirect } from "next/navigation";
import { db } from "./db";
import { readSession } from "./session";

export type Role = "admin" | "viewer" | "tenant";
export type User = { id: number; name: string; role: Role };

// Reads the user from the database every time, so disabling an account works at once.
export async function requireUser(...allowed: Role[]): Promise<User> {
  const id = await readSession();
  if (!id) redirect("/login");
  const [user] = await db()`select id, name, role from users where id = ${id} and active`;
  if (!user) redirect("/login");
  if (allowed.length && !allowed.includes(user.role as Role)) {
    redirect(user.role === "tenant" ? "/my" : "/");
  }
  return user as User;
}
