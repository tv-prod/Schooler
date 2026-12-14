import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { courses, productMappings, users, webhookEvents, type WebhookEvent } from "@/db/schema";
import { env } from "@/lib/env";
import { audit } from "@/lib/audit";
import { sendAccessEmail } from "@/lib/email/send";
import { ensureUser, grantAccess, removeAccess } from "@/lib/enroll";
import { normalizedSchema, type NormalizedEvent } from "@/lib/webhooks/normalize";

export type ProcessResult =
  | { httpStatus: 200; body: { status: "processed"; user_created: boolean; email: "sent" | "skipped" | "failed" } }
  | { httpStatus: 200; body: { status: "ignored"; reason: string } }
  | { httpStatus: 422; body: { status: "failed"; error: string } }
  | { httpStatus: 500; body: { status: "failed"; error: string } };

export async function resolveCourse(provider: string, productId: string) {
  const exact = await db.query.productMappings.findFirst({ where: and(eq(productMappings.provider, provider), eq(productMappings.externalProductId, productId)) });
  if (exact) return exact.courseId;
  // Fallback: the same product id mapped under exactly one other provider (e.g. Zapier vs greeninvoice).
  const any = await db.select().from(productMappings).where(eq(productMappings.externalProductId, productId)).limit(2);
  if (any.length === 1) return any[0].courseId;
  // Optional env fallback: GROW_COURSE_MAP = {"<product name or id>": "<course slug>"}.
  const slug = env.growCourseMap()[productId];
  if (slug) {
    const c = await db.query.courses.findFirst({ where: eq(courses.slug, slug), columns: { id: true } });
    if (c) return c.id;
  }
  return null;
}

async function fail(ev: WebhookEvent, error: string, httpStatus: 422 | 500): Promise<ProcessResult> {
  await db.update(webhookEvents).set({ status: "failed", error, updatedAt: new Date() }).where(eq(webhookEvents.id, ev.id));
  await audit({ action: "webhook.failed", targetType: "webhook_event", targetId: ev.id, meta: { error } });
  return { httpStatus, body: { status: "failed", error } };
}

/** Steps 3–7 of spec §7.1. Used by the endpoint and by the admin "retry" button. */
export async function processEvent(ev: WebhookEvent, actorUserId: string | null = null): Promise<ProcessResult> {
  const parsed = normalizedSchema.safeParse(ev.payload);
  if (!parsed.success) return fail(ev, "invalid payload", 422);
  const p: NormalizedEvent = parsed.data;
  try {
    if (ev.eventType === "refund") return await processRefund(ev, p, actorUserId);
    const courseId = await resolveCourse(p.provider, p.product_id);
    if (!courseId) return fail(ev, "unmapped product", 422);

    const { user, created, tempPassword } = await ensureUser({ email: p.email, name: p.name, phone: p.phone });
    await grantAccess(user.id, courseId, "webhook");

    // Email failure never rolls back access; it is logged in email_log and can be resent from the admin.
    let email: "sent" | "skipped" | "failed" = "failed";
    try {
      const r = await sendAccessEmail({ userId: user.id, courseId, tempPassword, greetingName: p.first_name_he });
      email = r.status === "sent" ? "sent" : r.status === "skipped" ? "skipped" : "failed";
    } catch (e) {
      console.error("[webhook] access email failed", e);
    }

    await db
      .update(webhookEvents)
      .set({ status: "processed", error: email === "failed" ? "email failed" : null, userId: user.id, courseId, processedAt: new Date(), updatedAt: new Date() })
      .where(eq(webhookEvents.id, ev.id));
    await audit({ actorUserId, action: "enrollment.grant", targetType: "user", targetId: user.id, meta: { courseId, via: "webhook", event: ev.id, userCreated: created, email } });
    return { httpStatus: 200, body: { status: "processed", user_created: created, email } };
  } catch (e) {
    console.error("[webhook] processing error", e);
    return fail(ev, "internal error", 500);
  }
}

async function processRefund(ev: WebhookEvent, p: NormalizedEvent, actorUserId: string | null): Promise<ProcessResult> {
  // Prefer the original purchase (same provider + transaction id); otherwise email + product mapping.
  let userId: string | null = null;
  let courseId: string | null = null;
  if (p.transaction_id) {
    const orig = await db.query.webhookEvents.findFirst({
      where: and(eq(webhookEvents.idempotencyKey, `${p.provider}:${p.transaction_id}`), eq(webhookEvents.eventType, "purchase")),
      orderBy: desc(webhookEvents.createdAt),
    });
    if (orig?.userId && orig.courseId) {
      userId = orig.userId;
      courseId = orig.courseId;
    }
  }
  if (!userId || !courseId) {
    courseId = await resolveCourse(p.provider, p.product_id);
    if (!courseId) return fail(ev, "unmapped product", 422);
    const u = await db.query.users.findFirst({ where: eq(users.email, p.email), columns: { id: true } });
    userId = u?.id ?? null;
  }
  const removed = userId ? await removeAccess(userId, courseId) : false;
  await db
    .update(webhookEvents)
    .set({ status: removed ? "processed" : "ignored", error: removed ? null : "no matching enrollment", userId, courseId, processedAt: new Date(), updatedAt: new Date() })
    .where(eq(webhookEvents.id, ev.id));
  if (!removed) return { httpStatus: 200, body: { status: "ignored", reason: "no matching enrollment" } };
  await audit({ actorUserId, action: "enrollment.remove", targetType: "user", targetId: userId, meta: { courseId, via: "refund", event: ev.id } });
  return { httpStatus: 200, body: { status: "processed", user_created: false, email: "skipped" } };
}
