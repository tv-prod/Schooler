import "server-only";
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

/** Constant-time string comparison (hashes first so lengths never leak). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a, "utf8").digest();
  const hb = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(ha, hb) && a.length === b.length;
}

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

export function hmacSha256Hex(key: string, body: string): string {
  return createHmac("sha256", key).update(body, "utf8").digest("hex");
}

/** Verifies `X-Signature` = hex(HMAC-SHA256(secret, rawBody)); accepts an optional "sha256=" prefix. */
export function verifyHmacSignature(secret: string, rawBody: string, header: string | null): boolean {
  if (!secret || !header) return false;
  const given = header.trim().replace(/^sha256=/i, "").toLowerCase();
  return safeEqual(given, hmacSha256Hex(secret, rawBody));
}

export function randomToken(bytes = 24): string {
  return randomBytes(bytes).toString("base64url");
}

/** Strong but typeable temporary password: 4 groups, no ambiguous characters. e.g. "Kp7m-x4Qe-9vRt-h3Wa" */
export function generateTempPassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const group = () => Array.from({ length: 4 }, () => alphabet[randomInt(alphabet.length)]).join("");
  return [group(), group(), group(), group()].join("-");
}

/** Matches better-auth's magic-link `defaultKeyHasher` (SHA-256 → base64url, no padding). */
export function magicLinkTokenHash(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("base64url");
}
