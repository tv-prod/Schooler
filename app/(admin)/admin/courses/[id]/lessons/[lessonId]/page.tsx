import { and, asc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { attachments, courses, lessonBlocks, lessons, modules } from "@/db/schema";
import { LessonEditor, type EditorBlock } from "@/components/admin/lesson-editor";
import { Icon } from "@/components/ui/icon";
import { bunnyConfigured } from "@/lib/bunny";
import { he } from "@/lib/i18n/he";
import { requireAdmin } from "@/lib/session";

export const metadata = { title: he.admin.lesson.title };

const UUID = /^[0-9a-f-]{36}$/i;

export default async function LessonEditPage({ params }: { params: Promise<{ id: string; lessonId: string }> }) {
  await requireAdmin();
  const { id, lessonId } = await params;
  if (!UUID.test(id) || !UUID.test(lessonId)) notFound();
  const [row] = await db
    .select({ lesson: lessons, module: modules, course: courses })
    .from(lessons)
    .innerJoin(modules, eq(modules.id, lessons.moduleId))
    .innerJoin(courses, eq(courses.id, modules.courseId))
    .where(and(eq(lessons.id, lessonId), eq(courses.id, id)))
    .limit(1);
  if (!row) notFound();

  const [blocks, files] = await Promise.all([
    db.select().from(lessonBlocks).where(eq(lessonBlocks.lessonId, lessonId)).orderBy(asc(lessonBlocks.position), asc(lessonBlocks.createdAt)),
    db.select().from(attachments).where(eq(attachments.lessonId, lessonId)).orderBy(asc(attachments.createdAt)),
  ]);
  const { lesson, module, course } = row;

  return (
    <>
      <div className="head" style={{ marginBottom: 18 }}>
        <div>
          <div className="hstack" style={{ marginBottom: 8, gap: 8 }}>
            <Link href="/admin/courses" className="mut small">{he.admin.courses.title}</Link>
            <span className="mut2 small">/</span>
            <Link href={`/admin/courses/${course.id}`} className="mut small">{course.title}</Link>
            <span className="mut2 small">/</span>
            <span className="mut small">{module.title}</span>
          </div>
          <h1 className="h1">{lesson.title}</h1>
          <div className="sub">{he.admin.lesson.blocksHelp}</div>
        </div>
        <div className="head-tools">
          <Link href={`/admin/courses/${course.id}`} className="btn ghost">
            <Icon name="arrowRight" size={16} />
            {he.admin.lesson.backToCourse}
          </Link>
          <Link href={`/learn/${course.slug}/${lesson.id}?as=student`} target="_blank" className="btn">
            <Icon name="eye" size={16} />
            {he.admin.courses.previewAsStudent}
          </Link>
        </div>
      </div>
      <LessonEditor
        lesson={{
          id: lesson.id,
          title: lesson.title,
          lessonType: lesson.lessonType,
          isPreview: lesson.isPreview,
          dripType: lesson.dripType,
          dripValue: lesson.dripValue,
        }}
        blocks={blocks.map(
          (b): EditorBlock => ({
            id: b.id,
            type: b.type,
            bunnyVideoId: b.bunnyVideoId,
            bunnyStatus: b.bunnyStatus,
            fileUrl: b.fileUrl,
            fileName: b.fileName,
            content: b.content,
            durationSeconds: b.durationSeconds,
          }),
        )}
        attachments={files.map((a) => ({ id: a.id, name: a.name, sizeBytes: a.sizeBytes }))}
        bunnyReady={bunnyConfigured()}
      />
    </>
  );
}
