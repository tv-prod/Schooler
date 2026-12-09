import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { lessonProgress, lessons, modules } from "@/db/schema";

/** { courseId: { done, total, percent } } for one user. */
export async function courseProgressForUser(userId: string, courseIds: string[]) {
  const out: Record<string, { done: number; total: number; percent: number; lastViewedAt: Date | null }> = {};
  if (!courseIds.length) return out;
  const rows = await db
    .select({
      courseId: modules.courseId,
      total: sql<number>`count(${lessons.id})::int`,
      done: sql<number>`count(${lessonProgress.id}) filter (where ${lessonProgress.completed})::int`,
      lastViewedAt: sql<Date | null>`max(${lessonProgress.lastViewedAt})`,
    })
    .from(modules)
    .innerJoin(lessons, eq(lessons.moduleId, modules.id))
    .leftJoin(lessonProgress, and(eq(lessonProgress.lessonId, lessons.id), eq(lessonProgress.userId, userId)))
    .where(inArray(modules.courseId, courseIds))
    .groupBy(modules.courseId);
  for (const id of courseIds) out[id] = { done: 0, total: 0, percent: 0, lastViewedAt: null };
  for (const r of rows) {
    out[r.courseId] = {
      done: r.done,
      total: r.total,
      percent: r.total ? Math.round((r.done / r.total) * 100) : 0,
      lastViewedAt: r.lastViewedAt ? new Date(r.lastViewedAt) : null,
    };
  }
  return out;
}

/** Average completion % across all active enrollments. */
export async function averageCompletion(): Promise<number> {
  const res = await db.execute<{ avg: number | null }>(sql`
    with totals as (
      select m.course_id, count(l.id)::float as total
      from modules m join lessons l on l.module_id = m.id
      group by m.course_id
    ), per_enrollment as (
      select e.id, e.course_id,
        (select count(*) from lesson_progress lp
           join lessons l2 on l2.id = lp.lesson_id
           join modules m2 on m2.id = l2.module_id
         where lp.user_id = e.user_id and m2.course_id = e.course_id and lp.completed)::float as done
      from enrollments e where e.status = 'active'
    )
    select avg(p.done / nullif(t.total, 0)) as avg
    from per_enrollment p join totals t on t.course_id = p.course_id
  `);
  const v = res.rows[0]?.avg;
  return v ? Math.round(Number(v) * 100) : 0;
}

/** Learning status (Schooler 2026 panel). */
export type LearningStatus = "not_started" | "active" | "slowed" | "stuck" | "completed";
export function learningStatus(done: number, total: number, lastViewedAt: Date | null, now = new Date()): LearningStatus {
  if (total > 0 && done >= total) return "completed";
  if (!lastViewedAt) return "not_started";
  const days = (now.getTime() - lastViewedAt.getTime()) / 86400000;
  if (days <= 7) return "active";
  if (days <= 21) return "slowed";
  return "stuck";
}
