"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Notice, PasswordField } from "@/components/auth/password-field";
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
      style={{ display: "grid", gap: 12 }}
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
      {mode === "change" ? <PasswordField id="current" label={he.auth.currentPassword} value={current} onChange={setCurrent} autoFocus /> : null}
      <PasswordField id="pw" label={he.auth.newPassword} value={pw} onChange={setPw} autoComplete="new-password" autoFocus={mode === "reset"} />
      <PasswordField id="pw2" label={he.auth.confirmPassword} value={pw2} onChange={setPw2} autoComplete="new-password" />
      <p className="mut2" style={{ margin: 0, fontSize: 13 }}>{he.auth.passwordTooShort}</p>
      {error ? <Notice kind="err">{error}</Notice> : null}
      <button className="btn primary block" style={{ height: 40 }} disabled={busy}>{busy ? he.common.loading : he.common.save}</button>
      {mode === "change" ? (
        <Link href={next} className="mut2" style={{ fontSize: 13 }}>{he.auth.changeLater}</Link>
      ) : null}
    </form>
  );
}
