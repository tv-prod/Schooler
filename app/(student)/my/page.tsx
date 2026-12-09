import { and, asc, eq, ne } from "drizzle-orm";
import Link from "next/link";
import { db } from "@/db";
import { courses, enrollments } from "@/db/schema";
import { Icon } from "@/components/ui/icon";
import { ProgressBar } from "@/components/ui/progress";
import { StateBox } from "@/components/ui/state";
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
        <div className="banner warn" role="note">
          <span className="hstack"><Icon name="key" size={16} />{he.auth.tempPasswordBanner}</span>
          <Link href="/account/password?next=/my" className="btn sm">{he.auth.changeNow}</Link>
        </div>
      ) : null}
      <div className="head">
        <div>
          <h1 className="h1">{he.student.myCourses}</h1>
          {rows.length ? <div className="sub">{rows.length === 1 ? "קורס אחד" : `${rows.length} קורסים`}</div> : null}
        </div>
      </div>
      {rows.length === 0 ? (
        <StateBox icon="graduation" text={he.student.emptyMy} />
      ) : (
        <div className="cgrid">
          {rows.map(({ course, enrollment }) => {
            const p = progress[course.id];
            const active = enrollmentIsActive(enrollment, now);
            const expired = enrollment.status === "active" && !!enrollment.expiresAt && enrollment.expiresAt <= now;
            const statusTag = active ? null : expired ? (
              <span className="tag warn">{he.student.expired}</span>
            ) : enrollment.status === "blocked" ? (
              <span className="tag err">{he.student.blocked}</span>
            ) : (
              <span className="tag">{he.student.locked}</span>
            );
            const inner = (
              <>
                <div className="ccover">
                  {course.coverUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={course.coverUrl} alt="" loading="lazy" />
                  ) : (
                    <div className="ccover-fb"><Icon name="graduation" size={34} /></div>
                  )}
                  {statusTag}
                </div>
                <div className="cbody">
                  <div className="ctitle">{course.title}</div>
                  {course.subtitle ? <p className="mut small" style={{ margin: 0 }}>{course.subtitle}</p> : null}
                  <div className="cfoot">
                    <ProgressBar percent={p.percent} label={he.student.progress} />
                    <div className="cmeta">
                      <span>{he.student.lessonsCount(p.done, p.total)}</span>
                      <span className="num">{p.percent}%</span>
                    </div>
                  </div>
                </div>
              </>
            );
            return active ? (
              <Link key={course.id} href={`/learn/${course.slug}`} className="card ccard">{inner}</Link>
            ) : (
              <div key={course.id} className="card ccard" aria-disabled="true" style={{ opacity: 0.75 }}>{inner}</div>
            );
          })}
        </div>
      )}
    </>
  );
}
