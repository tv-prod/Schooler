import "server-only";
import { and, asc, desc, eq, gt, ilike, isNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { courses, enrollments, users } from "@/db/schema";

export const STUDENT_STATUSES = ["active", "expired", "removed", "blocked", "interested", "none"] as const;
export type StudentFilter = { q?: string; courseId?: string; status?: (typeof STUDENT_STATUSES)[number] };

/** One row per (student, enrollment); students with no enrollment appear once with course = null. */
export async function listStudents(f: StudentFilter, limit = 500) {
  const now = new Date();
  const where: SQL[] = [eq(users.role, "student")];
  const q = f.q?.trim();
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
    where.push(or(ilike(users.email, like), ilike(users.name, like), ilike(users.phone, like))!);
  }
  if (f.courseId) where.push(eq(enrollments.courseId, f.courseId));
  switch (f.status) {
    case "active":
      where.push(eq(enrollments.status, "active"), or(isNull(enrollments.expiresAt), gt(enrollments.expiresAt, now))!, ne(users.status, "blocked"));
      break;
    case "expired":
      where.push(eq(enrollments.status, "active"), lte(enrollments.expiresAt, now));
      break;
    case "removed":
      where.push(eq(enrollments.status, "removed"));
      break;
    case "interested":
      where.push(eq(enrollments.status, "interested"));
      break;
    case "blocked":
      where.push(or(eq(users.status, "blocked"), eq(enrollments.status, "blocked"))!);
      break;
    case "none":
      where.push(isNull(enrollments.id));
      break;
  }
  // Correlated subqueries use explicit identifiers (an unqualified "id" would be ambiguous).
  const total = sql<number>`(select count(*)::int from lessons l join modules m on m.id = l.module_id where m.course_id = "enrollments"."course_id")`;
  const done = sql<number>`(select count(*)::int from lesson_progress lp join lessons l on l.id = lp.lesson_id join modules m on m.id = l.module_id
    where lp.user_id = "users"."id" and m.course_id = "enrollments"."course_id" and lp.completed)`;
  const lastViewed = sql<string | null>`(select max(lp.last_viewed_at) from lesson_progress lp join lessons l on l.id = lp.lesson_id join modules m on m.id = l.module_id
    where lp.user_id = "users"."id" and m.course_id = "enrollments"."course_id")`;
  const lastSeen = sql<string | null>`greatest("users"."last_login_at", (select max(d.last_seen) from devices d where d.user_id = "users"."id"))`;

  const rows = await db
    .select({
      user: { id: users.id, name: users.name, email: users.email, phone: users.phone, status: users.status, lastLoginAt: users.lastLoginAt, mustChangePassword: users.mustChangePassword },
      enrollment: enrollments,
      course: { id: courses.id, title: courses.title, slug: courses.slug },
      total,
      done,
      lastViewed,
      lastSeen,
    })
    .from(users)
    .leftJoin(enrollments, eq(enrollments.userId, users.id))
    .leftJoin(courses, eq(courses.id, enrollments.courseId))
    .where(and(...where))
    .orderBy(desc(sql`coalesce(${enrollments.joinedAt}, ${users.createdAt})`), asc(users.email))
    .limit(limit);
  return rows.map((r) => ({
    ...r,
    lastViewed: r.lastViewed ? new Date(r.lastViewed) : null,
    lastSeen: r.lastSeen ? new Date(r.lastSeen) : null,
    expired: !!r.enrollment && r.enrollment.status === "active" && !!r.enrollment.expiresAt && r.enrollment.expiresAt <= now,
  }));
}
export type StudentRow = Awaited<ReturnType<typeof listStudents>>[number];

/** Per-chapter / per-lesson progress for the side panel. */
export async function enrollmentDetail(enrollmentId: string) {
  const e = await db.query.enrollments.findFirst({ where: eq(enrollments.id, enrollmentId) });
  if (!e) return null;
  const [u, c] = await Promise.all([
    db.query.users.findFirst({ where: eq(users.id, e.userId) }),
    db.query.courses.findFirst({ where: eq(courses.id, e.courseId) }),
  ]);
  if (!u || !c) return null;
  const res = await db.execute<{ module_id: string; module_title: string; lesson_id: string; lesson_title: string; completed: boolean | null; watched_percent: number | null; last_viewed_at: string | null }>(sql`
    select m.id as module_id, m.title as module_title, l.id as lesson_id, l.title as lesson_title,
           lp.completed, lp.watched_percent, lp.last_viewed_at
    from modules m
    join lessons l on l.module_id = m.id
    left join lesson_progress lp on lp.lesson_id = l.id and lp.user_id = ${u.id}
    where m.course_id = ${c.id}
    order by m.position, m.created_at, l.position, l.created_at`);
  const chapters: { id: string; title: string; lessons: { id: string; title: string; percent: number; done: boolean }[] }[] = [];
  let lastViewed: Date | null = null;
  for (const r of res.rows) {
    let ch = chapters.find((x) => x.id === r.module_id);
    if (!ch) chapters.push((ch = { id: r.module_id, title: r.module_title, lessons: [] }));
    const doneL = !!r.completed;
    ch.lessons.push({ id: r.lesson_id, title: r.lesson_title, done: doneL, percent: doneL ? 100 : (r.watched_percent ?? 0) });
    if (r.last_viewed_at) {
      const d = new Date(r.last_viewed_at);
      if (!lastViewed || d > lastViewed) lastViewed = d;
    }
  }
  const flat = chapters.flatMap((x) => x.lessons);
  return { enrollment: e, user: u, course: c, chapters, done: flat.filter((l) => l.done).length, total: flat.length, lastViewed };
}
