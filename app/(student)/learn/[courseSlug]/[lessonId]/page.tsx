import { asc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { attachments, lessonBlocks } from "@/db/schema";
import { LearnFrame } from "@/components/learn/learn-frame";
import { LessonControls } from "@/components/learn/lesson-controls";
import { VideoBlock, Watermark } from "@/components/learn/video-block";
import { Icon } from "@/components/ui/icon";
import { RichText } from "@/components/ui/rich-text";
import { StateBox } from "@/components/ui/state";
import { signedEmbedUrl } from "@/lib/bunny";
import { fmtBytes, fmtDate } from "@/lib/format";
import { he } from "@/lib/i18n/he";
import { courseOutline } from "@/lib/queries/course-outline";
import { lessonAccess } from "@/lib/queries/lesson-access";
import { requireUser } from "@/lib/session";
import { healPendingVideos } from "@/lib/video-status";

export const dynamic = "force-dynamic";

type Params = { courseSlug: string; lessonId: string };

export async function generateMetadata({ params }: { params: Promise<Params> }) {
  void params;
  return { title: he.learn.chapters, referrer: "no-referrer" as const };
}

export default async function LessonPage({ params, searchParams }: { params: Promise<Params>; searchParams: Promise<{ as?: string }> }) {
  const { courseSlug, lessonId } = await params;
  const sp = await searchParams;
  const user = await requireUser(`/learn/${courseSlug}/${lessonId}`);
  if (user.status === "blocked") return <StateBox icon="ban" title={he.learn.blocked} />;
  const o = await courseOutline(courseSlug, user);
  if (!o || (o.course.status !== "published" && user.role !== "admin")) notFound();
  const index = o.flat.findIndex((l) => l.id === lessonId);
  if (index < 0) notFound();
  const asStudent = user.role === "admin" && sp.as === "student";
  const suffix = asStudent ? "?as=student" : "";

  // Whole course closed and nothing to preview → plain state page.
  const anyOpen = o.flat.some((l) => !l.locked);
  if (!o.courseDecision.allowed && !anyOpen) {
    const expired = o.courseDecision.reason === "expired";
    return (
      <main id="main">
        <StateBox icon={expired ? "alert" : "lock"} title={expired ? he.learn.expired : he.learn.noAccess} text={expired ? he.learn.expiredHelp : he.learn.noAccessHelp}>
          <Link href="/my" className="btn">{he.learn.backToMy}</Link>
        </StateBox>
      </main>
    );
  }

  // Server-side access decision for THIS lesson — content, files and signed video URLs are produced only if allowed.
  const { decision, lesson } = await lessonAccess(user, lessonId);
  if (!lesson) notFound();
  const current = o.flat[index];
  const chapter = o.chapters.find((c) => c.lessons.some((l) => l.id === lessonId))!;
  const prev = o.flat[index - 1];
  const next = o.flat[index + 1];
  const frame = (body: React.ReactNode) => (
    <LearnFrame
      course={{ id: o.course.id, slug: o.course.slug, title: o.course.title }}
      chapters={o.chapters.map((c) => ({ ...c, lessons: c.lessons.map(({ lastViewedAt, ...l }) => (void lastViewedAt, l)) }))}
      currentLessonId={lessonId}
      percent={o.percent}
      asStudent={asStudent}
    >
      {asStudent ? (
        <div className="banner info" style={{ marginBottom: 0 }}>
          <span className="hstack"><Icon name="eye" size={16} />{he.learn.previewBanner}</span>
          <Link href={`/admin/courses/${o.course.id}`} className="btn sm">{he.learn.backToAdmin}</Link>
        </div>
      ) : null}
      <div>
        <div className="mut small" style={{ marginBottom: 6 }}>
          {chapter.title} · {he.learn.lessonOf(index + 1, o.flat.length)}
        </div>
        <h1 className="h1">{current.title}</h1>
      </div>
      {body}
    </LearnFrame>
  );

  if (!decision.allowed) {
    const reason = decision.reason;
    return frame(
      <StateBox
        icon={reason === "expired" ? "alert" : "lock"}
        title={reason === "drip_locked" ? he.learn.lockedDrip : reason === "expired" ? he.learn.expired : he.learn.noAccess}
        text={
          reason === "drip_locked" && decision.opensAt
            ? he.learn.lockedUntil(fmtDate(decision.opensAt))
            : reason === "expired"
              ? he.learn.expiredHelp
              : he.learn.noAccessHelp
        }
      />,
    );
  }

  const [blocks, files] = await Promise.all([
    db.select().from(lessonBlocks).where(eq(lessonBlocks.lessonId, lessonId)).orderBy(asc(lessonBlocks.position), asc(lessonBlocks.createdAt)),
    db.select().from(attachments).where(eq(attachments.lessonId, lessonId)).orderBy(asc(attachments.createdAt)),
  ]);
  // Video still marked "processing"? Ask Bunny now, so students never wait for a webhook that may not be set up.
  await healPendingVideos(blocks);
  const track = decision.reason === "enrolled" && !asStudent;
  const hasVideo = blocks.some((b) => b.type === "video");
  const watermark = user.phone ? `${user.email} · ${user.phone}` : user.email;

  return frame(
    <>
      {blocks.length === 0 && files.length === 0 ? <p className="empty">{he.learn.emptyLesson}</p> : null}
      {blocks.map((b) => {
        switch (b.type) {
          case "video":
            if (!b.bunnyVideoId) return <div key={b.id} className="vbox"><div className="vbox-ph">{he.learn.videoMissing}</div></div>;
            if (b.bunnyStatus === "processing" || b.bunnyStatus === "failed")
              return (
                <div key={b.id} className="vbox">
                  <div className="vbox-ph">{b.bunnyStatus === "processing" ? he.learn.videoProcessing : he.learn.videoUnavailable}</div>
                </div>
              );
            return <VideoBlock key={b.id} src={signedEmbedUrl(b.bunnyVideoId).url} lessonId={lessonId} watermark={watermark} track={track} />;
          case "text":
            return <RichText key={b.id} text={b.content} />;
          case "pdf":
            if (!b.fileUrl) return null;
            return (
              <div key={b.id} className="vstack" style={{ gap: 8 }}>
                <div className="pdfbox" style={{ position: "relative" }}>
                  <iframe src={`/api/files/block/${b.id}#toolbar=0`} title={b.fileName ?? "PDF"} />
                  <Watermark text={watermark} />
                </div>
                <a href={`/api/files/block/${b.id}`} target="_blank" rel="noreferrer" className="link small hstack" style={{ gap: 6 }}>
                  <Icon name="external" size={14} />
                  {he.learn.openPdf}
                </a>
              </div>
            );
          case "audio":
            if (!b.fileUrl) return null;
            return <audio key={b.id} controls controlsList="nodownload" preload="metadata" src={`/api/files/block/${b.id}`} style={{ width: "100%" }} />;
          case "image":
            if (!b.fileUrl) return null;
            // eslint-disable-next-line @next/next/no-img-element
            return <img key={b.id} src={`/api/files/block/${b.id}`} alt={b.fileName ?? ""} style={{ maxWidth: "100%", borderRadius: 14, border: "1px solid var(--line)" }} />;
          case "embed":
            if (!b.fileUrl || !/^https:\/\//.test(b.fileUrl)) return null;
            return (
              <div key={b.id} className="ebox">
                <iframe
                  src={b.fileUrl}
                  title={current.title}
                  loading="lazy"
                  sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
                  allow="fullscreen; encrypted-media; picture-in-picture"
                  referrerPolicy="no-referrer"
                />
              </div>
            );
          default:
            return null;
        }
      })}
      {files.length ? (
        <section className="card" aria-labelledby="att-h">
          <div className="card-h">
            <h2 id="att-h" className="h2" style={{ fontSize: 16 }}>{he.learn.attachments}</h2>
          </div>
          <ul style={{ listStyle: "none", margin: 0, padding: "6px 8px" }}>
            {files.map((f) => (
              <li key={f.id}>
                <a href={`/api/files/attachment/${f.id}`} className="lrow" download>
                  <Icon name="paperclip" size={16} />
                  <span className="lrow-t">{f.name}</span>
                  {f.sizeBytes ? <span className="mut2 small num">{fmtBytes(f.sizeBytes)}</span> : null}
                  <Icon name="download" size={16} />
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <LessonControls
        lessonId={lessonId}
        initialDone={current.done}
        hasVideo={hasVideo}
        track={track}
        prevHref={prev ? `/learn/${o.course.slug}/${prev.id}${suffix}` : null}
        nextHref={next ? `/learn/${o.course.slug}/${next.id}${suffix}` : null}
      />
    </>,
  );
}
