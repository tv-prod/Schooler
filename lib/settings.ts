import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";

export const SETTING_DEFAULTS = {
  device_limit: 3,
  ip_limit: 5,
  magic_link_ttl_days: 7,
  alert_email: "",
  /** comma-separated ids of manual launch checks the admin ticked on /admin/setup */
  setup_manual: "",
} as const;

export type SettingKey = keyof typeof SETTING_DEFAULTS;
type SettingValue<K extends SettingKey> = (typeof SETTING_DEFAULTS)[K] extends number ? number : string;

export async function getSetting<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
  const row = await db.query.appSettings.findFirst({ where: eq(appSettings.key, key) });
  const v = row?.value ?? SETTING_DEFAULTS[key];
  return v as SettingValue<K>;
}

export async function getAllSettings() {
  const rows = await db.select().from(appSettings);
  const out: Record<string, unknown> = { ...SETTING_DEFAULTS };
  for (const r of rows) out[r.key] = r.value;
  return out as { [K in SettingKey]: SettingValue<K> };
}

export async function setSetting(key: SettingKey, value: number | string) {
  await db
    .insert(appSettings)
    .values({ key, value })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}
