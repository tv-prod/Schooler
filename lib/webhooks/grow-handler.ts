import "server-only";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { courses, webhookEvents, type WebhookEvent } from "@/db/schema";
import { audit } from "@/lib/audit";
import { safeEqual } from "@/lib/crypto";
import { env } from "@/lib/env";
import { hebrewFirstName } from "@/lib/hebrew-name";
import { rateLimit } from "@/lib/rate-limit";
import { ingestEvent, type IngestOutcome } from "@/lib/webhooks/handler";
import { forwardToZapier, type ForwardPayload } from "@/lib/webhooks/forward";
import { extractWebhookKey, parseGrowBody, parseGrowPayment, redactPayload, type GrowPayment } from "@/lib/webhooks/grow";
import { issueInvoiceForEvent, type InvoiceOutcome } from "@/lib/webhooks/grow-invoice";
import type { NormalizedEvent } from "@/lib/webhooks/normalize";
import { resolveCourse } from "@/lib/webhooks/process";

const MAX_BODY = 64 * 1024;
const PROVIDER = "grow";

export type GrowDeps = {
  rateLimit: (key: string, max: number, windowSeconds: number) => Promise<boolean>;
  onUnauthorized: (meta: Record<string, unknown>) => Promise<void>;
  resolveCourse: (provider: string, productId: string) => Promise<string | null>;
  ingest: (p: NormalizedEvent, raw: Record<string, unknown>) => Promise<IngestOutcome>;
  loadEvent: (id: string) => Promise<WebhookEvent | null>;
  courseTitle: (courseId: string) => Promise<string | null>;
  issueInvoice: (ev: WebhookEvent) => Promise<InvoiceOutcome>;
  forward: (payload: ForwardPayload) => Promise<unknown>;
  /** Buyer's first name in Hebrew (dictionary / LLM / transliteration). Must never throw. */
  hebrewFirstName: (fullName: string) => Promise<string>;
  log: (line: string) => void;
};

export const defaultDeps: GrowDeps = {
  rateLimit,
  onUnauthorized: (meta) => audit({ action: "webhook.unauthorized", targetType: "webhook", meta }),
  resolveCourse,
  ingest: (p, raw) => ingestEvent(p, "purchase", raw),
  loadEvent: async (id) => (await db.query.webhookEvents.findFirst({ where: eq(webhookEvents.id, id) })) ?? null,
  courseTitle: async (id) => (await db.query.courses.findFirst({ where: eq(courses.id, id), columns: { title: true } }))?.title ?? null,
  issueInvoice: issueInvoiceForEvent,
  forward: (payload) => forwardToZapier(payload),
  hebrewFirstName: (fullName) => hebrewFirstName(fullName),
  log: (line) => console.log(line),
};

export type GrowResult = {
  response: NextResponse;
  /** Work to run after the 200 has been sent (Morning invoice + Zapier forward). Use `after()` in the route. */
  background?: () => Promise<void>;
};

const reply = (status: number, body: Record<string, unknown>) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

function ipOf(req: Request) {
  const xff = req.headers.get("x-forwarded-for");
  return (xff ? xff.split(",")[0].trim() : req.headers.get("x-real-ip")) || "unknown";
}

/** Query `token` must equal GROW_WEBHOOK_TOKEN (constant time). Unset env ⇒ always rejected (fail closed). */
export function growTokenOk(given: string | null): boolean {
  const expected = env.growWebhookToken();
  return !!expected && !!given && safeEqual(given, expected);
}

/** If GROW_WEBHOOK_KEY is set and the payload carries a key, they must match. No key in the payload ⇒ accepted. */
export function growKeyOk(payloadKey: string | undefined): boolean {
  const expected = env.growWebhookKey();
  if (!expected || !payloadKey) return true;
  return safeEqual(payloadKey, expected);
}

function toNormalized(pay: GrowPayment, productId: string, firstNameHe: string): NormalizedEvent {
  return {
    event: "purchase",
    provider: PROVIDER,
    transaction_id: pay.transactionId,
    email: pay.email,
    name: pay.name, // original full name: Morning invoices use this, never the Hebrew first name
    first_name_he: firstNameHe || undefined,
    phone: pay.phone,
    product_id: productId,
    amount: pay.amount,
    currency: pay.currency,
  };
}

/** Invoice (once) + Zapier forward for a processed purchase. Never throws. */
export async function runPostSteps(eventId: string, opts: { forward: boolean }, deps: GrowDeps = defaultDeps): Promise<void> {
  try {
    const ev = await deps.loadEvent(eventId);
    if (!ev || ev.status === "failed") return;
    const inv = await deps.issueInvoice(ev);
    if (inv.status === "failed") deps.log(`[grow] invoice failed for event ${ev.id}; access was granted`);
    if (!opts.forward) return;
    const fresh = (await deps.loadEvent(eventId)) ?? ev;
    const p = (fresh.payload ?? {}) as Partial<NormalizedEvent>;
    // Computed once at ingest and stored on the event; older events without it get it computed here.
    const firstNameHe = p.first_name_he || (await deps.hebrewFirstName(p.name ?? "").catch(() => "")) || "";
    await deps.forward({
      provider: "grow",
      name: p.name ?? "",
      first_name_he: firstNameHe,
      email: p.email ?? "",
      phone: p.phone ?? null,
      amount: p.amount ?? null,
      currency: p.currency ?? "ILS",
      transaction_id: p.transaction_id ?? null,
      product: p.product_id ?? "",
      course: fresh.courseId ? await deps.courseTitle(fresh.courseId) : null,
      morning_doc_number: inv.status === "issued" ? inv.number : inv.status === "already" ? inv.number : (fresh.invoiceDocNumber ?? null),
      morning_doc_url: inv.status === "issued" ? (inv.url ?? null) : inv.status === "already" ? inv.url : (fresh.invoiceUrl ?? null),
      morning_status: inv.status,
    });
  } catch (e) {
    console.error("[grow] post-processing error", e instanceof Error ? e.message : e);
  }
}

/**
 * POST /api/webhooks/grow?token=…  – Grow dashboard webhook ("עדכון לאחר ביצוע עסקה").
 * token → rate limit → size → parse → webhook key → ignore non-success → map product → idempotent grant (shared with
 * /api/webhooks/purchase) → 200 quickly; Morning invoice + Zapier forward run afterwards.
 */
export async function handleGrowWebhook(req: Request, deps: GrowDeps = defaultDeps): Promise<GrowResult> {
  const url = new URL(req.url);
  const ip = ipOf(req);
  if (!growTokenOk(url.searchParams.get("token"))) {
    if (!env.growWebhookToken()) console.error("[grow] GROW_WEBHOOK_TOKEN is not configured; rejecting all requests");
    await deps.onUnauthorized({ endpoint: "grow", ip, reason: "token" }).catch(() => {});
    return { response: reply(401, { status: "unauthorized" }) };
  }
  if (!(await deps.rateLimit(`webhook-grow:${ip}`, 60, 60))) return { response: reply(429, { status: "rate_limited" }) };

  const raw = await req.text();
  if (raw.length > MAX_BODY) return { response: reply(413, { status: "too_large" }) };

  const body = parseGrowBody(raw, req.headers.get("content-type"));
  if (!body) {
    deps.log(`[grow] unparseable body (${raw.length} bytes, content-type ${req.headers.get("content-type") ?? "none"})`);
    return { response: reply(400, { status: "invalid", error: "body must be JSON or form-urlencoded" }) };
  }

  if (!growKeyOk(extractWebhookKey(body))) {
    await deps.onUnauthorized({ endpoint: "grow", ip, reason: "webhook key" }).catch(() => {});
    return { response: reply(401, { status: "unauthorized" }) };
  }

  const redacted = redactPayload(body) as Record<string, unknown>;
  deps.log(`[grow] payload ${JSON.stringify(redacted).slice(0, 6000)}`);

  const parsed = parseGrowPayment(body);
  if (parsed.kind === "ignored") {
    deps.log(`[grow] ignored: ${parsed.reason}`);
    return { response: reply(200, { status: "ignored", reason: parsed.reason }) };
  }
  const pay = parsed.payment;

  // Product → course: first candidate (item name, description, page title…) that has a mapping wins.
  let productId = pay.productCandidates[0] ?? "unknown";
  for (const c of pay.productCandidates) {
    if (await deps.resolveCourse(PROVIDER, c)) {
      productId = c;
      break;
    }
  }

  // Once per purchase: stored on the event payload, used by the welcome email and the Zapier forward.
  const firstNameHe = await deps.hebrewFirstName(pay.name).catch(() => "");

  let out: IngestOutcome;
  try {
    out = await deps.ingest(toNormalized(pay, productId, firstNameHe), redacted);
  } catch (e) {
    console.error("[grow] ingest error", e instanceof Error ? e.message : e);
    return { response: reply(500, { status: "failed", error: "internal error" }) };
  }

  if (out.kind === "race") return { response: reply(500, { status: "failed", error: "race" }) };

  if (out.kind === "duplicate") {
    // Same Grow transaction delivered again: never a second grant/mail. If its invoice failed earlier, retry it
    // (the claim in issueInvoiceForEvent guarantees at most one document).
    const retry = out.event.status === "processed" && out.event.invoiceStatus === "failed";
    return { response: reply(200, { status: "duplicate" }), background: retry ? () => runPostSteps(out.event.id, { forward: false }, deps) : undefined };
  }

  const r = out.result;
  if (r.httpStatus === 200 && r.body.status === "processed") {
    return { response: reply(200, r.body), background: () => runPostSteps(out.event.id, { forward: true }, deps) };
  }
  if (r.httpStatus === 500) return { response: reply(500, r.body) };
  // Unmapped product / invalid payload: recorded as a failed event (retry from the admin after fixing the mapping).
  deps.log(`[grow] not processed: ${"error" in r.body ? r.body.error : r.body.status} (event ${out.event.id})`);
  return { response: reply(200, r.body) };
}
