import { sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/auth-schema";

// Every account has a username: chosen at sign-up, or, for an account made with Google, the name
// Google gives ("Jupiter Neptun"). It is what the shop greets you with and what you can sign in
// with instead of the email. Shown as written; compared in lowercase, so it is unique either way.

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;

// Letters (of any language), digits, spaces, dots, underscores and hyphens; no space at either
// end and never two in a row. The same rule is checked by Better Auth (lib/auth.ts) and the forms.
export function isValidUsername(name: string): boolean {
  return name.length >= USERNAME_MIN && name.length <= USERNAME_MAX && /^[\p{L}\p{N}._-]+(?: [\p{L}\p{N}._-]+)*$/u.test(name);
}

// "  Jupiter   Neptun! " → "Jupiter Neptun": what a name becomes as a username.
function tidy(name: string): string {
  return name
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}._ -]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, USERNAME_MAX - 3) // room for " 2", " 3"… if the name is taken
    .trim();
}

// A free username made from a name: the name itself, or "Name 2", "Name 3"… when it is taken.
export async function usernameFrom(name: string, emailFallback: string, ownerId?: string): Promise<string> {
  let base = tidy(name);
  if (base.length < USERNAME_MIN) base = tidy(emailFallback.split("@")[0]);
  if (base.length < USERNAME_MIN) base = `reader ${base}`.trim();
  for (let n = 1; n < 1000; n++) {
    const candidate = n === 1 ? base : `${base} ${n}`;
    const [taken] = await db.select({ id: users.id }).from(users).where(sql`${users.username} = ${candidate.toLowerCase()}`).limit(1);
    if (!taken || taken.id === ownerId) return candidate;
  }
  return `${base} ${Date.now() % 100000}`;
}

// For accounts made before every account had one: give it its username now, once.
export async function ensureUsername(user: { id: string; name: string; email: string; username?: string | null }): Promise<{ username: string; displayUsername: string } | null> {
  if (user.username) return null;
  const name = await usernameFrom(user.name, user.email, user.id);
  try {
    await db
      .update(users)
      .set({ username: name.toLowerCase(), displayUsername: name })
      .where(sql`${users.id} = ${user.id} and ${users.username} is null`);
  } catch {
    // two pages opened at the same moment both tried; the other one's name stands
  }
  // Whatever is stored now (this call's name, or one given a moment earlier by another request).
  const [stored] = await db.select({ username: users.username, displayUsername: users.displayUsername }).from(users).where(sql`${users.id} = ${user.id}`);
  return stored?.username ? { username: stored.username, displayUsername: stored.displayUsername ?? stored.username } : null;
}
