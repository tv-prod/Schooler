import "server-only";
import { db } from "@/db";
import { verifications } from "@/db/schema";
import { magicLinkTokenHash, randomToken } from "./crypto";
import { env } from "./env";

/**
 * Creates a single-use magic-link token compatible with Better Auth's magic-link
 * plugin (storeToken: "hashed"): only the SHA-256 hash is stored; the plugin consumes
 * it atomically on first use. Lets us choose a longer TTL (e.g. 7 days) for the
 * purchase access email than for the regular login form.
 */
export async function createMagicLinkUrl(email: string, ttlSeconds: number, next?: string | null) {
  const token = randomToken(32);
  await db.insert(verifications).values({
    identifier: `magic-link:${magicLinkTokenHash(token)}`,
    value: JSON.stringify({ type: "magic-link", email: email.toLowerCase() }),
    expiresAt: new Date(Date.now() + ttlSeconds * 1000),
  });
  return magicLinkUrlFromToken(token, next);
}

/** Public, clean entry point. /auth/magic logs in then redirects to a URL without the token. */
export function magicLinkUrlFromToken(token: string, next?: string | null) {
  const u = new URL("/auth/magic", env.appUrl());
  u.searchParams.set("token", token);
  if (next && next.startsWith("/") && !next.startsWith("//") && next !== "/") u.searchParams.set("next", next);
  return u.toString();
}
