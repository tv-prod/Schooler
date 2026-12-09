import { handleWebhook } from "@/lib/webhooks/handler";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return handleWebhook(req, "purchase");
}
