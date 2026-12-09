import { and, eq, gt, sql } from "drizzle-orm";
import { db } from "@/db";
import { ipLog, webhookEvents } from "@/db/schema";
import { getSetting } from "./settings";

/** Users above the (global) IP limit in the last 30 days. */
export async function ipAlertUserIds(): Promise<{ userId: string; count: number }[]> {
  const limit = await getSetting("ip_limit");
  const since = new Date(Date.now() - 30 * 24 * 3600 * 1000);
  return db
    .select({ userId: ipLog.userId, count: sql<number>`count(*)::int` })
    .from(ipLog)
    .where(gt(ipLog.lastSeen, since))
    .groupBy(ipLog.userId)
    .having(sql`count(*) > ${limit}`);
}

export async function adminBadges() {
  const weekAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000);
  const [failed] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(webhookEvents)
    .where(and(eq(webhookEvents.status, "failed"), gt(webhookEvents.createdAt, weekAgo)));
  const alerts = await ipAlertUserIds();
  return { failedWebhooks: failed?.n ?? 0, ipAlerts: alerts.length };
}
