import "server-only";
import { and, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, courses, devices, enrollments, ipLog, sessions, users } from "@/db/schema";
import { audit } from "./audit";
import { deviceLabel, sessionsToRevoke } from "./device-limit";
import { getSetting } from "./settings";

export const DEVICE_COOKIE = "tv_device";
export const DEVICE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function readCookie(cookieHeader: string | null | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

/** Highest per-course limit among the student's active enrollments, else the global setting. */
export async function getLimitsForUser(userId: string) {
  const rows = await db
    .select({ d: sql<number>`max(${courses.defaultDeviceLimit})`, i: sql<number>`max(${courses.defaultIpLimit})` })
    .from(enrollments)
    .innerJoin(courses, eq(courses.id, enrollments.courseId))
    .where(and(eq(enrollments.userId, userId), eq(enrollments.status, "active")));
  const [globalDevices, globalIps] = await Promise.all([getSetting("device_limit"), getSetting("ip_limit")]);
  return {
    deviceLimit: Number(rows[0]?.d ?? 0) || globalDevices,
    ipLimit: Number(rows[0]?.i ?? 0) || globalIps,
  };
}

/** Called from the Better Auth session.create.after hook. */
export async function onSessionCreated(input: {
  userId: string;
  sessionId: string;
  deviceId: string | null;
  ip: string | null;
  userAgent: string | null;
}) {
  const now = new Date();
  await db.update(users).set({ lastLoginAt: now }).where(eq(users.id, input.userId));
  if (input.deviceId) {
    await db
      .insert(devices)
      .values({
        userId: input.userId,
        deviceId: input.deviceId,
        label: deviceLabel(input.userAgent),
        lastIp: input.ip,
        firstSeen: now,
        lastSeen: now,
      })
      .onConflictDoUpdate({
        target: [devices.userId, devices.deviceId],
        set: { lastSeen: now, lastIp: input.ip, label: deviceLabel(input.userAgent), revokedAt: null, revokedReason: null },
      });
  }
  if (input.ip) await logIp(input.userId, input.ip);

  const user = await db.query.users.findFirst({ where: eq(users.id, input.userId), columns: { role: true } });
  if (user?.role === "admin") return; // staff are not device-limited
  await enforceDeviceLimit(input.userId, input.deviceId);
}

export async function enforceDeviceLimit(userId: string, currentDeviceId: string | null) {
  const { deviceLimit } = await getLimitsForUser(userId);
  const active = await db
    .select({ id: sessions.id, deviceId: sessions.deviceId, lastActive: sessions.updatedAt })
    .from(sessions)
    .where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, new Date())));
  const { sessionIds, deviceIds } = sessionsToRevoke(active, currentDeviceId, deviceLimit);
  if (!sessionIds.length) return { revoked: 0 };
  await db.delete(sessions).where(inArray(sessions.id, sessionIds));
  if (deviceIds.length) {
    await db
      .update(devices)
      .set({ revokedAt: new Date(), revokedReason: "device_limit" })
      .where(and(eq(devices.userId, userId), inArray(devices.deviceId, deviceIds)));
  }
  await audit({
    action: "device_limit_revoked",
    targetType: "user",
    targetId: userId,
    meta: { deviceIds, sessions: sessionIds.length, limit: deviceLimit },
  });
  return { revoked: sessionIds.length };
}

export async function logIp(userId: string, ip: string) {
  const now = new Date();
  await db
    .insert(ipLog)
    .values({ userId, ip, firstSeen: now, lastSeen: now })
    .onConflictDoUpdate({ target: [ipLog.userId, ipLog.ip], set: { lastSeen: now } });
  await checkIpLimit(userId);
}

export async function distinctIps30d(userId: string) {
  const since = new Date(Date.now() - 30 * 24 * 3600 * 1000);
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(ipLog)
    .where(and(eq(ipLog.userId, userId), gt(ipLog.lastSeen, since)));
  return r?.n ?? 0;
}

/** Alert-only (never blocks). One alert per user per 24h. */
async function checkIpLimit(userId: string) {
  const [{ ipLimit }, count] = await Promise.all([getLimitsForUser(userId), distinctIps30d(userId)]);
  if (count <= ipLimit) return;
  const dayAgo = new Date(Date.now() - 24 * 3600 * 1000);
  const recent = await db.query.auditLog.findFirst({
    where: and(eq(auditLog.action, "ip_limit_exceeded"), eq(auditLog.targetId, userId), gt(auditLog.createdAt, dayAgo)),
  });
  if (recent) return;
  await audit({ action: "ip_limit_exceeded", targetType: "user", targetId: userId, meta: { count, limit: ipLimit } });
  const alertEmail = await getSetting("alert_email");
  if (alertEmail) {
    const { sendIpAlertEmail } = await import("./email/send");
    await sendIpAlertEmail(alertEmail, userId, count, ipLimit).catch((e) => console.error("[ip-alert]", e));
  }
}

/** Activity ping from content routes: keeps last_seen / IP log fresh. */
export async function touchActivity(userId: string, deviceId: string | null, ip: string | null) {
  const now = new Date();
  if (deviceId) {
    await db
      .update(devices)
      .set({ lastSeen: now, lastIp: ip ?? undefined })
      .where(and(eq(devices.userId, userId), eq(devices.deviceId, deviceId), isNull(devices.revokedAt)));
  }
  if (ip) await logIp(userId, ip);
}

/** If this browser's device was kicked by the device limit, the login page shows a notice. */
export async function wasDeviceKicked(deviceId: string | null) {
  if (!deviceId) return false;
  const row = await db.query.devices.findFirst({
    where: and(eq(devices.deviceId, deviceId), eq(devices.revokedReason, "device_limit")),
    orderBy: desc(devices.revokedAt),
  });
  return !!row?.revokedAt;
}

export async function revokeDevice(userId: string, deviceId: string, reason: "admin" | "user") {
  await db.delete(sessions).where(and(eq(sessions.userId, userId), eq(sessions.deviceId, deviceId)));
  await db
    .update(devices)
    .set({ revokedAt: new Date(), revokedReason: reason })
    .where(and(eq(devices.userId, userId), eq(devices.deviceId, deviceId)));
}

export async function revokeAllDevices(userId: string, reason: "admin" | "user") {
  await db.delete(sessions).where(eq(sessions.userId, userId));
  await db
    .update(devices)
    .set({ revokedAt: new Date(), revokedReason: reason })
    .where(and(eq(devices.userId, userId), isNull(devices.revokedAt)));
}
