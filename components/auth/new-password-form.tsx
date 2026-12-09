"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { he } from "@/lib/i18n/he";

/** mode "reset": token from email link. mode "change": logged-in user with current password. */
export function NewPasswordForm({ mode, token, next = "/" }: { mode: "reset" | "change"; token?: string; next?: string }) {
  const router = useRouter();
  const [current, setCurrent] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        if (pw.length < 8) return setError(he.auth.passwordTooShort);
        if (pw !== pw2) return setError(he.auth.passwordsDontMatch);
        setBusy(true);
        const res =
          mode === "reset"
            ? await authClient.resetPassword({ newPassword: pw, token: token ?? "" })
            : await authClient.changePassword({ currentPassword: current, newPassword: pw, revokeOtherSessions: true });
        setBusy(false);
        if (res.error) {
          setError(mode === "reset" ? he.auth.linkInvalid : res.error.status === 400 || res.error.status === 401 ? he.auth.invalidCredentials : he.common.error);
          return;
        }
        if (mode === "reset") router.push("/login?reset=1");
        else {
          router.push(next);
          router.refresh();
        }
      }}
    >
      {error ? <div className="form-error" role="alert">{error}</div> : null}
      {mode === "change" ? (
        <div className="field">
          <label className="label" htmlFor="current">{he.auth.currentPassword}</label>
          <input id="current" type="password" dir="ltr" autoComplete="current-password" className="input" value={current} onChange={(e) => setCurrent(e.target.value)} required />
        </div>
      ) : null}
      <div className="field">
        <label className="label" htmlFor="pw">{he.auth.newPassword}</label>
        <input id="pw" type="password" dir="ltr" autoComplete="new-password" minLength={8} className="input" value={pw} onChange={(e) => setPw(e.target.value)} required />
        <span className="help">{he.auth.passwordTooShort}</span>
      </div>
      <div className="field">
        <label className="label" htmlFor="pw2">{he.auth.confirmPassword}</label>
        <input id="pw2" type="password" dir="ltr" autoComplete="new-password" className="input" value={pw2} onChange={(e) => setPw2(e.target.value)} required />
      </div>
      <button className="btn btn-primary btn-block" disabled={busy}>{busy ? he.common.loading : he.common.save}</button>
    </form>
  );
}
