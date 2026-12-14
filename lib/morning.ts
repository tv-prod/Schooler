import "server-only";
import { env } from "@/lib/env";

/**
 * Minimal Morning (formerly Green Invoice) API client: OAuth client-credentials token + issuing a
 * חשבונית מס קבלה (type 320) for a Grow payment. Docs: https://developers.morning.co/ (OpenAPI:
 * https://developers.morning.co/docs/openapi.bundled.json).
 *   token:     POST https://api.morning.co/idp/v1/oauth/token {grant_type, client_id, client_secret} → {accessToken, expiresAt}
 *   documents: POST https://api.greeninvoice.co.il/api/v1/documents (Bearer)
 *   clients:   POST https://api.greeninvoice.co.il/api/v1/clients/search {email}
 * Secrets are never logged and error messages never include request bodies.
 */

const TOKEN_URL = "https://api.morning.co/idp/v1/oauth/token";
const LEGACY_TOKEN_URL = "https://api.greeninvoice.co.il/api/v1/account/token";
const API = "https://api.greeninvoice.co.il/api/v1";
const TIMEOUT_MS = 10_000;

export type InvoiceInput = {
  transactionId?: string;
  name: string;
  email: string;
  phone?: string;
  /** Total paid, VAT included. */
  amount: number;
  itemName: string;
  /** Grow transactionTypeId (1 card, 5 PayBox, 6 bit, 13 Apple Pay, 14 Google Pay). Default: credit card. */
  transactionTypeId?: number;
  /** YYYY-MM-DD (Asia/Jerusalem); defaults to today. */
  date?: string;
};

export type InvoiceResult = { id: string; number: string; url?: string };

type Fetch = typeof fetch;
let cached: { token: string; expiresAtMs: number } | null = null;

export function resetMorningTokenCache() {
  cached = null;
}

async function call(f: Fetch, url: string, init: RequestInit): Promise<{ status: number; json: unknown }> {
  const res = await f(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    /* empty or non-JSON body */
  }
  return { status: res.status, json };
}

function apiError(what: string, status: number, json: unknown) {
  const j = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  const msg = typeof j.errorMessage === "string" ? j.errorMessage : typeof j.message === "string" ? j.message : "";
  const code = j.errorCode ?? j.code;
  return new Error(`Morning ${what} failed: HTTP ${status}${code !== undefined ? ` code ${String(code)}` : ""}${msg ? ` – ${msg.slice(0, 200)}` : ""}`);
}

export async function getMorningToken(f: Fetch = fetch, now = Date.now()): Promise<string> {
  if (cached && cached.expiresAtMs - 60_000 > now) return cached.token;
  const { keyId, keySecret } = env.morning();
  if (!keyId || !keySecret) throw new Error("Morning API key is not configured");
  let r = await call(f, TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ grant_type: "client_credentials", client_id: keyId, client_secret: keySecret }),
  });
  let token = (r.json as { accessToken?: string } | null)?.accessToken;
  let exp = Number((r.json as { expiresAt?: number } | null)?.expiresAt);
  if (r.status >= 400 || !token) {
    // Legacy endpoint ({id, secret} → {token}); reported blocked for most keys, kept as a fallback.
    const legacy = await call(f, LEGACY_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: keyId, secret: keySecret }),
    });
    const lt = (legacy.json as { token?: string } | null)?.token;
    if (legacy.status >= 400 || !lt) throw apiError("token request", r.status, r.json);
    token = lt;
    exp = NaN;
    r = legacy;
  }
  // `expiresAt` is a Unix timestamp in seconds (~1h); default to 50 minutes.
  const expiresAtMs = Number.isFinite(exp) && exp > 0 ? exp * 1000 : now + 50 * 60_000;
  cached = { token: token!, expiresAtMs };
  return token!;
}

async function authed(f: Fetch, path: string, body: unknown): Promise<{ status: number; json: unknown }> {
  const run = async () =>
    call(f, `${API}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${await getMorningToken(f)}` },
      body: JSON.stringify(body),
    });
  let r = await run();
  if (r.status === 401) {
    resetMorningTokenCache();
    r = await run();
  }
  return r;
}

/** Existing client with this e-mail (case-insensitive), or null. */
export async function findClientByEmail(email: string, f: Fetch = fetch): Promise<string | null> {
  const r = await authed(f, "/clients/search", { email, page: 1, pageSize: 10 });
  if (r.status >= 400) throw apiError("client search", r.status, r.json);
  const items = ((r.json as { items?: Array<{ id?: string; emails?: string[] }> } | null)?.items ?? []).filter((c) => c.id);
  const hit = items.find((c) => (c.emails ?? []).some((e) => e.trim().toLowerCase() === email.toLowerCase()));
  return hit?.id ?? null;
}

const APP_TYPE: Record<number, number> = { 6: 1 /* bit */, 5: 3 /* PayBox */, 13: 6 /* Apple Pay */, 14: 5 /* Google Pay */ };

/** Pure: the request body for POST /documents (type 320, VAT included, single payment). */
export function buildInvoiceBody(input: InvoiceInput, client: { id: string } | { name: string; emails: string[]; phone?: string; add: true }, today = isoDateJerusalem()) {
  const date = input.date ?? today;
  const app = input.transactionTypeId ? APP_TYPE[input.transactionTypeId] : undefined;
  const payment = app
    ? { date, type: 10, appType: app, price: input.amount, currency: "ILS", ...(input.transactionId ? { transactionId: input.transactionId } : {}) }
    : { date, type: 3, dealType: 1, numPayments: 1, price: input.amount, currency: "ILS" };
  return {
    type: 320,
    date,
    lang: "he",
    currency: "ILS",
    vatType: 0,
    rounding: false,
    signed: true,
    client,
    income: [{ description: input.itemName, quantity: 1, price: input.amount, currency: "ILS", vatType: 1 /* VAT included */ }],
    payment: [payment],
    remarks: input.transactionId ? `Grow transaction ${input.transactionId}` : "Grow",
  };
}

export function isoDateJerusalem(d = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** Issue the tax invoice-receipt. Adds the buyer to Morning's clients (or reuses the one with the same e-mail). */
export async function issueTaxInvoiceReceipt(input: InvoiceInput, f: Fetch = fetch): Promise<InvoiceResult> {
  const existingId = await findClientByEmail(input.email, f);
  const client = existingId ? { id: existingId } : { name: input.name || input.email, emails: [input.email], ...(input.phone ? { phone: input.phone } : {}), add: true as const };
  const r = await authed(f, "/documents", buildInvoiceBody(input, client));
  if (r.status >= 400) throw apiError("document creation", r.status, r.json);
  const j = (r.json ?? {}) as { id?: string; number?: number | string; url?: string | { origin?: string; he?: string; en?: string } };
  if (!j.id) throw new Error("Morning document creation returned no id");
  const url = typeof j.url === "string" ? j.url : (j.url?.he ?? j.url?.origin ?? j.url?.en);
  return { id: String(j.id), number: String(j.number ?? ""), url };
}
