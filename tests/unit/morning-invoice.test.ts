import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildInvoiceBody, getMorningToken, issueTaxInvoiceReceipt, resetMorningTokenCache } from "@/lib/morning";
import { forwardToZapier } from "@/lib/webhooks/forward";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
type Call = { url: string; method: string; headers: Record<string, string>; body: Record<string, unknown> | null };

function fakeMorning(handlers: { clients?: unknown; documents?: () => Response; token?: () => Response }) {
  const calls: Call[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    calls.push({ url, method: init?.method ?? "GET", headers: (init?.headers ?? {}) as Record<string, string>, body });
    if (url.endsWith("/idp/v1/oauth/token")) return handlers.token?.() ?? json(200, { accessToken: "jwt-1", tokenType: "Bearer", expiresAt: Math.floor(Date.now() / 1000) + 3600 });
    if (url.endsWith("/clients/search")) return json(200, handlers.clients ?? { items: [] });
    if (url.endsWith("/documents")) return handlers.documents?.() ?? json(201, { id: "doc-1", number: 60601, url: { origin: "https://morning.test/o", he: "https://morning.test/he" } });
    return json(404, {});
  }) as unknown as typeof fetch;
  return { f, calls };
}

const INPUT = { transactionId: "1234567", name: "דנה כהן", email: "dana@example.com", phone: "0501234567", amount: 290, itemName: "הדרכה דיגיטלית - ההוק לשיווק!" };
let saved: NodeJS.ProcessEnv;
beforeEach(() => {
  saved = { ...process.env };
  process.env.MORNING_API_KEY_ID = "kid";
  process.env.MORNING_API_KEY_SECRET = "ksecret";
  resetMorningTokenCache();
});
afterEach(() => {
  process.env = saved;
});

describe("Morning tax invoice-receipt", () => {
  it("builds a type 320 document: VAT included, credit card, buyer as new client", async () => {
    const { f, calls } = fakeMorning({});
    const doc = await issueTaxInvoiceReceipt(INPUT, f);
    expect(doc).toEqual({ id: "doc-1", number: "60601", url: "https://morning.test/he" });

    const token = calls[0];
    expect(token.url).toBe("https://api.morning.co/idp/v1/oauth/token");
    expect(token.body).toEqual({ grant_type: "client_credentials", client_id: "kid", client_secret: "ksecret" });

    const search = calls.find((c) => c.url.endsWith("/clients/search"))!;
    expect(search.url).toBe("https://api.greeninvoice.co.il/api/v1/clients/search");
    expect(search.headers.Authorization).toBe("Bearer jwt-1");

    const create = calls.find((c) => c.url.endsWith("/documents"))!;
    expect(create.url).toBe("https://api.greeninvoice.co.il/api/v1/documents");
    expect(create.body).toMatchObject({
      type: 320,
      lang: "he",
      currency: "ILS",
      vatType: 0,
      signed: true,
      client: { name: "דנה כהן", emails: ["dana@example.com"], phone: "0501234567", add: true },
      income: [{ description: INPUT.itemName, quantity: 1, price: 290, currency: "ILS", vatType: 1 }],
      payment: [{ type: 3, price: 290, currency: "ILS" }],
      remarks: "Grow transaction 1234567",
    });
  });

  it("reuses an existing client with the same e-mail instead of adding one", async () => {
    const { f, calls } = fakeMorning({ clients: { items: [{ id: "client-9", emails: ["DANA@example.com"] }] } });
    await issueTaxInvoiceReceipt(INPUT, f);
    const create = calls.find((c) => c.url.endsWith("/documents"))!;
    expect(create.body?.client).toEqual({ id: "client-9" });
  });

  it("records bit / Apple Pay as a payment app, not a card", () => {
    const body = buildInvoiceBody({ ...INPUT, transactionTypeId: 6 }, { id: "c" }, "2026-12-14");
    expect(body.payment[0]).toMatchObject({ type: 10, appType: 1, price: 290 });
    expect(body.date).toBe("2026-12-14");
  });

  it("caches the token and refreshes it once on a 401", async () => {
    let docCalls = 0;
    const { f, calls } = fakeMorning({ documents: () => (++docCalls === 1 ? json(401, { errorMessage: "expired" }) : json(201, { id: "d2", number: 2 })) });
    const doc = await issueTaxInvoiceReceipt(INPUT, f);
    expect(doc.id).toBe("d2");
    expect(calls.filter((c) => c.url.endsWith("/idp/v1/oauth/token"))).toHaveLength(2);
  });

  it("surfaces API errors without leaking secrets", async () => {
    const { f } = fakeMorning({ documents: () => json(400, { errorCode: 1003, errorMessage: "bad vat" }) });
    await expect(issueTaxInvoiceReceipt(INPUT, f)).rejects.toThrow(/HTTP 400 code 1003/);
    const { f: f2 } = fakeMorning({ token: () => json(401, { errorMessage: "denied" }) });
    resetMorningTokenCache();
    const err = await getMorningToken(f2).catch((e: Error) => e);
    expect(String((err as Error).message)).not.toContain("ksecret");
  });

  it("refuses to run without credentials", async () => {
    process.env.MORNING_API_KEY_SECRET = "";
    await expect(getMorningToken(fakeMorning({}).f)).rejects.toThrow(/not configured/);
  });
});

describe("forwardToZapier", () => {
  const payload = { provider: "grow" as const, name: "A", first_name_he: "א", email: "a@b.co", phone: null, amount: 290, currency: "ILS", transaction_id: "1", product: "P", course: "C", morning_doc_number: "5", morning_doc_url: null, morning_status: "issued" };

  it("is skipped without ZAPIER_FORWARD_URL", async () => {
    process.env.ZAPIER_FORWARD_URL = "";
    const f = vi.fn();
    expect(await forwardToZapier(payload, f as unknown as typeof fetch)).toBe("skipped");
    expect(f).not.toHaveBeenCalled();
  });

  it("posts the normalized JSON and never throws on failure", async () => {
    process.env.ZAPIER_FORWARD_URL = "https://hooks.zapier.test/secret-path";
    const f = vi.fn(async () => new Response("ok", { status: 200 }));
    expect(await forwardToZapier(payload, f as unknown as typeof fetch)).toBe("sent");
    expect(JSON.parse(String((f.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toMatchObject({ email: "a@b.co", morning_doc_number: "5" });
    const boom = vi.fn(async () => {
      throw new Error("timeout");
    });
    expect(await forwardToZapier(payload, boom as unknown as typeof fetch)).toBe("failed");
  });
});
