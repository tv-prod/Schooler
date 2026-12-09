"use client";

export type ProgressEventBody =
  | { type: "view" }
  | { type: "video"; percent: number; position: number }
  | { type: "dwell"; seconds: number }
  | { type: "complete" }
  | { type: "uncomplete" };

/** POST a progress event and broadcast the result to the sidebar/controls. */
export async function sendProgress(lessonId: string, event: ProgressEventBody, opts: { beacon?: boolean } = {}) {
  const body = JSON.stringify({ lessonId, event });
  if (opts.beacon && typeof navigator !== "undefined" && navigator.sendBeacon) {
    navigator.sendBeacon("/api/progress", new Blob([body], { type: "application/json" }));
    return null;
  }
  try {
    const r = await fetch("/api/progress", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true });
    if (!r.ok) return null;
    const j = (await r.json()) as { tracked?: boolean; completed?: boolean };
    if (j.tracked) window.dispatchEvent(new CustomEvent("tv-lesson-progress", { detail: { lessonId, completed: !!j.completed } }));
    return j;
  } catch {
    return null;
  }
}
