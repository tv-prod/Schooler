import { after } from "next/server";
import { handleGrowWebhook } from "@/lib/webhooks/grow-handler";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Grow dashboard webhook. Responds immediately; the Morning invoice and Zapier forward run via after(). */
export async function POST(req: Request) {
  const { response, background } = await handleGrowWebhook(req);
  if (background) after(background);
  return response;
}
