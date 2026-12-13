import { asc, sql } from "drizzle-orm";
import Link from "next/link";
import { db } from "@/db";
import { courses, enrollments, lessons, modules, productMappings } from "@/db/schema";
import { DeleteCourseButton } from "@/components/admin/delete-course-button";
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
      enrollments: sql<number>`(select count(*)::int from ${enrollments} e where e.course_id = "courses"."id")`,
      mappings: sql<number>`(select count(*)::int from ${productMappings} p where p.course_id = "courses"."id")`,
    })
    .from(courses)
    .orderBy(asc(courses.position), asc(courses.title));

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
          {rows.map(({ course, chapters, lessons: lessonCount, students, enrollments: enrollCount, mappings }) => (
            <article key={course.id} className="card ccard" data-testid="course-card">
              <Link href={`/admin/courses/${course.id}`} className="ccard-link">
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
              <div className="cactions">
                <Link href={`/admin/courses/${course.id}`} className="btn sm ghost">
                  <Icon name="pencil" size={15} />
                  {he.admin.courses.edit}
                  <span className="sr">: {course.title}</span>
                </Link>
                <DeleteCourseButton
                  compact
                  course={{ id: course.id, title: course.title, chapters, lessons: lessonCount, enrollments: enrollCount, mappings }}
                />
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
