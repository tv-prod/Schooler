import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { courses, enrollments, lessonProgress, lessons, modules } from "@/db/schema";
import { decideCourseAccess, type AccessDecision } from "@/lib/access-rules";
import type { CurrentUser } from "@/lib/session";

export type OutlineLesson = {
  id: string;
  title: string;
  lessonType: string;
  isPreview: boolean;
  done: boolean;
  locked: boolean;
  lastViewedAt: Date | null;
};
export type OutlineChapter = { id: string; title: string; lessons: OutlineLesson[] };

/** Course + chapters/lessons + this user's progress and per-lesson access (all decided on the server). */
export async function courseOutline(slug: string, user: CurrentUser) {
  const course = await db.query.courses.findFirst({ where: eq(courses.slug, slug) });
  if (!course) return null;
  const enrollment = (await db.query.enrollments.findFirst({ where: and(eq(enrollments.userId, user.id), eq(enrollments.courseId, course.id)) })) ?? null;
  const courseDecision: AccessDecision = decideCourseAccess({ user, course, enrollment });

  const mods = await db.select().from(modules).where(eq(modules.courseId, course.id)).orderBy(asc(modules.position), asc(modules.createdAt));
  const ls = mods.length
    ? await db.select().from(lessons).where(inArray(lessons.moduleId, mods.map((m) => m.id))).orderBy(asc(lessons.position), asc(lessons.createdAt))
    : [];
  const prog = ls.length
    ? await db
        .select()
        .from(lessonProgress)
        .where(and(eq(lessonProgress.userId, user.id), inArray(lessonProgress.lessonId, ls.map((l) => l.id))))
    : [];
  const byLesson = new Map(prog.map((p) => [p.lessonId, p]));

  const chapters: OutlineChapter[] = mods.map((m) => ({
    id: m.id,
    title: m.title,
    lessons: ls
      .filter((l) => l.moduleId === m.id)
      .map((l) => {
        const d = decideCourseAccess({ user, course, enrollment, lesson: l });
        const p = byLesson.get(l.id);
        return { id: l.id, title: l.title, lessonType: l.lessonType, isPreview: l.isPreview, done: !!p?.completed, locked: !d.allowed, lastViewedAt: p?.lastViewedAt ?? null };
      }),
  }));
  const flat = chapters.flatMap((c) => c.lessons);
  const done = flat.filter((l) => l.done).length;
  return {
    course,
    enrollment,
    courseDecision,
    chapters,
    flat,
    percent: flat.length ? Math.round((done / flat.length) * 100) : 0,
    done,
    total: flat.length,
  };
}
