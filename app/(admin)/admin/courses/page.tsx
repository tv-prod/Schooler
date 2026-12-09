import { asc, eq, sql } from "drizzle-orm";
import Link from "next/link";
import { db } from "@/db";
import { courses, enrollments, lessons, modules } from "@/db/schema";
import { CourseStatusTag } from "@/components/admin/status-tags";
import { Icon } from "@/components/ui/icon";
import { StateBox } from "@/components/ui/state";
import { he } from "@/lib/i18n/he";
import { requireAdmin } from "@/lib/session";

export const metadata = { title: he.admin.courses.title };

export default async function CoursesPage() {
  await requireAdmin();
  const rows = await db
    .select({
      course: courses,
      // explicit "courses"."id": inside a correlated subquery an unqualified "id" would be ambiguous
      chapters: sql<number>`(select count(*)::int from ${modules} m where m.course_id = "courses"."id")`,
      lessons: sql<number>`(select count(*)::int from ${lessons} l join ${modules} m on m.id = l.module_id where m.course_id = "courses"."id")`,
      students: sql<number>`(select count(*)::int from ${enrollments} e where e.course_id = "courses"."id" and e.status = 'active')`,
    })
    .from(courses)
    .orderBy(asc(courses.position), asc(courses.title));
  void eq;

  return (
    <>
      <div className="head">
        <div>
          <h1 className="h1">{he.admin.courses.title}</h1>
          <div className="sub">{rows.length === 1 ? "קורס אחד" : `${rows.length} קורסים`}</div>
        </div>
        <Link href="/admin/courses/new" className="btn primary"><Icon name="plus" size={16} />{he.admin.courses.new}</Link>
      </div>
      {rows.length === 0 ? (
        <StateBox icon="book" text={he.admin.courses.empty} />
      ) : (
        <div className="cgrid">
          {rows.map(({ course, chapters, lessons: lessonCount, students }) => (
            <Link key={course.id} href={`/admin/courses/${course.id}`} className="card ccard">
              <div className="ccover">
                {course.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={course.coverUrl} alt="" loading="lazy" />
                ) : (
                  <div className="ccover-fb"><Icon name="book" size={34} /></div>
                )}
                <CourseStatusTag status={course.status} />
              </div>
              <div className="cbody">
                <div className="ctitle">{course.title}</div>
                <div className="mut small">
                  {he.admin.courses.chapters(chapters)} · {he.admin.courses.lessons(lessonCount)} · {students} {he.admin.students.title}
                </div>
                <div className="cmeta"><span className="ltr">/{course.slug}</span></div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
