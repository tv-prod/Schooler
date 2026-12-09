"use server";

import { hashPassword } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { accounts, enrollments, sessions, users } from "@/db/schema";
import { audit } from "@/lib/audit";
import { getAuth } from "@/lib/auth";
import { generateTempPassword } from "@/lib/crypto";
import { sendAccessEmail, sendMagicLinkEmail } from "@/lib/email/send";
import { ensureUser, grantAccess } from "@/lib/enroll";
import { env } from "@/lib/env";
import { he } from "@/lib/i18n/he";
import { createMagicLinkUrl } from "@/lib/magic-link";
import { requireAdmin } from "@/lib/session";
import { getSetting } from "@/lib/settings";

export type Result = { ok: true; message: string } | { ok: false; error: string };
const uuid = z.string().uuid();
const done = (message: string = he.admin.students.done): Result => {
  revalidatePath("/admin/students");
  return { ok: true, message };
};
const bad = (error: string = he.common.error): Result => ({ ok: false, error });

const addSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  name: z.string().trim().max(200).default(""),
  phone: z.string().trim().max(40).optional(),
  courseId: uuid,
  sendEmail: z.boolean().default(true),
});

/** Manual add: creates the user (temp password) + active enrollment and sends the access email. */
export async function addStudent(input: z.input<typeof addSchema>): Promise<Result> {
  const admin = await requireAdmin();
  const p = addSchema.safeParse(input);
  if (!p.success) return bad();
  const { user, created, tempPassword } = await ensureUser({ email: p.data.email, name: p.data.name, phone: p.data.phone || null });
  await grantAccess(user.id, p.data.courseId, "manual");
  await audit({ actorUserId: admin.id, action: "enrollment.grant", targetType: "user", targetId: user.id, meta: { courseId: p.data.courseId, via: "manual", userCreated: created } });
  if (!p.data.sendEmail) return done(he.admin.students.added);
  const r = await sendAccessEmail({ userId: user.id, courseId: p.data.courseId, tempPassword });
  return r.status === "failed" ? bad(he.admin.students.emailFailed) : done(he.admin.students.added);
}

async function loadEnrollment(enrollmentId: string) {
  if (!uuid.safeParse(enrollmentId).success) return null;
  return (await db.query.enrollments.findFirst({ where: eq(enrollments.id, enrollmentId) })) ?? null;
}

/**
 * Resend the access email. If the student never replaced the temporary password, a new temporary
 * password is generated (the old one is unknown — we only keep hashes) and included in the email.
 */
export async function resendAccess(enrollmentId: string): Promise<Result> {
  const admin = await requireAdmin();
  const e = await loadEnrollment(enrollmentId);
  if (!e) return bad();
  const u = await db.query.users.findFirst({ where: eq(users.id, e.userId) });
  if (!u) return bad();
  let tempPassword: string | null = null;
  if (u.mustChangePassword) {
    tempPassword = generateTempPassword();
    const hash = await hashPassword(tempPassword);
    const acc = await db.query.accounts.findFirst({ where: and(eq(accounts.userId, u.id), eq(accounts.providerId, "credential")) });
    if (acc) await db.update(accounts).set({ password: hash, updatedAt: new Date() }).where(eq(accounts.id, acc.id));
    else await db.insert(accounts).values({ userId: u.id, accountId: u.id, providerId: "credential", password: hash });
  }
  const r = await sendAccessEmail({ userId: u.id, courseId: e.courseId, tempPassword });
  await audit({ actorUserId: admin.id, action: "email.resend_access", targetType: "user", targetId: u.id, meta: { courseId: e.courseId, status: r.status, newTempPassword: !!tempPassword } });
  return r.status === "failed" ? bad(he.admin.students.emailFailed) : done(he.admin.students.emailSent);
}

export async function sendMagicLink(userId: string): Promise<Result> {
  const admin = await requireAdmin();
  if (!uuid.safeParse(userId).success) return bad();
  const u = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!u || u.status === "blocked") return bad();
  const ttlDays = await getSetting("magic_link_ttl_days");
  const url = await createMagicLinkUrl(u.email, Math.max(1, ttlDays) * 24 * 3600);
  const r = await sendMagicLinkEmail(u.email, url, u.id);
  await audit({ actorUserId: admin.id, action: "email.magic_link", targetType: "user", targetId: u.id, meta: { status: r.status } });
  return r.status === "failed" ? bad(he.admin.students.emailFailed) : done(he.admin.students.emailSent);
}

export async function sendPasswordReset(userId: string): Promise<Result> {
  const admin = await requireAdmin();
  if (!uuid.safeParse(userId).success) return bad();
  const u = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!u) return bad();
  await getAuth().api.requestPasswordReset({ body: { email: u.email, redirectTo: `${env.appUrl()}/reset-password` } });
  await audit({ actorUserId: admin.id, action: "email.reset_password", targetType: "user", targetId: u.id });
  return done(he.admin.students.emailSent);
}

export async function setEnrollmentStatus(enrollmentId: string, status: "active" | "removed"): Promise<Result> {
  const admin = await requireAdmin();
  const e = await loadEnrollment(enrollmentId);
  if (!e || !["active", "removed"].includes(status)) return bad();
  if (status === "active") await grantAccess(e.userId, e.courseId, e.source);
  else await db.update(enrollments).set({ status: "removed", removedAt: new Date(), updatedAt: new Date() }).where(eq(enrollments.id, e.id));
  await audit({ actorUserId: admin.id, action: status === "active" ? "enrollment.restore" : "enrollment.remove", targetType: "user", targetId: e.userId, meta: { courseId: e.courseId, via: "admin" } });
  return done();
}

/** Block / unblock the whole account. Blocking signs the student out everywhere immediately. */
export async function setUserBlocked(userId: string, blocked: boolean): Promise<Result> {
  const admin = await requireAdmin();
  if (!uuid.safeParse(userId).success || userId === admin.id) return bad();
  await db.update(users).set({ status: blocked ? "blocked" : "active", updatedAt: new Date() }).where(eq(users.id, userId));
  if (blocked) await db.delete(sessions).where(eq(sessions.userId, userId));
  await audit({ actorUserId: admin.id, action: blocked ? "user.block" : "user.unblock", targetType: "user", targetId: userId });
  return done();
}

export async function setExpiry(enrollmentId: string, date: string | null): Promise<Result> {
  const admin = await requireAdmin();
  const e = await loadEnrollment(enrollmentId);
  if (!e) return bad();
  let expiresAt: Date | null = null;
  if (date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return bad();
    expiresAt = new Date(`${date}T23:59:59+02:00`); // end of day, Israel
    if (Number.isNaN(expiresAt.getTime())) return bad();
  }
  await db.update(enrollments).set({ expiresAt, updatedAt: new Date() }).where(eq(enrollments.id, e.id));
  await audit({ actorUserId: admin.id, action: "enrollment.expiry", targetType: "user", targetId: e.userId, meta: { courseId: e.courseId, expiresAt: expiresAt?.toISOString() ?? null } });
  return done();
}
