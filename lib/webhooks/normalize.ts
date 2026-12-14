import { createHash } from "node:crypto";
import { z } from "zod";

/**
 * Normalized purchase/refund payload (spec §7.1). Accepts the documented snake_case fields plus a few
 * aliases that Zapier / Green Invoice (Morning) mappings commonly produce.
 */
const ALIASES: Record<string, string[]> = {
  event: ["event", "event_type", "type"],
  provider: ["provider", "source"],
  transaction_id: ["transaction_id", "transactionId", "document_id", "documentId", "payment_id", "order_id", "id"],
  email: ["email", "customer_email", "buyer_email", "client_email", "Email"],
  name: ["name", "customer_name", "full_name", "client_name", "Name"],
  phone: ["phone", "customer_phone", "mobile", "client_phone", "Phone"],
  product_id: ["product_id", "productId", "product", "item_id", "catalog_id", "sku", "product_name", "item_name"],
  amount: ["amount", "total", "price", "sum"],
  currency: ["currency"],
};

function pick(raw: Record<string, unknown>, keys: string[]) {
  for (const k of keys) {
    const v = raw[k];
    if (v !== undefined && v !== null && String(v).trim() !== "") return v;
  }
  return undefined;
}

const str = (max: number) => z.string().trim().min(1).max(max);
export const normalizedSchema = z.object({
  event: z.enum(["purchase", "refund"]).default("purchase"),
  provider: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_-]{1,40}$/)
    .default("zapier"),
  transaction_id: str(200).optional(),
  email: z.string().trim().toLowerCase().email().max(254),
  name: z.string().trim().max(200).optional().default(""),
  /** Hebrew first name for greetings (set by the Grow flow; see lib/hebrew-name.ts). Never used for invoices. */
  first_name_he: z.string().trim().max(40).optional(),
  phone: z.string().trim().max(40).optional(),
  product_id: str(200),
  amount: z.coerce.number().finite().optional(),
  currency: z.string().trim().toUpperCase().max(8).optional(),
});
export type NormalizedEvent = z.infer<typeof normalizedSchema>;

export function normalizePayload(raw: Record<string, unknown>, defaults: { provider?: string; event?: "purchase" | "refund" } = {}) {
  const out: Record<string, unknown> = {};
  for (const [field, keys] of Object.entries(ALIASES)) {
    const v = pick(raw, keys);
    if (v !== undefined) out[field] = typeof v === "number" && field !== "amount" ? String(v) : v;
  }
  if (defaults.provider && out.provider === undefined) out.provider = defaults.provider;
  if (defaults.event) out.event = defaults.event; // the endpoint decides the event type
  if (typeof out.event === "string") out.event = out.event.toLowerCase();
  return normalizedSchema.safeParse(out);
}

/** provider:transaction_id, or a hash of email+product+day when the provider sends no transaction id. */
export function idempotencyKey(e: Pick<NormalizedEvent, "event" | "provider" | "transaction_id" | "email" | "product_id">, now = new Date()) {
  const prefix = e.event === "refund" ? "refund:" : "";
  if (e.transaction_id) return `${prefix}${e.provider}:${e.transaction_id}`;
  const day = now.toISOString().slice(0, 10);
  const h = createHash("sha256").update(`${e.email}|${e.product_id}|${day}`).digest("hex").slice(0, 32);
  return `${prefix}${e.provider}:h:${h}`;
}

/** Parse a JSON or application/x-www-form-urlencoded body into a flat object. */
export function parseBody(raw: string, contentType: string | null): Record<string, unknown> | null {
  const ct = (contentType ?? "").toLowerCase();
  if (ct.includes("application/x-www-form-urlencoded")) {
    return Object.fromEntries(new URLSearchParams(raw));
  }
  try {
    const j = JSON.parse(raw);
    return j && typeof j === "object" && !Array.isArray(j) ? (j as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
