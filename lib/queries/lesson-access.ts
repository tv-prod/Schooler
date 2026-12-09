import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { courses, enrollments, lessons, modules } from "@/db/schema";
import { decideCourseAccess, type AccessDecision } from "@/lib/access-rules";
import type { CurrentUser } from "@/lib/session";

/** Load a lesson + its course + the user's enrollment and decide access (server-side, every time). */
export async function lessonAccess(user: CurrentUser | null, lessonId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(lessonId)) return { decision: { allowed: false, reason: "not_found" } as AccessDecision, lesson: null, course: null };
  const [row] = await db
    .select({ lesson: lessons, course: courses })
    .from(lessons)
    .innerJoin(modules, eq(modules.id, lessons.moduleId))
    .innerJoin(courses, eq(courses.id, modules.courseId))
    .where(eq(lessons.id, lessonId))
    .limit(1);
  if (!row) return { decision: decideCourseAccess({ user, course: null, enrollment: null }), lesson: null, course: null };
  const enrollment = user
    ? (await db.query.enrollments.findFirst({ where: and(eq(enrollments.userId, user.id), eq(enrollments.courseId, row.course.id)) })) ?? null
    : null;
  const decision = decideCourseAccess({ user, course: row.course, enrollment, lesson: row.lesson });
  return { decision, lesson: row.lesson, course: row.course, enrollment };
}
