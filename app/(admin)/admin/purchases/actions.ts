"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { webhookEvents } from "@/db/schema";
import { he } from "@/lib/i18n/he";
import { requireAdmin } from "@/lib/session";
import { processEvent } from "@/lib/webhooks/process";

/** Re-run a failed webhook event (e.g. after adding the missing product mapping). */
export async function retryWebhookEvent(id: string): Promise<{ ok: boolean; message: string }> {
  const admin = await requireAdmin();
  if (!z.string().uuid().safeParse(id).success) return { ok: false, message: he.common.error };
  const [ev] = await db
    .update(webhookEvents)
    .set({ status: "received", attempts: sql`${webhookEvents.attempts} + 1`, error: null, updatedAt: new Date() })
    .where(sql`${webhookEvents.id} = ${id} and ${webhookEvents.status} = 'failed'`)
    .returning();
  if (!ev) return { ok: false, message: he.admin.purchases.notRetryable };
  const r = await processEvent(ev, admin.id);
  revalidatePath("/admin/purchases");
  revalidatePath("/admin");
  return r.httpStatus === 200 ? { ok: true, message: he.admin.purchases.retryOk } : { ok: false, message: `${he.admin.purchases.retryFailed}: ${r.body.status === "failed" ? r.body.error : ""}` };
}

