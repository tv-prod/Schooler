"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { sendProgress } from "@/components/learn/progress-client";
import { Icon } from "@/components/ui/icon";
import { toast } from "@/components/ui/toast";
import { DWELL_COMPLETE_SECONDS } from "@/lib/progress-rules";
import { he } from "@/lib/i18n/he";

/** Prev / next + "סמן כהושלם". Also sends the "view" ping and the 5-second rule for non-video lessons. */
export function LessonControls({
  lessonId,
  initialDone,
  hasVideo,
  track,
  prevHref,
  nextHref,
}: {
  lessonId: string;
  initialDone: boolean;
  hasVideo: boolean;
  track: boolean;
  prevHref: string | null;
  nextHref: string | null;
}) {
  const [done, setDone] = useState(initialDone);
  const [pending, start] = useTransition();
  const key = `${lessonId}:${initialDone}`;
  const [prevKey, setPrevKey] = useState(key);
  if (prevKey !== key) {
    setPrevKey(key);
    setDone(initialDone);
  }
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ lessonId: string; completed: boolean }>).detail;
      if (d.lessonId === lessonId) setDone(d.completed);
    };
    window.addEventListener("tv-lesson-progress", on);
    return () => window.removeEventListener("tv-lesson-progress", on);
  }, [lessonId]);
  useEffect(() => {
    void sendProgress(lessonId, { type: "view" });
    if (!track || hasVideo) return;
    const t = setTimeout(() => void sendProgress(lessonId, { type: "dwell", seconds: DWELL_COMPLETE_SECONDS }), DWELL_COMPLETE_SECONDS * 1000);
    return () => clearTimeout(t);
  }, [lessonId, track, hasVideo]);

  return (
    <div className="lfoot">
      <div className="hstack">
        {prevHref ? (
          <Link href={prevHref} className="btn">
            <Icon name="arrowRight" size={16} />
            {he.learn.prevLesson}
          </Link>
        ) : null}
        {nextHref ? (
          <Link href={nextHref} className="btn">
            {he.learn.nextLesson}
            <Icon name="arrowLeft" size={16} />
          </Link>
        ) : null}
      </div>
      {track ? (
        <button
          type="button"
          className={done ? "btn" : "btn primary"}
          aria-pressed={done}
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await sendProgress(lessonId, { type: done ? "uncomplete" : "complete" });
              if (!r) return toast(he.common.error, "err");
              if (r.completed) toast(he.learn.markedDone);
            })
          }
        >
          <Icon name={done ? "checkCircle" : "check"} size={16} />
          {done ? `${he.learn.completed} · ${he.learn.unmark}` : he.learn.markComplete}
        </button>
      ) : null}
    </div>
  );
}
