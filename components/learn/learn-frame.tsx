"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { ProgressBar } from "@/components/ui/progress";
import { he } from "@/lib/i18n/he";

type L = { id: string; title: string; lessonType: string; isPreview: boolean; done: boolean; locked: boolean };
type C = { id: string; title: string; lessons: L[] };

const TYPE_ICON: Record<string, IconName> = { video: "video", audio: "audio", pdf: "file", embed: "link", quiz: "tasks", text: "text" };

/** Learning screen frame: right chapter sidebar (320px, TV OS side surface) + main column; drawer on mobile. */
export function LearnFrame({
  course,
  chapters,
  currentLessonId,
  percent,
  asStudent,
  children,
}: {
  course: { slug: string; title: string; id: string };
  chapters: C[];
  currentLessonId: string | null;
  percent: number;
  asStudent: boolean;
  children: React.ReactNode;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => {
    // Chapters other than the current one start open too; users collapse what they want.
    return {};
  });
  const [doneIds, setDoneIds] = useState(() => new Set(chapters.flatMap((c) => c.lessons.filter((l) => l.done).map((l) => l.id))));
  const [prevPath, setPrevPath] = useState(path);
  if (prevPath !== path) {
    setPrevPath(path);
    setOpen(false); // close the mobile drawer after navigating
  }
  useEffect(() => {
    const on = (e: Event) => {
      const { lessonId, completed } = (e as CustomEvent<{ lessonId: string; completed: boolean }>).detail;
      setDoneIds((s) => {
        const n = new Set(s);
        if (completed) n.add(lessonId);
        else n.delete(lessonId);
        return n;
      });
    };
    window.addEventListener("tv-lesson-progress", on);
    return () => window.removeEventListener("tv-lesson-progress", on);
  }, []);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [open]);

  const total = chapters.reduce((n, c) => n + c.lessons.length, 0);
  const livePercent = total ? Math.round((doneIds.size / total) * 100) : percent;
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return chapters;
    return chapters
      .map((c) => (c.title.toLowerCase().includes(s) ? c : { ...c, lessons: c.lessons.filter((l) => l.title.toLowerCase().includes(s)) }))
      .filter((c) => c.lessons.length);
  }, [q, chapters]);
  const suffix = asStudent ? "?as=student" : "";

  return (
    <div className="learn">
      <aside id="learn-side" className={"lside" + (open ? " open" : "")} aria-label={he.learn.openChapters}>
        <div className="lside-h">
          <Link href="/my" className="mut small hstack" style={{ gap: 6 }}>
            <Icon name="arrowRight" size={14} />
            {he.learn.backToMy}
          </Link>
          <div className="lside-t">{course.title}</div>
          <div>
            <ProgressBar percent={livePercent} label={he.learn.courseProgress} />
            <div className="cmeta" style={{ marginTop: 6 }}>
              <span>{he.student.lessonsCount(doneIds.size, total)}</span>
              <span className="num">{livePercent}%</span>
            </div>
          </div>
          <div className="search" role="search" style={{ maxWidth: "none", flex: "none" }}>
            <label htmlFor="lq" className="sr">{he.learn.searchPlaceholder}</label>
            <svg className="s-ic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.500-3.500" />
            </svg>
            <input id="lq" value={q} onChange={(e) => setQ(e.target.value)} placeholder={he.learn.searchPlaceholder} autoComplete="off" style={{ height: 36, paddingInlineEnd: 12 }} />
          </div>
        </div>
        <nav className="lnav" aria-label={he.learn.chapters}>
          {filtered.length === 0 ? <p className="mut small" style={{ padding: 10 }}>{he.learn.noResults}</p> : null}
          {filtered.map((c) => {
            const isOpen = q ? true : !collapsed[c.id];
            const doneInChapter = c.lessons.filter((l) => doneIds.has(l.id)).length;
            return (
              <div key={c.id} style={{ marginBottom: 4 }}>
                <button
                  type="button"
                  className="chap-btn"
                  aria-expanded={isOpen}
                  aria-controls={`chap-${c.id}`}
                  onClick={() => setCollapsed((s) => ({ ...s, [c.id]: !s[c.id] }))}
                >
                  <Icon name="chevronDown" size={16} />
                  <span className="grow">{c.title}</span>
                  <span className="count num">{doneInChapter}/{c.lessons.length}</span>
                </button>
                {isOpen ? (
                  <ul id={`chap-${c.id}`} style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 1 }}>
                    {c.lessons.map((l) => {
                      const done = doneIds.has(l.id);
                      return (
                        <li key={l.id}>
                          <Link
                            href={`/learn/${course.slug}/${l.id}${suffix}`}
                            className="lrow"
                            aria-current={l.id === currentLessonId ? "page" : undefined}
                            data-locked={l.locked}
                          >
                            <Icon name={TYPE_ICON[l.lessonType] ?? "video"} size={16} />
                            <span className="lrow-t">{l.title}</span>
                            {l.locked ? (
                              <Icon name="lock" size={14} />
                            ) : done ? (
                              <Icon name="checkCircle" size={16} className="ic ok" />
                            ) : l.isPreview ? (
                              <span title={he.learn.preview}><Icon name="eye" size={14} /></span>
                            ) : null}
                            <span className="sr">
                              {l.locked ? he.student.locked : done ? he.learn.completed : l.isPreview ? he.learn.preview : ""}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </div>
            );
          })}
        </nav>
      </aside>
      <div className="lmain">
        <header className="ltop">
          <button type="button" className="btn ghost sm" aria-expanded={open} aria-controls="learn-side" onClick={() => setOpen((v) => !v)} aria-label={he.learn.openChapters}>
            <Icon name="menu" />
          </button>
          <span className="ell" style={{ fontWeight: 600, fontSize: 15 }}>{course.title}</span>
          <span className="mut2 num small" style={{ marginInlineStart: "auto" }}>{livePercent}%</span>
        </header>
        <main id="main" className="lcontent">{children}</main>
      </div>
      {open ? <div className="overlay" style={{ zIndex: 44, padding: 0 }} onClick={() => setOpen(false)} aria-hidden /> : null}
    </div>
  );
}
