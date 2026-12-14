import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { webhookEvents, type WebhookEvent } from "@/db/schema";
import { env } from "@/lib/env";
import { issueTaxInvoiceReceipt } from "@/lib/morning";
import { normalizedSchema } from "@/lib/webhooks/normalize";
import { parseGrowPayment } from "@/lib/webhooks/grow";

export type InvoiceOutcome =
  | { status: "issued"; number: string; url?: string; id: string }
  | { status: "already"; number: string | null; url: string | null }
  | { status: "failed"; error: string }
  | { status: "skipped"; reason: string }
  | { status: "busy" };

/**
 * Issue (at most once) the Morning tax invoice-receipt for a processed Grow purchase.
 * Idempotency: an atomic claim (invoice_status null|failed|skipped → issuing) means concurrent or repeated calls
 * can never issue twice; the document id/number are stored on the purchase row. A row stuck in "issuing"
 * (process killed mid-call) is NOT retried automatically – check Morning first, then reset it by hand.
 * Failures are recorded (invoice_status=failed, invoice_error, webhook_events.error) and never thrown.
 */
export async function issueInvoiceForEvent(ev: WebhookEvent): Promise<InvoiceOutcome> {
  const cfg = env.morning();
  if (!cfg.enabled) return { status: "skipped", reason: "MORNING_INVOICE_ENABLED is not true" };
  if (!cfg.keyId || !cfg.keySecret) return { status: "skipped", reason: "Morning API key missing" };

  const [claimed] = await db
    .update(webhookEvents)
    .set({ invoiceStatus: "issuing", invoiceAttempts: sql`${webhookEvents.invoiceAttempts} + 1`, invoiceError: null, updatedAt: new Date() })
    .where(sql`${webhookEvents.id} = ${ev.id} and (${webhookEvents.invoiceStatus} is null or ${webhookEvents.invoiceStatus} in ('failed','skipped'))`)
    .returning();
  if (!claimed) {
    const cur = await db.query.webhookEvents.findFirst({ where: eq(webhookEvents.id, ev.id) });
    return cur?.invoiceStatus === "issued" ? { status: "already", number: cur.invoiceDocNumber, url: cur.invoiceUrl } : { status: "busy" };
  }

  try {
    const p = normalizedSchema.parse(ev.payload);
    if (!p.amount || p.amount <= 0) throw new Error("payment amount missing");
    const raw = ev.rawPayload ? parseGrowPayment(ev.rawPayload) : null;
    const doc = await issueTaxInvoiceReceipt({
      transactionId: p.transaction_id,
      name: p.name,
      email: p.email,
      phone: p.phone,
      amount: p.amount,
      itemName: p.product_id,
      transactionTypeId: raw?.kind === "payment" ? raw.payment.transactionTypeId : undefined,
    });
    await db
      .update(webhookEvents)
      .set({ invoiceStatus: "issued", invoiceDocId: doc.id, invoiceDocNumber: doc.number, invoiceUrl: doc.url ?? null, invoiceError: null, updatedAt: new Date() })
      .where(eq(webhookEvents.id, ev.id));
    console.log(`[grow] Morning document issued: number ${doc.number} for event ${ev.id}`);
    return { status: "issued", number: doc.number, url: doc.url, id: doc.id };
  } catch (e) {
    const error = (e instanceof Error ? e.message : "unknown error").slice(0, 500);
    console.error(`[grow] Morning invoice FAILED for event ${ev.id} (access was granted; reissue manually): ${error}`);
    await db
      .update(webhookEvents)
      .set({ invoiceStatus: "failed", invoiceError: error, error: `invoice failed: ${error}`.slice(0, 500), updatedAt: new Date() })
      .where(eq(webhookEvents.id, ev.id));
    return { status: "failed", error };
  }
}
