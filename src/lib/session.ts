import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

const NAME = "session";
const DAYS = 7;

function key() {
  const s = process.env.AUTH_SECRET || (process.env.DATABASE_URL ? "" : "an-mansion-local-dev-secret-set-AUTH_SECRET-in-env");
  if (!s || s.length < 32) throw new Error("AUTH_SECRET must be at least 32 characters");
  return new TextEncoder().encode(s);
}

export async function createSession(userId: number) {
  const token = await new SignJWT({ uid: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${DAYS}d`)
    .sign(key());
  (await cookies()).set(NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: DAYS * 86400,
  });
}

export async function readSession(): Promise<number | null> {
  const token = (await cookies()).get(NAME)?.value;
  if (!token) return null;
  const secret = key();
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ["HS256"] });
    return Number(payload.uid);
  } catch {
    return null;
  }
}

export async function deleteSession() {
  (await cookies()).delete(NAME);
}
