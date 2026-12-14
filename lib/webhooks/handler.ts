import "server-only";
import { eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { webhookEvents, type WebhookEvent } from "@/db/schema";
import { audit } from "@/lib/audit";
import { safeEqual, verifyHmacSignature } from "@/lib/crypto";
import { env } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";
import { idempotencyKey, normalizePayload, parseBody, type NormalizedEvent } from "@/lib/webhooks/normalize";
import { processEvent, type ProcessResult } from "@/lib/webhooks/process";

const MAX_BODY = 64 * 1024;

function json(status: number, body: Record<string, unknown>) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function ipOf(req: Request) {
  const xff = req.headers.get("x-forwarded-for");
  return (xff ? xff.split(",")[0].trim() : req.headers.get("x-real-ip")) || "unknown";
}

/**
 * Shared handler for POST /api/webhooks/purchase and /refund (spec §7.1).
 * Order: rate limit → auth (X-Webhook-Secret, constant time; or a valid X-Signature HMAC) →
 * parse JSON / form → zod → idempotency (unique key) → process.
 */
export async function handleWebhook(req: Request, eventType: "purchase" | "refund") {
  const ip = ipOf(req);
  if (!(await rateLimit(`webhook:${ip}`, 60, 60))) return json(429, { status: "rate_limited" });

  const raw = await req.text();
  if (raw.length > MAX_BODY) return json(413, { status: "too_large" });

  const secret = env.webhookSecret();
  const hmacSecret = env.webhookHmacSecret();
  const headerOk = !!secret && safeEqual(req.headers.get("x-webhook-secret") ?? "", secret);
  const sigOk = !!hmacSecret && verifyHmacSignature(hmacSecret, raw, req.headers.get("x-signature"));
  if (!headerOk && !sigOk) {
    await audit({ action: "webhook.unauthorized", targetType: "webhook", meta: { endpoint: eventType, ip } });
    return json(401, { status: "unauthorized" });
  }

  const body = parseBody(raw, req.headers.get("content-type"));
  if (!body) return json(400, { status: "invalid", error: "body must be JSON or form-urlencoded" });
  const url = new URL(req.url);
  const parsed = normalizePayload(body, { provider: url.searchParams.get("provider") ?? undefined, event: eventType });
  if (!parsed.success) {
    return json(400, { status: "invalid", error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
  }
  const out = await ingestEvent(parsed.data, eventType);
  if (out.kind === "duplicate") return json(200, { status: "duplicate" });
  if (out.kind === "race") return json(500, { status: "failed", error: "race" });
  return json(out.result.httpStatus, out.result.body);
}

export type IngestOutcome =
  | { kind: "duplicate"; event: WebhookEvent }
  | { kind: "race" }
  | { kind: "processed"; event: WebhookEvent; result: ProcessResult };

/**
 * Insert-first idempotency + processing, shared by /purchase, /refund and /grow.
 * The unique index on idempotency_key (`provider:transaction_id`) makes concurrent deliveries safe; a duplicate
 * never grants access or sends mail twice, while a previously *failed* event is re-tried.
 * `rawPayload` is the (already redacted) provider payload stored for debugging.
 */
export async function ingestEvent(p: NormalizedEvent, eventType: "purchase" | "refund", rawPayload?: Record<string, unknown>): Promise<IngestOutcome> {
  const key = idempotencyKey(p);

  // Insert-first idempotency: the unique index makes concurrent deliveries safe.
  const [created] = await db
    .insert(webhookEvents)
    .values({
      provider: p.provider,
      eventType,
      externalId: p.transaction_id ?? null,
      idempotencyKey: key,
      email: p.email,
      externalProductId: p.product_id,
      payload: p as unknown as Record<string, unknown>,
      rawPayload: rawPayload ?? null,
      status: "received",
    })
    .onConflictDoNothing({ target: webhookEvents.idempotencyKey })
    .returning();

  let ev = created;
  if (!ev) {
    const existing = await db.query.webhookEvents.findFirst({ where: eq(webhookEvents.idempotencyKey, key) });
    if (!existing) return { kind: "race" };
    // Already handled (or in flight) → duplicate, no second email. A previously failed event is re-tried.
    if (existing.status !== "failed") {
      await db.update(webhookEvents).set({ attempts: sql`${webhookEvents.attempts} + 1`, updatedAt: new Date() }).where(eq(webhookEvents.id, existing.id));
      return { kind: "duplicate", event: existing };
    }
    const [claimed] = await db
      .update(webhookEvents)
      .set({ status: "received", attempts: sql`${webhookEvents.attempts} + 1`, payload: p as unknown as Record<string, unknown>, error: null, updatedAt: new Date() })
      .where(sql`${webhookEvents.id} = ${existing.id} and ${webhookEvents.status} = 'failed'`)
      .returning();
    if (!claimed) return { kind: "duplicate", event: existing };
    ev = claimed;
  }

  const result = await processEvent(ev);
  return { kind: "processed", event: ev, result };
}
