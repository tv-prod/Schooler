"use client";

import { upload } from "@vercel/blob/client";

export type UploadedFile = { ref: string; name: string; size: number; mime: string | null };

/** Uploads a file to private storage (Vercel Blob direct upload, or local dev route). */
export async function uploadFile(file: File, folder: string, onProgress?: (pct: number) => void): Promise<UploadedFile> {
  const modeRes = await fetch("/api/admin/upload", { cache: "no-store" });
  if (!modeRes.ok) throw new Error("forbidden");
  const { mode } = (await modeRes.json()) as { mode: "blob" | "local" };
  if (mode === "blob") {
    const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const blob = await upload(`${folder}/${safe}`, file, {
      access: "private",
      handleUploadUrl: "/api/admin/blob",
      multipart: file.size > 20 * 1024 * 1024,
      onUploadProgress: (e) => onProgress?.(Math.round(e.percentage)),
    });
    return { ref: blob.url, name: file.name, size: file.size, mime: file.type || null };
  }
  const fd = new FormData();
  fd.set("file", file);
  onProgress?.(10);
  const res = await fetch("/api/admin/upload", { method: "POST", body: fd });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "upload failed");
  onProgress?.(100);
  return (await res.json()) as UploadedFile;
}
