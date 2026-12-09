import "server-only";
import { sha256Hex } from "./crypto";
import { env, isPlaceholder } from "./env";

/**
 * Bunny Stream integration. SERVER ONLY — importing this from a client component fails the build.
 * Docs: embed token auth  token = SHA256_HEX(token_key + video_id + expires)
 *       TUS upload        signature = SHA256_HEX(library_id + api_key + expiration + video_id)
 */

export const EMBED_TTL_SECONDS = 3 * 60 * 60; // 3h (spec: 2–4h)

export function signEmbedToken(tokenKey: string, videoId: string, expires: number) {
  return sha256Hex(tokenKey + videoId + String(expires));
}

export function buildSignedEmbedUrl(opts: { libraryId: string; tokenKey: string; videoId: string; expires: number; params?: Record<string, string> }) {
  const token = signEmbedToken(opts.tokenKey, opts.videoId, opts.expires);
  const u = new URL(`https://player.mediadelivery.net/embed/${encodeURIComponent(opts.libraryId)}/${encodeURIComponent(opts.videoId)}`);
  u.searchParams.set("token", token);
  u.searchParams.set("expires", String(opts.expires));
  for (const [k, v] of Object.entries(opts.params ?? {})) u.searchParams.set(k, v);
  return u.toString();
}

/** Call ONLY after access checks passed. */
export function signedEmbedUrl(videoId: string, ttlSeconds = EMBED_TTL_SECONDS, now = Date.now()) {
  const { libraryId, tokenKey } = env.bunny();
  const expires = Math.floor(now / 1000) + ttlSeconds;
  return {
    url: buildSignedEmbedUrl({ libraryId, tokenKey, videoId, expires, params: { autoplay: "false", preload: "false", responsive: "true" } }),
    expires,
  };
}

export function tusSignature(libraryId: string, apiKey: string, expiration: number, videoId: string) {
  return sha256Hex(libraryId + apiKey + String(expiration) + videoId);
}

/* ─────────────── management API (admin only) ─────────────── */

export function bunnyConfigured() {
  const b = env.bunny();
  return !!b.libraryId && !isPlaceholder(b.apiKey);
}

export type BunnyVideo = { guid: string; title: string; length: number; status: number; collectionId?: string | null; thumbnailFileName?: string | null; dateUploaded?: string };
export type BunnyCollection = { guid: string; name: string; videoCount: number };

async function bunnyFetch<T>(pathname: string, init?: RequestInit): Promise<T> {
  const { libraryId, apiKey } = env.bunny();
  const res = await fetch(`https://video.bunnycdn.com/library/${libraryId}${pathname}`, {
    ...init,
    headers: { AccessKey: apiKey, accept: "application/json", "content-type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Bunny API ${res.status}`);
  return (await res.json()) as T;
}

export async function listVideos(opts: { search?: string; page?: number; collection?: string; perPage?: number } = {}) {
  const qs = new URLSearchParams({ page: String(opts.page ?? 1), itemsPerPage: String(opts.perPage ?? 50), orderBy: "date" });
  if (opts.search) qs.set("search", opts.search);
  if (opts.collection) qs.set("collection", opts.collection);
  const r = await bunnyFetch<{ items: BunnyVideo[]; totalItems: number }>(`/videos?${qs}`);
  return r;
}

export async function listCollections() {
  const r = await bunnyFetch<{ items: BunnyCollection[] }>(`/collections?page=1&itemsPerPage=100&orderBy=date`);
  return r.items;
}

export async function getVideo(videoId: string) {
  return bunnyFetch<BunnyVideo>(`/videos/${encodeURIComponent(videoId)}`);
}

export async function createVideo(title: string) {
  return bunnyFetch<BunnyVideo>(`/videos`, { method: "POST", body: JSON.stringify({ title }) });
}

/** Bunny video.status → our block status. */
export function mapVideoStatus(status: number): "processing" | "ready" | "failed" {
  if (status === 4) return "ready";
  if (status === 5 || status === 6) return "failed";
  return "processing";
}

export function thumbnailUrl(v: Pick<BunnyVideo, "guid" | "thumbnailFileName">) {
  const host = env.bunny().cdnHost;
  if (!host) return null;
  return `https://${host}/${v.guid}/${v.thumbnailFileName || "thumbnail.jpg"}`;
}

export const BUNNY_GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
