import { asc, eq, inArray, sql } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { courses, enrollments, lessonBlocks, lessons, modules, productMappings } from "@/db/schema";
import { BunnyImportButton } from "@/components/admin/bunny-import";
import { CourseBuilder, type BuilderChapter } from "@/components/admin/course-builder";
import { CourseForm } from "@/components/admin/course-form";
import { DeleteCourseButton, type DeleteCourseInfo } from "@/components/admin/delete-course-button";
import { EmailTemplateForm } from "@/components/admin/email-template-form";
import { CourseStatusTag } from "@/components/admin/status-tags";
import { Icon } from "@/components/ui/icon";
import { getAccessTemplate } from "@/lib/email/send";
import { he } from "@/lib/i18n/he";
import { requireAdmin } from "@/lib/session";
import { updateCourse } from "../actions";

const TABS = [
  { key: "builder", label: he.admin.courses.builder },
  { key: "details", label: he.admin.courses.details },
  { key: "email", label: he.admin.courses.emailTemplate },
] as const;

export default async function CoursePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const { tab = "builder" } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const course = await db.query.courses.findFirst({ where: eq(courses.id, id) });
  if (!course) notFound();

  const mods = await db.select().from(modules).where(eq(modules.courseId, id)).orderBy(asc(modules.position), asc(modules.createdAt));
  const ls = mods.length
    ? await db
        .select({
          lesson: lessons,
          blocks: sql<number>`(select count(*)::int from ${lessonBlocks} b where b.lesson_id = "lessons"."id")`,
        })
        .from(lessons)
        .where(inArray(lessons.moduleId, mods.map((m) => m.id)))
        .orderBy(asc(lessons.position), asc(lessons.createdAt))
    : [];
  const chapters: BuilderChapter[] = mods.map((m) => ({
    id: m.id,
    title: m.title,
    lessons: ls
      .filter((l) => l.lesson.moduleId === m.id)
      .map(({ lesson, blocks }) => ({ id: lesson.id, title: lesson.title, lessonType: lesson.lessonType, isPreview: lesson.isPreview, blocks })),
  }));
  const firstLesson = chapters.flatMap((c) => c.lessons)[0];

  return (
    <>
      <div className="head" style={{ marginBottom: 14 }}>
        <div>
          <div className="hstack" style={{ marginBottom: 8, gap: 8 }}>
            <Link href="/admin/courses" className="mut small">{he.admin.courses.title}</Link>
            <span className="mut2 small">/</span>
            <CourseStatusTag status={course.status} />
          </div>
          <h1 className="h1">{course.title}</h1>
          <div className="sub">
            {he.admin.courses.chapters(chapters.length)} · {he.admin.courses.lessons(chapters.reduce((n, c) => n + c.lessons.length, 0))}
          </div>
        </div>
        <div className="head-tools">
          {tab === "builder" ? <BunnyImportButton courseId={course.id} /> : null}
          {firstLesson ? (
            <Link href={`/learn/${course.slug}/${firstLesson.id}?as=student`} className="btn" target="_blank">
              <Icon name="eye" size={16} />
              {he.admin.courses.previewAsStudent}
            </Link>
          ) : null}
        </div>
      </div>
      <nav className="tabs" aria-label={course.title} style={{ marginBottom: 22 }}>
        {TABS.map((t) => (
          <Link key={t.key} href={`/admin/courses/${course.id}?tab=${t.key}`} aria-current={tab === t.key ? "page" : undefined}>
            {t.label}
          </Link>
        ))}
      </nav>
      {tab === "details" ? (
        <div className="vstack lg">
          <CourseForm action={updateCourse.bind(null, course.id)} initial={course} courseId={course.id} submitLabel={he.common.save} />
          <div><DeleteCourseButton course={await deleteInfo(course.id, course.title)} /></div>
        </div>
      ) : tab === "email" ? (
        <EmailTemplateForm courseId={course.id} {...(await templateProps(course.id))} />
      ) : (
        <CourseBuilder key={chapters.map((c) => c.id + c.lessons.map((l) => l.id).join()).join()} courseId={course.id} initial={chapters} />
      )}
    </>
  );
}

async function templateProps(courseId: string) {
  const t = await getAccessTemplate(courseId);
  return { initial: { subject: t.subject, body: t.body }, source: t.source };
}

async function deleteInfo(id: string, title: string): Promise<DeleteCourseInfo> {
  const chapterIds = db.select({ id: modules.id }).from(modules).where(eq(modules.courseId, id));
  const [chapters, lessonCount, enrollmentCount, mappings] = await Promise.all([
    db.$count(modules, eq(modules.courseId, id)),
    db.$count(lessons, inArray(lessons.moduleId, chapterIds)),
    db.$count(enrollments, eq(enrollments.courseId, id)),
    db.$count(productMappings, eq(productMappings.courseId, id)),
  ]);
  return { id, title, chapters, lessons: lessonCount, enrollments: enrollmentCount, mappings };
}
