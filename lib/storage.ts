import "server-only";
import { createReadStream } from "node:fs";
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { del, get } from "@vercel/blob";
import { env } from "./env";

/**
 * Private file storage for attachments / PDFs / audio / covers.
 *  - Vercel Blob (private store) when BLOB_READ_WRITE_TOKEN is set — files are never public;
 *    they are streamed only through authorized routes (/api/files/...).
 *  - Local disk (.local-blob/) for development without a token.
 * Stored reference: the blob URL, or "local:<key>".
 */
export type StorageMode = "blob" | "local";

export function storageMode(): StorageMode {
  if (env.blobToken()) return "blob";
  if (env.isProd() && process.env.VERCEL_ENV === "production") throw new Error("BLOB_READ_WRITE_TOKEN is required in production");
  return "local";
}

const LOCAL_DIR = path.join(process.cwd(), ".local-blob");

export function isValidStoredRef(ref: string): boolean {
  if (ref.startsWith("local:")) return /^local:[a-zA-Z0-9._-]{1,200}$/.test(ref);
  try {
    const u = new URL(ref);
    return u.protocol === "https:" && u.hostname.endsWith(".blob.vercel-storage.com");
  } catch {
    return false;
  }
}

export async function saveLocalFile(name: string, data: ArrayBuffer) {
  await mkdir(LOCAL_DIR, { recursive: true });
  const safe = name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80) || "file";
  const key = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${safe}`;
  await writeFile(path.join(LOCAL_DIR, key), Buffer.from(data));
  return `local:${key}`;
}

export async function readStoredFile(ref: string): Promise<{ stream: ReadableStream<Uint8Array>; size?: number; contentType?: string } | null> {
  if (!isValidStoredRef(ref)) return null;
  if (ref.startsWith("local:")) {
    const file = path.join(LOCAL_DIR, ref.slice(6));
    try {
      const s = await stat(file);
      return { stream: Readable.toWeb(createReadStream(file)) as ReadableStream<Uint8Array>, size: s.size };
    } catch {
      return null;
    }
  }
  const res = await get(ref, { access: "private" });
  if (!res || res.statusCode !== 200) return null;
  return { stream: res.stream, size: res.blob.size, contentType: res.blob.contentType };
}

export async function deleteStoredFile(ref: string | null | undefined) {
  if (!ref || !isValidStoredRef(ref)) return;
  try {
    if (ref.startsWith("local:")) await rm(path.join(LOCAL_DIR, ref.slice(6)), { force: true });
    else await del(ref);
  } catch (e) {
    console.error("[storage] delete failed", e);
  }
}
