"use client";

import { useState, useTransition } from "react";
import { saveSettings } from "@/app/(admin)/admin/settings/actions";
import { toast } from "@/components/ui/toast";
import { he } from "@/lib/i18n/he";

type S = { device_limit: number; ip_limit: number; magic_link_ttl_days: number; alert_email: string };
const t = he.admin.settings;

export function SettingsForm({ initial }: { initial: S }) {
  const [s, setS] = useState(initial);
  const [pending, start] = useTransition();
  const num = (k: keyof S, label: string, max: number, hint?: string) => (
    <div className="field">
      <label className="label" htmlFor={`st-${k}`}>{label}</label>
      <input
        id={`st-${k}`}
        className="fld boxed num"
        type="number"
        inputMode="numeric"
        min={1}
        max={max}
        required
        value={s[k] as number}
        onChange={(e) => setS({ ...s, [k]: Number(e.target.value) })}
      />
      {hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
  return (
    <form
      className="card pad vstack"
      style={{ maxWidth: 760 }}
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveSettings(s);
          toast(r.ok ? he.common.saved : r.error, r.ok ? "ok" : "err");
        });
      }}
    >
      <div className="two" style={{ gap: 16 }}>
        {num("device_limit", t.deviceLimit, 20, "כניסה ממכשיר נוסף מעבר למגבלה מנתקת את המכשיר הישן ביותר. קורס יכול לדרוס.")}
        {num("ip_limit", t.ipLimit, 100, "מספר כתובות IP שונות ב-30 יום שמעליו תיווצר התראה.")}
        {num("magic_link_ttl_days", t.magicTtlDays, 30, "קישור הכניסה במייל הגישה חד-פעמי ופג אחרי מספר הימים הזה.")}
        <div className="field">
          <label className="label" htmlFor="st-alert_email">{t.alertEmail}</label>
          <input id="st-alert_email" className="fld boxed ltr" type="email" dir="ltr" value={s.alert_email} onChange={(e) => setS({ ...s, alert_email: e.target.value })} />
          <span className="hint">נשלחת התראה כשתלמיד עובר את מגבלת ה-IP.</span>
        </div>
      </div>
      <div>
        <button className="btn primary" disabled={pending}>{he.common.save}</button>
      </div>
    </form>
  );
}
