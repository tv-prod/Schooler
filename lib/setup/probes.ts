import "server-only";
import { buildSignedEmbedUrl } from "@/lib/bunny";

/**
 * Live checks against the outside services, used by /admin/setup.
 * Every probe is read-only (nothing is created, nothing is sent), has a short timeout,
 * never throws and never returns a secret. `fetchImpl` is injectable for unit tests.
 */

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
const TIMEOUT_MS = 6000;

async function get(fetchImpl: FetchLike, url: string, headers: Record<string, string>) {
  return fetchImpl(url, { method: "GET", headers, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
}

export type BunnyApiProbe =
  | { ok: true; totalVideos: number; sampleVideoId: string | null }
  | { ok: false; reason: "auth" | "not_found" | "http" | "network"; status?: number };

/** Reads one page of the library: proves that the library id and the API key belong together. */
export async function probeBunnyApi(cfg: { libraryId: string; apiKey: string }, fetchImpl: FetchLike = fetch): Promise<BunnyApiProbe> {
  try {
    const res = await get(fetchImpl, `https://video.bunnycdn.com/library/${encodeURIComponent(cfg.libraryId)}/videos?page=1&itemsPerPage=1&orderBy=date`, {
      AccessKey: cfg.apiKey,
      accept: "application/json",
    });
    if (res.status === 401 || res.status === 403) return { ok: false, reason: "auth", status: res.status };
    if (res.status === 404) return { ok: false, reason: "not_found", status: 404 };
    if (!res.ok) return { ok: false, reason: "http", status: res.status };
    const body = (await res.json()) as { totalItems?: number; items?: { guid?: string }[] };
    return { ok: true, totalVideos: Number(body.totalItems ?? 0), sampleVideoId: body.items?.[0]?.guid ?? null };
  } catch {
    return { ok: false, reason: "network" };
  }
}

export type BunnyTokenProbe = "ok" | "token_auth_off" | "bad_key" | "unknown";

/**
 * Opens the embed page twice, the way a browser on our site would (Referer = our domain):
 * - with a deliberately wrong token: must be refused, otherwise token authentication is off in the library;
 * - with a correctly signed token: must load, otherwise the token key (or the allowed domains) is wrong.
 */
export async function probeBunnyToken(
  cfg: { libraryId: string; tokenKey: string; videoId: string; referer: string },
  fetchImpl: FetchLike = fetch,
  now = Date.now(),
): Promise<BunnyTokenProbe> {
  const expires = Math.floor(now / 1000) + 300;
  const headers = { Referer: `${cfg.referer.replace(/\/$/, "")}/`, accept: "text/html" };
  try {
    const bogus = buildSignedEmbedUrl({ libraryId: cfg.libraryId, tokenKey: `wrong-${cfg.tokenKey.length}-key`, videoId: cfg.videoId, expires });
    const good = buildSignedEmbedUrl({ libraryId: cfg.libraryId, tokenKey: cfg.tokenKey, videoId: cfg.videoId, expires });
    const [b, g] = await Promise.all([get(fetchImpl, bogus, headers), get(fetchImpl, good, headers)]);
    await Promise.all([b.body?.cancel().catch(() => undefined), g.body?.cancel().catch(() => undefined)]);
    if (b.status === 200 && g.status === 200) return "token_auth_off";
    if (g.status === 200 && (b.status === 403 || b.status === 401)) return "ok";
    if (g.status === 403 || g.status === 401) return "bad_key";
    return "unknown";
  } catch {
    return "unknown";
  }
}

export type ResendProbe =
  | { state: "verified"; domain: string }
  | { state: "domain_pending"; domain: string; status: string }
  | { state: "domain_missing"; domain: string }
  | { state: "restricted_key" }
  | { state: "bad_key" }
  | { state: "unknown" };

/** Lists the account's domains (read-only) and finds the one EMAIL_FROM sends from. */
export async function probeResend(cfg: { apiKey: string; fromDomain: string }, fetchImpl: FetchLike = fetch): Promise<ResendProbe> {
  try {
    const res = await get(fetchImpl, "https://api.resend.com/domains", { Authorization: `Bearer ${cfg.apiKey}`, accept: "application/json" });
    const body = (await res.json().catch(() => ({}))) as { name?: string; data?: { name?: string; status?: string }[] };
    if (res.status === 401 && body.name === "restricted_api_key") return { state: "restricted_key" };
    if (res.status === 401 || res.status === 403) return { state: "bad_key" };
    if (!res.ok || !Array.isArray(body.data)) return { state: "unknown" };
    const domain = cfg.fromDomain.toLowerCase();
    const match = body.data.find((d) => (d.name ?? "").toLowerCase() === domain);
    if (!match) return { state: "domain_missing", domain };
    if (match.status === "verified") return { state: "verified", domain };
    return { state: "domain_pending", domain, status: match.status ?? "unknown" };
  } catch {
    return { state: "unknown" };
  }
}

/** "TV Production <courses@tvprod.co.il>" → "tvprod.co.il" */
export function emailDomain(from: string): string | null {
  const m = from.match(/@([a-z0-9.-]+\.[a-z]{2,})>?\s*$/i);
  return m ? m[1].toLowerCase() : null;
}
