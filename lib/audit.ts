import "server-only";
import { db } from "@/db";
import { auditLog } from "@/db/schema";

export async function audit(entry: {
  actorUserId?: string | null;
  action: string;
  targetType?: string;
  targetId?: string | null;
  meta?: Record<string, unknown>;
}) {
  try {
    await db.insert(auditLog).values({
      actorUserId: entry.actorUserId ?? null,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId ?? null,
      meta: entry.meta,
    });
  } catch (err) {
    // auditing must never break the main flow
    console.error("[audit] failed", entry.action, err);
  }
}
