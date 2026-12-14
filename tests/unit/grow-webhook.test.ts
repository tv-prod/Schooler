import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseGrowBody, parseGrowPayment, redactPayload, extractWebhookKey } from "@/lib/webhooks/grow";
import { growKeyOk, growTokenOk, handleGrowWebhook, runPostSteps, type GrowDeps } from "@/lib/webhooks/grow-handler";
import type { IngestOutcome } from "@/lib/webhooks/handler";
import { hebrewFirstName } from "@/lib/hebrew-name";
import type { WebhookEvent } from "@/db/schema";
import type { NormalizedEvent } from "@/lib/webhooks/normalize";

const PRODUCT = "הדרכה דיגיטלית - ההוק לשיווק!";

/** Documented Payment Links (new system) payload, with a single product. */
const linkPayload = (over: Record<string, unknown> = {}) => ({
  err: "",
  status: "1",
  data: {
    asmachta: "12345",
    cardSuffix: "1234",
    cardType: "Local",
    cardBrand: "Visa",
    cardExp: "1127",
    status: "שולם",
    statusCode: "2",
    transactionTypeId: "1",
    paymentType: "2",
    sum: "290",
    description: PRODUCT,
    fullName: "דנה כהן",
    payerPhone: "050-123-4567",
    payerEmail: "Dana@Example.com",
    transactionId: "1234567",
    transactionToken: "tok-secret-1",
    processToken: "tok-secret-2",
    productData: [{ product_id: "0", name: PRODUCT, vat: "1", quantity: "1", price: "290" }],
    ...over,
  },
});

describe("parseGrowPayment", () => {
  it("reads the documented Payment Links payload", () => {
    const r = parseGrowPayment(linkPayload());
    expect(r.kind).toBe("payment");
    if (r.kind !== "payment") return;
    expect(r.payment).toMatchObject({ transactionId: "1234567", name: "דנה כהן", email: "dana@example.com", phone: "0501234567", amount: 290, currency: "ILS", transactionTypeId: 1 });
    expect(r.payment.productCandidates[0]).toBe(PRODUCT);
  });

  it("reads the flat API / legacy shape (transactionCode, paymentSum, paymentDesc)", () => {
    const r = parseGrowPayment({ webhookKey: "K", transactionCode: "ABCD1234", transactionType: "אשראי", paymentSum: 290.0, paymentDesc: PRODUCT, fullName: "A B", payerPhone: "0500000000", payerEmail: "a@b.co", cardSuffix: "1234", paymentSource: "עמוד מכירה" });
    expect(r).toMatchObject({ kind: "payment", payment: { transactionId: "ABCD1234", amount: 290, email: "a@b.co", webhookKey: "K" } });
    if (r.kind === "payment") expect(r.payment.productCandidates).toContain(PRODUCT);
  });

  it("ignores failed / non-paid / error payloads", () => {
    expect(parseGrowPayment(linkPayload({ statusCode: "3", status: "נכשל" })).kind).toBe("ignored");
    expect(parseGrowPayment({ ...linkPayload(), status: "0" }).kind).toBe("ignored");
    expect(parseGrowPayment({ ...linkPayload(), err: "boom" }).kind).toBe("ignored");
    expect(parseGrowPayment(linkPayload({ sum: "0" })).kind).toBe("ignored");
    expect(parseGrowPayment({ hello: "world" }).kind).toBe("ignored");
  });

  it("tolerates a JSON string in `data` and form-style bracket keys", () => {
    const asString = { ...linkPayload(), data: JSON.stringify(linkPayload().data) };
    expect(parseGrowPayment(asString).kind).toBe("payment");
    const form = parseGrowBody("err=&status=1&data[transactionId]=77&data[statusCode]=2&data[sum]=290&data[fullName]=Dana+K&data[payerEmail]=d%40x.co&data[description]=P", "application/x-www-form-urlencoded");
    const r = parseGrowPayment(form!);
    expect(r).toMatchObject({ kind: "payment", payment: { transactionId: "77", amount: 290, email: "d@x.co", name: "Dana K" } });
  });

  it("parses JSON regardless of content-type, and rejects junk", () => {
    expect(parseGrowBody(JSON.stringify({ a: 1 }), "text/plain")).toEqual({ a: 1 });
    expect(parseGrowBody("", "application/json")).toBeNull();
    expect(parseGrowBody("not a payload", null)).toBeNull();
  });

  it("finds the webhook key at the root or inside data", () => {
    expect(extractWebhookKey({ webhookKey: "A" })).toBe("A");
    expect(extractWebhookKey({ data: { webhook_key: "B" } })).toBe("B");
    expect(extractWebhookKey(linkPayload())).toBeUndefined();
  });
});

describe("redactPayload", () => {
  it("removes card data, tokens and keys but keeps the useful fields", () => {
    const r = JSON.stringify(redactPayload({ ...linkPayload(), webhookKey: "KEY123" }));
    for (const secret of ["1234\"", "1127", "tok-secret-1", "tok-secret-2", "KEY123", "12345\""]) expect(r).not.toContain(secret);
    expect(r).toContain("Visa");
    expect(r).toContain("1234567"); // transaction id stays
    expect(r).toContain("שולם");
  });
});

const ENV = { GROW_WEBHOOK_TOKEN: "tok-ok", GROW_WEBHOOK_KEY: "", MORNING_INVOICE_ENABLED: "" };
let saved: NodeJS.ProcessEnv;
beforeEach(() => {
  saved = { ...process.env };
  Object.assign(process.env, ENV);
});
afterEach(() => {
  process.env = saved;
});

describe("auth helpers", () => {
  it("token must match (fail closed when unset)", () => {
    expect(growTokenOk("tok-ok")).toBe(true);
    expect(growTokenOk("tok-no")).toBe(false);
    expect(growTokenOk(null)).toBe(false);
    process.env.GROW_WEBHOOK_TOKEN = "";
    expect(growTokenOk("")).toBe(false);
  });
  it("webhook key is checked only when both sides have one", () => {
    expect(growKeyOk("anything")).toBe(true); // env not set
    process.env.GROW_WEBHOOK_KEY = "K1";
    expect(growKeyOk(undefined)).toBe(true); // payload carries none
    expect(growKeyOk("K1")).toBe(true);
    expect(growKeyOk("K2")).toBe(false);
  });
});

function fakeEvent(p: NormalizedEvent, over: Partial<WebhookEvent> = {}): WebhookEvent {
  return { id: `ev-${p.transaction_id}`, provider: p.provider, eventType: "purchase", externalId: p.transaction_id ?? null, idempotencyKey: `grow:${p.transaction_id}`, email: p.email, externalProductId: p.product_id, courseId: null, userId: null, payload: p as unknown as Record<string, unknown>, status: "received", error: null, attempts: 1, rawPayload: null, invoiceStatus: null, invoiceDocId: null, invoiceDocNumber: null, invoiceUrl: null, invoiceError: null, invoiceAttempts: 0, processedAt: null, createdAt: new Date(), updatedAt: new Date(), ...over } as WebhookEvent;
}

/** In-memory stand-in for ingestEvent: unique `provider:transaction_id`, like the real unique index. */
function makeDeps(opts: { mapped?: boolean; invoice?: GrowDeps["issueInvoice"] } = {}) {
  const store = new Map<string, WebhookEvent>();
  const calls = { ingest: 0, grants: 0, invoice: 0, forward: [] as unknown[], unauthorized: 0, logs: [] as string[] };
  const mapped = opts.mapped ?? true;
  const deps: GrowDeps = {
    rateLimit: async () => true,
    onUnauthorized: async () => void calls.unauthorized++,
    resolveCourse: async (_p, id) => (mapped && id === PRODUCT ? "course-1" : null),
    ingest: async (p, raw): Promise<IngestOutcome> => {
      calls.ingest++;
      const key = `grow:${p.transaction_id}`;
      const existing = store.get(key);
      if (existing) return { kind: "duplicate", event: existing };
      const ev = fakeEvent(p, { rawPayload: raw });
      store.set(key, ev);
      if (!mapped || p.product_id !== PRODUCT) {
        ev.status = "failed";
        return { kind: "processed", event: ev, result: { httpStatus: 422, body: { status: "failed", error: "unmapped product" } } };
      }
      calls.grants++;
      ev.status = "processed";
      ev.courseId = "course-1";
      return { kind: "processed", event: ev, result: { httpStatus: 200, body: { status: "processed", user_created: true, email: "sent" } } };
    },
    loadEvent: async (id) => [...store.values()].find((e) => e.id === id) ?? null,
    courseTitle: async () => "ההוק לשיווק",
    issueInvoice:
      opts.invoice ??
      (async (ev) => {
        calls.invoice++;
        ev.invoiceStatus = "issued";
        ev.invoiceDocNumber = "60601";
        return { status: "issued", number: "60601", url: "https://morning.test/doc", id: "doc-1" };
      }),
    forward: async (p) => void calls.forward.push(p),
    hebrewFirstName: (n) => hebrewFirstName(n, { llm: null }),
    log: (l) => void calls.logs.push(l),
  };
  return { deps, calls, store };
}

const post = (body: unknown, query = "?token=tok-ok", headers: Record<string, string> = { "content-type": "application/json" }) =>
  new Request(`https://learn.tvprod.co.il/api/webhooks/grow${query}`, { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) });

describe("handleGrowWebhook", () => {
  it("rejects a missing or wrong token with 401 and does nothing", async () => {
    const { deps, calls } = makeDeps();
    expect((await handleGrowWebhook(post(linkPayload(), ""), deps)).response.status).toBe(401);
    expect((await handleGrowWebhook(post(linkPayload(), "?token=nope"), deps)).response.status).toBe(401);
    expect(calls.ingest).toBe(0);
    expect(calls.unauthorized).toBe(2);
  });

  it("rejects a mismatching webhook key when GROW_WEBHOOK_KEY is set", async () => {
    process.env.GROW_WEBHOOK_KEY = "K1";
    const { deps, calls } = makeDeps();
    const bad = { ...linkPayload(), webhookKey: "WRONG" };
    expect((await handleGrowWebhook(post(bad), deps)).response.status).toBe(401);
    const ok = await handleGrowWebhook(post({ ...linkPayload(), webhookKey: "K1" }), deps);
    expect(ok.response.status).toBe(200);
    expect(calls.grants).toBe(1);
  });

  it("ignores unsuccessful payments with 200 and does not grant", async () => {
    const { deps, calls } = makeDeps();
    const r = await handleGrowWebhook(post(linkPayload({ statusCode: "3", status: "נכשל" })), deps);
    expect(r.response.status).toBe(200);
    expect(await r.response.json()).toMatchObject({ status: "ignored" });
    expect(calls.ingest).toBe(0);
    expect(r.background).toBeUndefined();
  });

  it("grants access, then issues the invoice and forwards to Zapier in the background", async () => {
    const { deps, calls } = makeDeps();
    const r = await handleGrowWebhook(post(linkPayload()), deps);
    expect(r.response.status).toBe(200);
    expect(await r.response.json()).toMatchObject({ status: "processed" });
    expect(calls.invoice).toBe(0); // not before the response
    await r.background!();
    expect(calls.invoice).toBe(1);
    expect(calls.forward).toHaveLength(1);
    expect(calls.forward[0]).toMatchObject({ provider: "grow", name: "דנה כהן", first_name_he: "דנה", email: "dana@example.com", phone: "0501234567", amount: 290, transaction_id: "1234567", product: PRODUCT, course: "ההוק לשיווק", morning_doc_number: "60601", morning_status: "issued" });
  });

  it("an English (Apple Pay) name gets a Hebrew first name for greetings, but keeps the original name for invoices", async () => {
    const { deps, calls, store } = makeDeps();
    const r = await handleGrowWebhook(post(linkPayload({ fullName: "Gal Oren", transactionTypeId: "13" })), deps);
    expect(r.response.status).toBe(200);
    const ev = store.get("grow:1234567")!;
    expect(ev.payload).toMatchObject({ name: "Gal Oren", first_name_he: "גל" }); // email greeting reads first_name_he
    await r.background!();
    expect(calls.forward[0]).toMatchObject({ name: "Gal Oren", first_name_he: "גל" });
  });

  it("a failing Hebrew-name lookup never blocks the purchase", async () => {
    const { deps, calls } = makeDeps();
    deps.hebrewFirstName = async () => {
      throw new Error("boom");
    };
    const r = await handleGrowWebhook(post(linkPayload({ fullName: "Gal Oren" })), deps);
    expect(r.response.status).toBe(200);
    await r.background!();
    expect(calls.grants).toBe(1);
    expect(calls.forward[0]).toMatchObject({ name: "Gal Oren", first_name_he: "" });
  });

  it("logs the raw payload without card data or tokens", async () => {
    const { deps, calls } = makeDeps();
    await handleGrowWebhook(post({ ...linkPayload(), webhookKey: "KEY123" }), deps);
    const line = calls.logs.find((l) => l.startsWith("[grow] payload"))!;
    expect(line).toContain("1234567");
    for (const secret of ["tok-secret-1", "1127", "KEY123", "tok-ok"]) expect(line).not.toContain(secret);
  });

  it("is idempotent: a re-delivered transaction neither grants nor invoices nor forwards twice", async () => {
    const { deps, calls } = makeDeps();
    const first = await handleGrowWebhook(post(linkPayload()), deps);
    await first.background!();
    const second = await handleGrowWebhook(post(linkPayload()), deps);
    expect(await second.response.json()).toEqual({ status: "duplicate" });
    expect(second.background).toBeUndefined();
    expect(calls.grants).toBe(1);
    expect(calls.invoice).toBe(1);
    expect(calls.forward).toHaveLength(1);
  });

  it("a duplicate whose invoice failed earlier retries only the invoice", async () => {
    const { deps, calls, store } = makeDeps();
    const first = await handleGrowWebhook(post(linkPayload()), deps);
    await first.background!();
    const ev = store.get("grow:1234567")!;
    ev.invoiceStatus = "failed";
    const second = await handleGrowWebhook(post(linkPayload()), deps);
    expect(second.background).toBeDefined();
    await second.background!();
    expect(calls.invoice).toBe(2);
    expect(calls.forward).toHaveLength(1); // no second Zapier message
  });

  it("an invoice failure never blocks access and still returns 200", async () => {
    const { deps, calls } = makeDeps({ invoice: async () => ({ status: "failed", error: "Morning down" }) });
    const r = await handleGrowWebhook(post(linkPayload()), deps);
    expect(r.response.status).toBe(200);
    await r.background!();
    expect(calls.grants).toBe(1);
    expect(calls.forward[0]).toMatchObject({ morning_status: "failed" });
    expect(calls.logs.some((l) => l.includes("invoice failed"))).toBe(true);
  });

  it("an unmapped product is recorded, answered 200 and not invoiced", async () => {
    const { deps, calls } = makeDeps({ mapped: false });
    const r = await handleGrowWebhook(post(linkPayload()), deps);
    expect(r.response.status).toBe(200);
    expect(await r.response.json()).toMatchObject({ status: "failed", error: "unmapped product" });
    expect(r.background).toBeUndefined();
    expect(calls.invoice).toBe(0);
  });

  it("accepts form-encoded bodies and malformed bodies get 400", async () => {
    const { deps, calls } = makeDeps();
    const form = `err=&status=1&data[transactionId]=9&data[statusCode]=2&data[sum]=290&data[fullName]=A+B&data[payerEmail]=a%40b.co&data[description]=${encodeURIComponent(PRODUCT)}`;
    const r = await handleGrowWebhook(post(form, "?token=tok-ok", { "content-type": "application/x-www-form-urlencoded" }), deps);
    expect(r.response.status).toBe(200);
    expect(calls.grants).toBe(1);
    expect((await handleGrowWebhook(post("garbage"), deps)).response.status).toBe(400);
  });

  it("runPostSteps does nothing for a failed event", async () => {
    const { deps, calls, store } = makeDeps({ mapped: false });
    await handleGrowWebhook(post(linkPayload()), deps);
    await runPostSteps(store.get("grow:1234567")!.id, { forward: true }, deps);
    expect(calls.invoice).toBe(0);
    expect(calls.forward).toHaveLength(0);
  });
});
