import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { courses } from "@/db/schema";
import { audit } from "@/lib/audit";
import { getCurrentUser } from "@/lib/session";
import { deleteStoredFile, isValidStoredRef } from "@/lib/storage";

/** Attach an uploaded (private) image as the course cover. Admin only. */
export async function POST(req: Request, ctx: { params: Promise<{ courseId: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin" || user.status !== "active") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { courseId } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(courseId)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const body = z.object({ ref: z.string().max(1000) }).safeParse(await req.json().catch(() => null));
  if (!body.success || !isValidStoredRef(body.data.ref)) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const course = await db.query.courses.findFirst({ where: eq(courses.id, courseId), columns: { id: true, coverRef: true } });
  if (!course) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const url = `/api/files/cover/${courseId}?v=${Date.now()}`;
  await db.update(courses).set({ coverRef: body.data.ref, coverUrl: url, updatedAt: new Date() }).where(eq(courses.id, courseId));
  if (course.coverRef && course.coverRef !== body.data.ref) await deleteStoredFile(course.coverRef);
  await audit({ actorUserId: user.id, action: "course.cover", targetType: "course", targetId: courseId });
  return NextResponse.json({ ok: true, url });
}
