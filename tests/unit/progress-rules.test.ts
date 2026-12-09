import { describe, expect, it } from "vitest";
import { applyProgress } from "@/lib/progress-rules";

describe("lesson completion rules", () => {
  it("video completes at 85%, not before", () => {
    const a = applyProgress(null, { type: "video", percent: 84.4, position: 100 }, true);
    expect(a.completed).toBe(false);
    const b = applyProgress(a, { type: "video", percent: 85, position: 120 }, true);
    expect(b.completed).toBe(true);
  });
  it("watched percent never goes down (seeking back)", () => {
    const a = applyProgress(null, { type: "video", percent: 70, position: 200 }, true);
    const b = applyProgress(a, { type: "video", percent: 10, position: 20 }, true);
    expect(b.watchedPercent).toBe(70);
    expect(b.lastPositionSeconds).toBe(20);
  });
  it("clamps bad percentages", () => {
    expect(applyProgress(null, { type: "video", percent: 400, position: -5 }, true)).toEqual({ watchedPercent: 100, completed: true, lastPositionSeconds: 0 });
  });
  it("5s dwell completes non-video lessons only", () => {
    expect(applyProgress(null, { type: "dwell", seconds: 5 }, false).completed).toBe(true);
    expect(applyProgress(null, { type: "dwell", seconds: 4 }, false).completed).toBe(false);
    expect(applyProgress(null, { type: "dwell", seconds: 60 }, true).completed).toBe(false);
  });
  it("manual complete / uncomplete", () => {
    const a = applyProgress(null, { type: "complete" }, true);
    expect(a.completed).toBe(true);
    expect(applyProgress(a, { type: "uncomplete" }, true).completed).toBe(false);
  });
  it("a later video event doesn't undo completion", () => {
    const a = applyProgress(null, { type: "complete" }, true);
    expect(applyProgress(a, { type: "video", percent: 5, position: 3 }, true).completed).toBe(true);
  });
});
