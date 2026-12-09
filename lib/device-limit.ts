/** Pure logic for the concurrent-device limit (unit tested). */

export type SessionLite = {
  id: string;
  deviceId: string | null;
  /** last activity of the session (updatedAt) */
  lastActive: Date;
};

/**
 * Groups active sessions by device. When there are more devices than `limit`,
 * returns the sessions of the OLDEST devices (least recent activity) to revoke.
 * The current device is never revoked.
 */
export function sessionsToRevoke(sessions: SessionLite[], currentDeviceId: string | null, limit: number) {
  const key = (s: SessionLite) => s.deviceId ?? `session:${s.id}`;
  const groups = new Map<string, { key: string; deviceId: string | null; lastActive: number; sessionIds: string[] }>();
  for (const s of sessions) {
    const k = key(s);
    const g = groups.get(k) ?? { key: k, deviceId: s.deviceId, lastActive: 0, sessionIds: [] };
    g.lastActive = Math.max(g.lastActive, s.lastActive.getTime());
    g.sessionIds.push(s.id);
    groups.set(k, g);
  }
  const safeLimit = Math.max(1, limit);
  if (groups.size <= safeLimit) return { sessionIds: [] as string[], deviceIds: [] as string[] };

  const current = currentDeviceId ? groups.get(currentDeviceId) : undefined;
  const others = [...groups.values()]
    .filter((g) => g !== current)
    .sort((a, b) => b.lastActive - a.lastActive); // newest first
  const keepOthers = safeLimit - (current ? 1 : 0);
  const revoke = others.slice(Math.max(0, keepOthers));
  return {
    sessionIds: revoke.flatMap((g) => g.sessionIds),
    deviceIds: revoke.map((g) => g.deviceId).filter((d): d is string => !!d),
  };
}

/** Human label from a user agent: "Chrome · Windows", "Safari · iPhone". */
export function deviceLabel(ua: string | null | undefined): string {
  if (!ua) return "מכשיר לא מזוהה";
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Mac OS X|Macintosh/.test(ua)
            ? "Mac"
            : /Linux/.test(ua)
              ? "Linux"
              : "אחר";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /SamsungBrowser/.test(ua)
        ? "Samsung"
        : /Firefox\//.test(ua)
          ? "Firefox"
          : /Chrome\/|CriOS/.test(ua)
            ? "Chrome"
            : /Safari\//.test(ua)
              ? "Safari"
              : "דפדפן";
  return `${browser} · ${os}`;
}
