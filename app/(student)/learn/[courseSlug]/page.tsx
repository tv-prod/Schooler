import { notFound, redirect } from "next/navigation";
import { StateBox } from "@/components/ui/state";
import { he } from "@/lib/i18n/he";
import { courseOutline } from "@/lib/queries/course-outline";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

/** /learn/:slug → resume where the student stopped (last viewed open lesson), else the first open lesson. */
export default async function CourseResume({ params, searchParams }: { params: Promise<{ courseSlug: string }>; searchParams: Promise<{ as?: string }> }) {
  const { courseSlug } = await params;
  const sp = await searchParams;
  const user = await requireUser(`/learn/${courseSlug}`);
  const o = await courseOutline(courseSlug, user);
  if (!o || (o.course.status !== "published" && user.role !== "admin")) notFound();
  if (!o.flat.length) {
    return (
      <main id="main">
        <StateBox icon="book" title={o.course.title} text={he.learn.emptyLesson} />
      </main>
    );
  }
  const open = o.flat.filter((l) => !l.locked);
  const last = open.filter((l) => l.lastViewedAt).sort((a, b) => b.lastViewedAt!.getTime() - a.lastViewedAt!.getTime())[0];
  const target = last ?? open.find((l) => !l.done) ?? open[0] ?? o.flat[0];
  redirect(`/learn/${o.course.slug}/${target.id}${sp.as === "student" ? "?as=student" : ""}`);
}
