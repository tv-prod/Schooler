import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { lessonBlocks, lessonProgress } from "@/db/schema";
import { touchActivity } from "@/lib/devices";
import { applyProgress } from "@/lib/progress-rules";
import { lessonAccess } from "@/lib/queries/lesson-access";
import { clientIp, currentDeviceId, getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const schema = z.object({
  lessonId: z.string().uuid(),
  event: z.discriminatedUnion("type", [
    z.object({ type: z.literal("view") }),
    z.object({ type: z.literal("video"), percent: z.number().min(0).max(100), position: z.number().min(0).max(24 * 3600) }),
    z.object({ type: z.literal("dwell"), seconds: z.number().min(0).max(24 * 3600) }),
    z.object({ type: z.literal("complete") }),
    z.object({ type: z.literal("uncomplete") }),
  ]),
});

/** Records lesson progress for the signed-in student. Access is re-checked on every call. */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.status !== "active") return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const { lessonId, event } = parsed.data;
  const { decision } = await lessonAccess(user, lessonId);
  if (!decision.allowed) return NextResponse.json({ error: decision.reason }, { status: 403 });

  const [deviceId, ip] = await Promise.all([currentDeviceId(), clientIp()]);
  await touchActivity(user.id, deviceId, ip).catch(() => undefined);

  // Progress is stored for enrolled students only (admins previewing and preview-lesson guests are not tracked).
  if (decision.reason !== "enrolled") return NextResponse.json({ ok: true, tracked: false });

  const hasVideo = !!(await db.query.lessonBlocks.findFirst({ where: and(eq(lessonBlocks.lessonId, lessonId), eq(lessonBlocks.type, "video")), columns: { id: true } }));
  const prev = await db.query.lessonProgress.findFirst({ where: and(eq(lessonProgress.userId, user.id), eq(lessonProgress.lessonId, lessonId)) });
  const next = applyProgress(prev ?? null, event, hasVideo);
  const now = new Date();
  const completedAt = next.completed ? (prev?.completedAt ?? now) : null;
  await db
    .insert(lessonProgress)
    .values({ userId: user.id, lessonId, ...next, completedAt, lastViewedAt: now })
    .onConflictDoUpdate({
      target: [lessonProgress.userId, lessonProgress.lessonId],
      set: { ...next, completedAt, lastViewedAt: now, updatedAt: now },
    });
  return NextResponse.json({ ok: true, tracked: true, completed: next.completed, watchedPercent: next.watchedPercent });
}
