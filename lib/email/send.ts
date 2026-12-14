import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { render } from "@react-email/render";
import { and, eq, isNull } from "drizzle-orm";
import type { ReactElement } from "react";
import { Resend } from "resend";
import { db } from "@/db";
import { courses, emailLog, emailTemplates, users } from "@/db/schema";
import AccessEmail from "@/emails/access-email";
import ActionEmail from "@/emails/action-email";
import { env } from "@/lib/env";
import { he } from "@/lib/i18n/he";
import { createMagicLinkUrl } from "@/lib/magic-link";
import { getSetting } from "@/lib/settings";
import { fillSubject, renderTemplate } from "./merge";

export type SendResult = { ok: boolean; logId: string; status: "sent" | "failed" | "skipped"; error?: string };

/**
 * Sends (or, in "file" mode, writes to .outbox/) and logs to email_log.
 * Never logs the email body (it can contain a temporary password).
 */
export async function sendEmail(opts: {
  to: string;
  subject: string;
  template: string;
  element: ReactElement;
  userId?: string | null;
  courseId?: string | null;
}): Promise<SendResult> {
  const [row] = await db
    .insert(emailLog)
    .values({ to: opts.to, subject: opts.subject, template: opts.template, userId: opts.userId ?? null, courseId: opts.courseId ?? null, status: "queued" })
    .returning({ id: emailLog.id });
  try {
    const html = await render(opts.element);
    const text = await render(opts.element, { plainText: true });
    const transport = env.emailTransport();
    if (transport === "file") {
      const dir = process.env.VERCEL ? path.join(os.tmpdir(), "outbox") : path.join(process.cwd(), ".outbox");
      await mkdir(dir, { recursive: true });
      const file = `${Date.now()}-${opts.template}-${row.id}.json`;
      await writeFile(path.join(dir, file), JSON.stringify({ to: opts.to, subject: opts.subject, template: opts.template, html, text, logId: row.id }, null, 2));
      await db.update(emailLog).set({ status: "skipped", providerMessageId: `outbox:${file}`, error: null, sentAt: new Date() }).where(eq(emailLog.id, row.id));
      return { ok: true, logId: row.id, status: "skipped" };
    }
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { data, error } = await resend.emails.send({ from: env.emailFrom(), to: opts.to, subject: opts.subject, html, text });
    if (error) throw new Error(`${error.name}: ${error.message}`);
    await db.update(emailLog).set({ status: "sent", providerMessageId: data?.id ?? null, sentAt: new Date(), error: null }).where(eq(emailLog.id, row.id));
    return { ok: true, logId: row.id, status: "sent" };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db.update(emailLog).set({ status: "failed", error: message.slice(0, 500) }).where(eq(emailLog.id, row.id));
    console.error("[email] send failed", opts.template, message);
    return { ok: false, logId: row.id, status: "failed", error: message };
  }
}

export async function getAccessTemplate(courseId: string | null) {
  if (courseId) {
    const t = await db.query.emailTemplates.findFirst({ where: and(eq(emailTemplates.courseId, courseId), eq(emailTemplates.key, "access")) });
    if (t) return { subject: t.subject, body: t.body, source: "course" as const };
  }
  const g = await db.query.emailTemplates.findFirst({ where: and(isNull(emailTemplates.courseId), eq(emailTemplates.key, "access")) });
  if (g) return { subject: g.subject, body: g.body, source: "global" as const };
  return { subject: he.email.accessSubject, body: he.email.accessBody, source: "default" as const };
}

/**
 * Access-details email after purchase / manual enrollment / resend.
 * `greetingName` (e.g. the buyer's Hebrew first name) replaces the stored user name in {{שם}}.
 */
export async function sendAccessEmail(opts: { userId: string; courseId: string; tempPassword: string | null; to?: string; greetingName?: string }) {
  const user = await db.query.users.findFirst({ where: eq(users.id, opts.userId) });
  const course = await db.query.courses.findFirst({ where: eq(courses.id, opts.courseId) });
  if (!user || !course) throw new Error("user or course not found");
  const ttlDays = await getSetting("magic_link_ttl_days");
  const link = await createMagicLinkUrl(user.email, Math.max(1, ttlDays) * 24 * 3600, `/learn/${course.slug}`);
  const tpl = await getAccessTemplate(course.id);
  const vars = { course: course.title, link, email: user.email, password: opts.tempPassword, name: opts.greetingName?.trim() || user.name || "" };
  const blocks = renderTemplate(tpl.body, vars, { quickLogin: he.email.quickLogin, passwordUnchanged: he.email.passwordUnchanged });
  const subject = fillSubject(tpl.subject, vars);
  return sendEmail({
    to: opts.to ?? user.email,
    subject,
    template: "access",
    element: AccessEmail({ preview: subject, blocks }),
    userId: user.id,
    courseId: course.id,
  });
}

export async function sendMagicLinkEmail(email: string, url: string, userId?: string) {
  return sendEmail({
    to: email,
    subject: he.email.magicSubject,
    template: "magic_link",
    element: ActionEmail({ heading: he.email.magicHeading, body: he.email.magicBody, button: { label: he.email.magicButton, url }, note: he.email.ignoreIfNotYou }),
    userId,
  });
}

export async function sendResetPasswordEmail(email: string, url: string, userId?: string) {
  return sendEmail({
    to: email,
    subject: he.email.resetSubject,
    template: "reset_password",
    element: ActionEmail({ heading: he.email.resetHeading, body: he.email.resetBody, button: { label: he.email.resetButton, url } }),
    userId,
  });
}

export async function sendIpAlertEmail(to: string, userId: string, count: number, limit: number) {
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  return sendEmail({
    to,
    subject: he.email.ipAlertSubject,
    template: "ip_alert",
    element: ActionEmail({
      heading: he.email.ipAlertSubject,
      body: `${user?.name || ""} (${user?.email}) נכנס/ה מ-${count} כתובות IP שונות ב-30 הימים האחרונים (המגבלה: ${limit}).`,
      button: { label: "לצפייה במכשירים", url: `${env.appUrl()}/admin/devices?user=${userId}` },
    }),
  });
}
