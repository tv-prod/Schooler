import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { GraduationCap, KeyRound } from "lucide-react";
import Link from "next/link";
import { db } from "@/db";
import { courses, enrollments } from "@/db/schema";
import { ProgressBar } from "@/components/ui/progress";
import { enrollmentIsActive } from "@/lib/access-rules";
import { he } from "@/lib/i18n/he";
import { courseProgressForUser } from "@/lib/queries/progress";
import { requireUser } from "@/lib/session";

export const metadata = { title: he.student.myCourses };

export default async function MyCourses() {
  const user = await requireUser("/my");
  // A student sees ONLY their own enrollments (published courses). Interested-only rows are hidden.
  const rows = await db
    .select({ course: courses, enrollment: enrollments })
    .from(enrollments)
    .innerJoin(courses, eq(courses.id, enrollments.courseId))
    .where(and(eq(enrollments.userId, user.id), eq(courses.status, "published"), ne(enrollments.status, "interested")))
    .orderBy(asc(courses.position), asc(courses.title));

  const progress = await courseProgressForUser(user.id, rows.map((r) => r.course.id));
  const now = new Date();

  return (
    <>
      {user.mustChangePassword ? (
        <div className="form-info row-between" style={{ marginBottom: 20 }} role="note">
          <span className="row"><KeyRound size={16} aria-hidden />{he.auth.tempPasswordBanner}</span>
          <Link href="/account/password?next=/my" className="btn btn-sm">{he.auth.changeNow}</Link>
        </div>
      ) : null}
      <div className="page-head">
        <h1>{he.student.myCourses}</h1>
      </div>
      {rows.length === 0 ? (
        <div className="state-box" style={{ margin: "8vh auto" }}>
          <div className="state-icon"><GraduationCap aria-hidden /></div>
          <p className="muted">{he.student.emptyMy}</p>
        </div>
      ) : (
        <div className="course-grid">
          {rows.map(({ course, enrollment }) => {
            const p = progress[course.id];
            const active = enrollmentIsActive(enrollment, now);
            const expired = enrollment.status === "active" && !!enrollment.expiresAt && enrollment.expiresAt <= now;
            const statusTag = active ? null : expired ? (
              <span className="tag tag-warn">{he.student.expired}</span>
            ) : enrollment.status === "blocked" ? (
              <span className="tag tag-err">{he.student.blocked}</span>
            ) : (
              <span className="tag">{he.student.locked}</span>
            );
            const inner = (
              <>
                <div className="course-cover">
                  {course.coverUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={course.coverUrl} alt="" loading="lazy" />
                  ) : (
                    <div className="cover-fallback"><GraduationCap size={34} aria-hidden /></div>
                  )}
                  {statusTag}
                </div>
                <div className="course-card-body">
                  <div className="course-card-title">{course.title}</div>
                  {course.subtitle ? <p className="muted small">{course.subtitle}</p> : null}
                  <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
                    <ProgressBar percent={p.percent} label={he.student.progress} />
                    <div className="progress-meta">
                      <span>{he.student.lessonsCount(p.done, p.total)}</span>
                      <span>{p.percent}%</span>
                    </div>
                  </div>
                </div>
              </>
            );
            return active ? (
              <Link key={course.id} href={`/learn/${course.slug}`} className="card card-link course-card">{inner}</Link>
            ) : (
              <div key={course.id} className="card course-card" aria-disabled="true" style={{ opacity: 0.75 }}>{inner}</div>
            );
          })}
        </div>
      )}
    </>
  );
}
