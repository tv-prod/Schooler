import { describe, expect, it } from "vitest";
import { deviceLabel, sessionsToRevoke } from "@/lib/device-limit";

const t = (m: number) => new Date(Date.UTC(2026, 0, 1, 0, m));

describe("concurrent device limit", () => {
  it("does nothing at or under the limit", () => {
    const s = [
      { id: "s1", deviceId: "A", lastActive: t(1) },
      { id: "s2", deviceId: "B", lastActive: t(2) },
      { id: "s3", deviceId: "C", lastActive: t(3) },
    ];
    expect(sessionsToRevoke(s, "C", 3)).toEqual({ sessionIds: [], deviceIds: [] });
  });

  it("4th device revokes the least-recently-active device", () => {
    const s = [
      { id: "s1", deviceId: "A", lastActive: t(1) },
      { id: "s2", deviceId: "B", lastActive: t(5) },
      { id: "s3", deviceId: "C", lastActive: t(3) },
      { id: "s4", deviceId: "D", lastActive: t(6) },
    ];
    expect(sessionsToRevoke(s, "D", 3)).toEqual({ sessionIds: ["s1"], deviceIds: ["A"] });
  });

  it("never revokes the current device, even if it's the oldest", () => {
    const s = [
      { id: "s1", deviceId: "A", lastActive: t(1) },
      { id: "s2", deviceId: "B", lastActive: t(5) },
      { id: "s3", deviceId: "C", lastActive: t(6) },
    ];
    expect(sessionsToRevoke(s, "A", 2).deviceIds).toEqual(["B"]);
  });

  it("several sessions on one device count once and are all revoked together", () => {
    const s = [
      { id: "s1", deviceId: "A", lastActive: t(1) },
      { id: "s1b", deviceId: "A", lastActive: t(2) },
      { id: "s2", deviceId: "B", lastActive: t(5) },
    ];
    expect(sessionsToRevoke(s, "B", 2)).toEqual({ sessionIds: [], deviceIds: [] });
    expect(sessionsToRevoke(s, "B", 1)).toEqual({ sessionIds: ["s1", "s1b"], deviceIds: ["A"] });
  });

  it("sessions without a device cookie count as separate devices", () => {
    const s = [
      { id: "x", deviceId: null, lastActive: t(1) },
      { id: "y", deviceId: null, lastActive: t(2) },
    ];
    expect(sessionsToRevoke(s, null, 1)).toEqual({ sessionIds: ["x"], deviceIds: [] });
  });

  it("a limit below 1 is treated as 1", () => {
    const s = [
      { id: "s1", deviceId: "A", lastActive: t(1) },
      { id: "s2", deviceId: "B", lastActive: t(2) },
    ];
    expect(sessionsToRevoke(s, "B", 0).deviceIds).toEqual(["A"]);
  });

  it("labels devices from the user agent", () => {
    expect(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile Safari/604.1")).toBe("Safari · iPhone");
    expect(deviceLabel("Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/130.0 Safari/537.36 Edg/130.0")).toBe("Edge · Windows");
    expect(deviceLabel(null)).toBe("מכשיר לא מזוהה");
  });
});
