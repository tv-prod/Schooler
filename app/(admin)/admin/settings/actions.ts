"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { he } from "@/lib/i18n/he";
import { requireAdmin } from "@/lib/session";
import { getAllSettings, setSetting } from "@/lib/settings";

const schema = z.object({
  device_limit: z.coerce.number().int().min(1).max(20),
  ip_limit: z.coerce.number().int().min(1).max(100),
  magic_link_ttl_days: z.coerce.number().int().min(1).max(30),
  alert_email: z.union([z.literal(""), z.string().trim().toLowerCase().email().max(200)]),
});

export type SettingsInput = z.input<typeof schema>;

export async function saveSettings(input: SettingsInput): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = await requireAdmin();
  const p = schema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.path[0] === "alert_email" ? "כתובת המייל להתראות אינה תקינה" : he.common.error };
  const before = await getAllSettings();
  const changed: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p.data) as [keyof typeof p.data, string | number][]) {
    if (before[k] !== v) {
      await setSetting(k, v);
      changed[k] = v;
    }
  }
  if (Object.keys(changed).length) await audit({ actorUserId: admin.id, action: "settings.update", targetType: "settings", meta: changed });
  revalidatePath("/admin/settings");
  return { ok: true };
}
