/**
 * Parsing of Grow (grow.business, ex-Meshulam) dashboard webhooks ("עדכון לאחר ביצוע עסקה").
 *
 * Documented shapes (https://developers.grow.business/docs/webhooks):
 *  - Payment Links (new system):   { err, status: "1", data: { fullName, payerPhone, payerEmail, sum, description,
 *                                    transactionId, statusCode: "2", status: "שולם", productData: [{ name, price, quantity, vat }], … } }
 *  - API / legacy business site:   flat { webhookKey, transactionCode, paymentSum, paymentDesc, fullName, payerPhone, payerEmail,
 *                                    paymentDate, paymentSource, purchasePageTitle?, … }
 * Which one a dashboard "all transactions" webhook sends is not documented, so everything here is tolerant:
 * JSON or form-urlencoded (incl. `data[fullName]=…` keys or a JSON string in `data`), flat or nested under `data`.
 * Pure module (no I/O) so it is unit-tested directly.
 */

export type GrowPayment = {
  transactionId?: string;
  name: string;
  email: string;
  phone?: string;
  amount?: number;
  currency: "ILS";
  description?: string;
  /** Candidate product identifiers, best first (productData names, description, page title). */
  productCandidates: string[];
  /** Grow transactionTypeId when present: 1 card, 5 PayBox, 6 bit, 13 Apple Pay, 14 Google Pay. */
  transactionTypeId?: number;
  paymentDate?: string;
  webhookKey?: string;
};

export type GrowParse =
  | { kind: "payment"; payment: GrowPayment }
  | { kind: "ignored"; reason: string };

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** Expand `a[b][c]=1` style keys into nested objects. */
function expandBrackets(flat: Record<string, string>): Obj {
  const out: Obj = {};
  for (const [k, v] of Object.entries(flat)) {
    const parts = k.split(/\[|\]\[|\]/).filter((x) => x !== "");
    if (parts.length <= 1) {
      out[k] = v;
      continue;
    }
    let cur: Obj = out;
    parts.forEach((part, i) => {
      if (i === parts.length - 1) cur[part] = v;
      else {
        if (!isObj(cur[part])) cur[part] = {};
        cur = cur[part] as Obj;
      }
    });
  }
  return out;
}

/** JSON first (whatever the content type), then form-urlencoded. Returns null when nothing usable. */
export function parseGrowBody(raw: string, contentType: string | null): Obj | null {
  const text = raw.trim();
  if (!text) return null;
  const tryJson = () => {
    try {
      const j = JSON.parse(text);
      if (isObj(j)) return j;
      if (Array.isArray(j) && isObj(j[0])) return j[0] as Obj;
    } catch {
      /* not JSON */
    }
    return null;
  };
  const ct = (contentType ?? "").toLowerCase();
  if (!ct.includes("x-www-form-urlencoded")) {
    const j = tryJson();
    if (j) return j;
  }
  if (text.includes("=")) {
    const body = expandBrackets(Object.fromEntries(new URLSearchParams(text)));
    if (Object.keys(body).length) return body;
  }
  return tryJson();
}

/** Parse JSON-in-string values (`data`, `productData`, …) so nested structures work for form posts too. */
function reviveJsonStrings(o: Obj): Obj {
  const out: Obj = { ...o };
  for (const k of ["data", "productData", "product_data", "dynamicFields", "purchaseCustomField"]) {
    const v = out[k];
    if (typeof v === "string" && /^\s*[[{]/.test(v)) {
      try {
        out[k] = JSON.parse(v);
      } catch {
        /* keep string */
      }
    }
  }
  return out;
}

const SENSITIVE_KEY = /card|cvv|cvc|pan\b|token|webhook_?key|secret|password|pass$|asmachta|exp(iry|iration)?$/i;

/** Copy of the payload that is safe to log/store: no card data, tokens, webhook keys or auth codes. Strings capped. */
export function redactPayload(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[deep]";
  if (Array.isArray(value)) return value.slice(0, 30).map((v) => redactPayload(v, depth + 1));
  if (isObj(value)) {
    const out: Obj = {};
    for (const [k, v] of Object.entries(value)) {
      // "cardBrand"/"cardType" are useful and harmless; the digits/expiry/tokens are not.
      const keep = /^card(brand|type)(code)?$/i.test(k);
      out[k] = !keep && SENSITIVE_KEY.test(k) ? "[redacted]" : redactPayload(v, depth + 1);
    }
    return out;
  }
  if (typeof value === "string") return value.length > 500 ? `${value.slice(0, 500)}…` : value;
  return value;
}

function pick(sources: Obj[], keys: string[]): unknown {
  for (const src of sources)
    for (const k of keys) {
      const v = src[k];
      if (v !== undefined && v !== null && !(typeof v === "string" && v.trim() === "") && !isObj(v) && !Array.isArray(v)) return v;
    }
  return undefined;
}

const s = (v: unknown) => (v === undefined || v === null ? undefined : String(v).trim() || undefined);

function toAmount(v: unknown): number | undefined {
  if (v === undefined || v === null) return undefined;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[^\d.\-]/g, ""));
  return Number.isFinite(n) ? n : undefined;
}

export function normalizePhone(v: string | undefined): string | undefined {
  if (!v) return undefined;
  const t = v.replace(/[^\d+]/g, "");
  return t.length >= 7 ? t : undefined;
}

/** The webhook key Grow may put in the body, at the root or inside `data`. */
export function extractWebhookKey(body: Obj): string | undefined {
  const b = reviveJsonStrings(body);
  const d = isObj(b.data) ? b.data : {};
  return s(pick([b, d], ["webhookKey", "webhook_key", "WebhookKey"]));
}

export function parseGrowPayment(rawBody: Obj): GrowParse {
  const body = reviveJsonStrings(rawBody);
  const data = isObj(body.data) ? reviveJsonStrings(body.data) : {};
  const sources = [data, body];

  // ── success detection ────────────────────────────────────────────
  const err = s(body.err ?? data.err);
  if (err) return { kind: "ignored", reason: `err: ${err.slice(0, 80)}` };
  const top = isObj(rawBody.data) || typeof rawBody.data === "string" ? s(body.status) : undefined; // top-level status only when `data` exists
  if (top !== undefined && !["1", "true", "success", "ok"].includes(top.toLowerCase())) return { kind: "ignored", reason: `status ${top}` };
  const code = s(data.statusCode ?? data.status_code ?? body.statusCode);
  if (code !== undefined && code !== "2") return { kind: "ignored", reason: `statusCode ${code}` };
  const inner = s(data.status);
  if (code === undefined && inner !== undefined && !/(שולם|paid|success|approved|completed|^1$|^2$)/i.test(inner)) return { kind: "ignored", reason: `status ${inner.slice(0, 40)}` };

  const transactionId = s(pick(sources, ["transactionId", "transactionCode", "transaction_id", "transaction_code", "processId", "paymentLinkProcessId"]));
  const amount = toAmount(pick(sources, ["sum", "paymentSum", "payment_sum", "amount", "total"]));
  if (amount !== undefined && amount <= 0) return { kind: "ignored", reason: "non-positive amount" };
  if (amount === undefined && !transactionId) return { kind: "ignored", reason: "no transaction id or amount" };

  const email = s(pick(sources, ["payerEmail", "payer_email", "email", "Email"]))?.toLowerCase() ?? "";
  const name = s(pick(sources, ["fullName", "full_name", "payerName", "payer_name", "name", "invoice_name"])) ?? "";
  const phone = normalizePhone(s(pick(sources, ["payerPhone", "payer_phone", "phone", "mobile"])));
  const description = s(pick(sources, ["description", "paymentDesc", "payment_desc", "paymentDescription", "purchasePageTitle", "pageTitle", "itemName", "item_name"]));

  const candidates: string[] = [];
  const add = (v: unknown) => {
    const t = s(v);
    if (t && !candidates.includes(t)) candidates.push(t);
  };
  const pd = data.productData ?? body.productData ?? data.product_data ?? body.product_data ?? data.products ?? body.products;
  if (Array.isArray(pd)) for (const p of pd) if (isObj(p)) { add(p.name); add(p.product_name); add(p.catalog_number); }
  add(description);
  add(pick(sources, ["paymentDesc", "purchasePageTitle", "title", "productName", "product_name"]));

  const tt = Number(s(pick(sources, ["transactionTypeId", "transaction_type_id"])));
  return {
    kind: "payment",
    payment: {
      transactionId,
      name,
      email,
      phone,
      amount,
      currency: "ILS",
      description,
      productCandidates: candidates,
      transactionTypeId: Number.isFinite(tt) && tt > 0 ? tt : undefined,
      paymentDate: s(pick(sources, ["paymentDate", "payment_date"])),
      webhookKey: extractWebhookKey(body),
    },
  };
}
