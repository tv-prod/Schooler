"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { he } from "@/lib/i18n/he";
import { requireAdmin } from "@/lib/session";
import { setSetting } from "@/lib/settings";
import { MANUAL_IDS, manualDone, pendingVideoBlockIds } from "@/lib/setup/checks";
import { syncVideoStatusesById } from "@/lib/video-status";

type Result = { ok: true; message?: string } | { ok: false; error: string };

export async function setManualCheck(id: string, done: boolean): Promise<Result> {
  const admin = await requireAdmin();
  const p = z.object({ id: z.enum(MANUAL_IDS), done: z.boolean() }).safeParse({ id, done });
  if (!p.success) return { ok: false, error: he.common.error };
  const set = await manualDone();
  if (p.data.done) set.add(p.data.id);
  else set.delete(p.data.id);
  await setSetting("setup_manual", [...set].join(","));
  await audit({ actorUserId: admin.id, action: "setup.manual_check", targetType: "setting", targetId: p.data.id, meta: { done: p.data.done } });
  revalidatePath("/admin/setup");
  return { ok: true };
}

export async function refreshVideoStatuses(): Promise<Result> {
  await requireAdmin();
  const changed = await syncVideoStatusesById(await pendingVideoBlockIds());
  revalidatePath("/admin/setup");
  return { ok: true, message: he.admin.setup.videosRefreshed(changed) };
}
