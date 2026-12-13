import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { attachments, courses, lessonBlocks } from "@/db/schema";
import { lessonAccess } from "@/lib/queries/lesson-access";
import { getCurrentUser } from "@/lib/session";
import { readStoredFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f-]{36}$/i;
// Only these types may render inline; anything else is forced to download.
const INLINE = new Set(["application/pdf", "image/png", "image/jpeg", "image/webp", "image/gif", "audio/mpeg", "audio/mp4", "audio/x-m4a", "audio/wav", "audio/ogg", "audio/aac"]);

function guessType(name: string | null | undefined) {
  const ext = (name ?? "").toLowerCase().split(".").pop() ?? "";
  return (
    { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", ogg: "audio/ogg", aac: "audio/aac", zip: "application/zip" } as Record<string, string>
  )[ext];
}

function deny(status: number) {
  return new NextResponse(null, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Private files are never public: every request is authorized here (same rules as the lesson),
 * then streamed from Vercel Blob (private) / local dev storage.
 *   /api/files/block/:blockId · /api/files/attachment/:attachmentId · /api/files/cover/:courseId
 */
export async function GET(_req: Request, ctx: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await ctx.params;
  if (!UUID.test(id)) return deny(404);
  const user = await getCurrentUser();
  if (!user || user.status !== "active") return deny(401);

  let ref: string | null = null;
  let name: string | null = null;
  let mime: string | null = null;
  let download = false;

  if (kind === "cover") {
    const c = await db.query.courses.findFirst({ where: eq(courses.id, id), columns: { coverRef: true, status: true } });
    if (!c?.coverRef || (c.status !== "published" && user.role !== "admin")) return deny(404);
    ref = c.coverRef;
    name = `cover.${c.coverRef.split(".").pop()}`; // type comes from the stored file's extension
  } else if (kind === "block") {
    const b = await db.query.lessonBlocks.findFirst({ where: eq(lessonBlocks.id, id) });
    if (!b || !b.fileUrl || b.type === "embed" || b.type === "video" || b.type === "text") return deny(404);
    const { decision } = await lessonAccess(user, b.lessonId);
    if (!decision.allowed) return deny(decision.reason === "not_found" ? 404 : 403);
    ref = b.fileUrl;
    name = b.fileName;
  } else if (kind === "attachment") {
    const a = await db.query.attachments.findFirst({ where: eq(attachments.id, id) });
    if (!a) return deny(404);
    const { decision } = await lessonAccess(user, a.lessonId);
    if (!decision.allowed) return deny(decision.reason === "not_found" ? 404 : 403);
    ref = a.blobUrl;
    name = a.name;
    mime = a.mime;
    download = true;
  } else {
    return deny(404);
  }

  const file = await readStoredFile(ref);
  if (!file) return deny(404);
  const type = mime || file.contentType || guessType(name) || "application/octet-stream";
  const inline = !download && INLINE.has(type);
  const fname = (name || "file").replace(/[\r\n"]/g, "");
  const headers: Record<string, string> = {
    "Content-Type": inline ? type : download ? type : "application/octet-stream",
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${encodeURIComponent(fname)}"; filename*=UTF-8''${encodeURIComponent(fname)}`,
    "Cache-Control": kind === "cover" ? "private, max-age=3600" : "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
    "Referrer-Policy": "no-referrer",
  };
  if (file.size) headers["Content-Length"] = String(file.size);
  return new NextResponse(file.stream, { headers });
}
