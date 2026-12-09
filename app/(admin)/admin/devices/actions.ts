"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { revokeAllDevices, revokeDevice } from "@/lib/devices";
import { he } from "@/lib/i18n/he";
import { requireAdmin } from "@/lib/session";

type R = { ok: true; message: string } | { ok: false; error: string };

export async function revokeDeviceAction(userId: string, deviceId: string): Promise<R> {
  const admin = await requireAdmin();
  if (!z.string().uuid().safeParse(userId).success || !/^[a-f0-9]{16,64}$/i.test(deviceId)) return { ok: false, error: he.common.error };
  await revokeDevice(userId, deviceId, "admin");
  await audit({ actorUserId: admin.id, action: "device.revoke", targetType: "user", targetId: userId, meta: { deviceId } });
  revalidatePath("/admin/devices");
  return { ok: true, message: he.admin.students.done };
}

export async function revokeAllAction(userId: string): Promise<R> {
  const admin = await requireAdmin();
  if (!z.string().uuid().safeParse(userId).success) return { ok: false, error: he.common.error };
  await revokeAllDevices(userId, "admin");
  await audit({ actorUserId: admin.id, action: "device.revoke_all", targetType: "user", targetId: userId });
  revalidatePath("/admin/devices");
  return { ok: true, message: he.admin.students.done };
}
