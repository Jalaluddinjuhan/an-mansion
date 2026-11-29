// Usage: npm run create-admin
import { neon } from "@neondatabase/serverless";
import bcrypt from "bcryptjs";
import { createInterface } from "node:readline/promises";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is missing in .env.local");

const rl = createInterface({ input: process.stdin, output: process.stdout });
const name = (await rl.question("Full name: ")).trim();
const username = (await rl.question("Username: ")).trim().toLowerCase();
const password = await rl.question("Password (min 8, visible while typing): ");
rl.close();

if (!name || !/^[a-z0-9._-]{3,30}$/.test(username) || password.length < 8) {
  console.error("Invalid input. Nothing was saved.");
  process.exit(1);
}
const sql = neon(process.env.DATABASE_URL);
const rows = await sql`
  insert into users (name, username, password_hash, role)
  values (${name}, ${username}, ${await bcrypt.hash(password, 12)}, 'admin')
  on conflict (username) do nothing returning id`;
console.log(rows.length ? "Admin created." : "That username is already used.");
