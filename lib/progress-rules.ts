/** Pure lesson-completion rules (spec: 85% of the video, or 5 seconds on a PDF/embed lesson, or manual). */
export const VIDEO_COMPLETE_PERCENT = 85;
export const DWELL_COMPLETE_SECONDS = 5;

export type ProgressState = { watchedPercent: number; completed: boolean; lastPositionSeconds: number };
export type ProgressEvent =
  | { type: "view" }
  | { type: "video"; percent: number; position: number }
  | { type: "dwell"; seconds: number }
  | { type: "complete" }
  | { type: "uncomplete" };

export function applyProgress(prev: ProgressState | null, ev: ProgressEvent, lessonHasVideo: boolean): ProgressState {
  const p: ProgressState = prev ?? { watchedPercent: 0, completed: false, lastPositionSeconds: 0 };
  switch (ev.type) {
    case "view":
      return p;
    case "video": {
      const pct = Math.max(0, Math.min(100, Math.round(ev.percent)));
      const watchedPercent = Math.max(p.watchedPercent, pct);
      return {
        watchedPercent,
        lastPositionSeconds: Math.max(0, Math.round(ev.position)),
        completed: p.completed || watchedPercent >= VIDEO_COMPLETE_PERCENT,
      };
    }
    case "dwell":
      // Only lessons without a video complete by time on page; video lessons need the 85% rule.
      if (lessonHasVideo || ev.seconds < DWELL_COMPLETE_SECONDS) return p;
      return { ...p, completed: true };
    case "complete":
      return { ...p, completed: true };
    case "uncomplete":
      return { ...p, completed: false };
  }
}
