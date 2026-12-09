import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { saveLocalFile, storageMode } from "@/lib/storage";
import { ALLOWED_UPLOAD_TYPES, MAX_LOCAL_UPLOAD_BYTES } from "@/lib/upload-policy";

export const dynamic = "force-dynamic";

async function admin() {
  const u = await getCurrentUser();
  return u && u.role === "admin" && u.status === "active" ? u : null;
}

/** Tells the admin UI which upload path to use. */
export async function GET() {
  if (!(await admin())) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  return NextResponse.json({ mode: storageMode() });
}

/** Local-dev upload (no Blob token). In Blob mode the browser uploads directly via /api/admin/blob. */
export async function POST(req: Request) {
  if (!(await admin())) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (storageMode() !== "local") return NextResponse.json({ error: "use blob client upload" }, { status: 400 });
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "file missing" }, { status: 400 });
  if (file.size > MAX_LOCAL_UPLOAD_BYTES) return NextResponse.json({ error: "too large" }, { status: 413 });
  if (file.type && !ALLOWED_UPLOAD_TYPES.includes(file.type)) return NextResponse.json({ error: "type not allowed" }, { status: 415 });
  const ref = await saveLocalFile(file.name, await file.arrayBuffer());
  return NextResponse.json({ ref, name: file.name, size: file.size, mime: file.type || null });
}
