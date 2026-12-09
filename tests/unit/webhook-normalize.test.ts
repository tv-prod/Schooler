import { describe, expect, it } from "vitest";
import { idempotencyKey, normalizePayload, parseBody } from "@/lib/webhooks/normalize";

describe("webhook payload normalization", () => {
  it("accepts the documented fields and lower-cases email", () => {
    const r = normalizePayload({ transaction_id: "T1", email: " Dana@Example.COM ", name: "דנה", product_id: "P1", amount: "290", currency: "ils" }, { event: "purchase" });
    expect(r.success).toBe(true);
    expect(r.data).toMatchObject({ event: "purchase", provider: "zapier", transaction_id: "T1", email: "dana@example.com", product_id: "P1", amount: 290, currency: "ILS" });
  });

  it("maps Green Invoice / Zapier aliases", () => {
    const r = normalizePayload({ documentId: 777, client_email: "a@b.co", client_name: "A", item_name: "קורס וידאו", total: 100 }, { provider: "greeninvoice" });
    expect(r.success).toBe(true);
    expect(r.data).toMatchObject({ provider: "greeninvoice", transaction_id: "777", email: "a@b.co", name: "A", product_id: "קורס וידאו" });
  });

  it("the endpoint decides the event type, not the payload", () => {
    const r = normalizePayload({ event: "purchase", email: "a@b.co", product_id: "P" }, { event: "refund" });
    expect(r.data?.event).toBe("refund");
  });

  it("rejects an invalid email or missing product", () => {
    expect(normalizePayload({ email: "nope", product_id: "P" }).success).toBe(false);
    expect(normalizePayload({ email: "a@b.co" }).success).toBe(false);
  });

  it("rejects an unsafe provider name", () => {
    expect(normalizePayload({ email: "a@b.co", product_id: "P", provider: "../x" }).success).toBe(false);
  });

  it("parses JSON and form-urlencoded bodies", () => {
    expect(parseBody('{"email":"a@b.co"}', "application/json")).toEqual({ email: "a@b.co" });
    expect(parseBody("email=a%40b.co&product_id=P", "application/x-www-form-urlencoded; charset=utf-8")).toEqual({ email: "a@b.co", product_id: "P" });
    expect(parseBody("[1,2]", "application/json")).toBeNull();
    expect(parseBody("{bad", "application/json")).toBeNull();
  });
});

describe("idempotency keys", () => {
  const base = { event: "purchase" as const, provider: "zapier", email: "a@b.co", product_id: "P" };

  it("uses provider:transaction_id", () => {
    expect(idempotencyKey({ ...base, transaction_id: "T1" })).toBe("zapier:T1");
  });

  it("keeps refunds separate from the purchase they refund", () => {
    expect(idempotencyKey({ ...base, event: "refund", transaction_id: "T1" })).toBe("refund:zapier:T1");
  });

  it("falls back to a stable per-day hash without a transaction id", () => {
    const d = new Date("2026-03-01T10:00:00Z");
    const a = idempotencyKey(base, d);
    expect(a).toMatch(/^zapier:h:[0-9a-f]{32}$/);
    expect(idempotencyKey(base, new Date("2026-03-01T23:00:00Z"))).toBe(a);
    expect(idempotencyKey(base, new Date("2026-03-02T01:00:00Z"))).not.toBe(a);
    expect(idempotencyKey({ ...base, product_id: "Q" }, d)).not.toBe(a);
  });
});
