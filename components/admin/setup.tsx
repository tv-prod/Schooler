"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { refreshVideoStatuses, setManualCheck } from "@/app/(admin)/admin/setup/actions";
import { Icon } from "@/components/ui/icon";
import { toast } from "@/components/ui/toast";
import { he } from "@/lib/i18n/he";

const t = he.admin.setup;

export function RecheckButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" className="btn ghost" disabled={pending} onClick={() => start(() => router.refresh())} data-testid="setup-recheck">
      <Icon name="refresh" size={16} />
      {t.recheck}
    </button>
  );
}

export function ManualCheck({ id, done, title }: { id: string; done: boolean; title: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [on, setOn] = useState(done);
  return (
    <label className="check setup-manual">
      <input
        type="checkbox"
        className="cb"
        checked={on}
        aria-busy={pending || undefined}
        data-testid={`manual-${id}`}
        onChange={(e) => {
          const next = e.currentTarget.checked;
          setOn(next);
          start(async () => {
            const r = await setManualCheck(id, next);
            if (!r.ok) {
              setOn(!next);
              toast(r.error, "err");
            }
            router.refresh();
          });
        }}
      />
      <span>
        {t.markDone}
        <span className="sr">: {title}</span>
      </span>
    </label>
  );
}

export function RefreshVideosButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className="btn sm"
      disabled={pending}
      data-testid="refresh-videos"
      onClick={() =>
        start(async () => {
          const r = await refreshVideoStatuses();
          toast(r.ok ? r.message ?? he.common.saved : r.error, r.ok ? "ok" : "err");
          router.refresh();
        })
      }
    >
      <Icon name="refresh" size={14} />
      {t.videosRefresh}
    </button>
  );
}
