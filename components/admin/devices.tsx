"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { revokeAllAction, revokeDeviceAction } from "@/app/(admin)/admin/devices/actions";
import { Icon } from "@/components/ui/icon";
import { toast } from "@/components/ui/toast";
import { he } from "@/lib/i18n/he";

export function RevokeButton({ userId, deviceId, all, label }: { userId: string; deviceId?: string; all?: boolean; label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className={all ? "btn danger" : "btn sm danger"}
      disabled={pending}
      aria-label={label}
      onClick={() => {
        if (!confirm(`${all ? he.admin.devices.revokeAll : he.admin.devices.revoke}?`)) return;
        start(async () => {
          const r = all ? await revokeAllAction(userId) : await revokeDeviceAction(userId, deviceId!);
          toast(r.ok ? r.message : r.error, r.ok ? "ok" : "err");
          router.refresh();
        });
      }}
    >
      <Icon name="logout" size={14} />
      {all ? he.admin.devices.revokeAll : he.admin.devices.revoke}
    </button>
  );
}
