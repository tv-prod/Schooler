import "server-only";
import { env } from "@/lib/env";

export type ForwardPayload = {
  provider: "grow";
  name: string;
  /** Buyer's first name in Hebrew script, for addressing them (e.g. "גל" for "Gal Oren"). */
  first_name_he: string;
  email: string;
  phone: string | null;
  amount: number | null;
  currency: string;
  transaction_id: string | null;
  product: string;
  course: string | null;
  morning_doc_number: string | null;
  morning_doc_url: string | null;
  morning_status: string | null;
};

/** Fire-and-forget POST of the normalized purchase to ZAPIER_FORWARD_URL (WhatsApp / Sheets zap). Never throws. */
export async function forwardToZapier(payload: ForwardPayload, f: typeof fetch = fetch): Promise<"sent" | "skipped" | "failed"> {
  const url = env.zapierForwardUrl();
  if (!url) return "skipped";
  try {
    const res = await f(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: AbortSignal.timeout(5000) });
    if (!res.ok) {
      console.error(`[grow] zapier forward HTTP ${res.status}`);
      return "failed";
    }
    return "sent";
  } catch (e) {
    console.error("[grow] zapier forward failed:", e instanceof Error ? e.name : "error"); // URL (a secret) is never logged
    return "failed";
  }
}
