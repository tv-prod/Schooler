"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BoxedInput, Notice, PasswordField } from "@/components/auth/password-field";
import { authClient } from "@/lib/auth-client";
import { he } from "@/lib/i18n/he";

type Tab = "magic" | "password";

function errorMessage(err: { status?: number; code?: string; message?: string } | null | undefined) {
  if (!err) return he.common.error;
  if (err.code === "ACCOUNT_BLOCKED" || err.message === "ACCOUNT_BLOCKED") return he.auth.blocked;
  if (err.status === 429) return he.auth.tooMany;
  if (err.status === 401 || err.status === 400) return he.auth.invalidCredentials;
  if (err.status === 403) return he.auth.blocked;
  return he.common.error;
}

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("magic");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (tab === "magic") {
        const { error } = await authClient.signIn.magicLink({ email: email.trim().toLowerCase(), callbackURL: next });
        if (error) setError(errorMessage(error));
        else setSent(true);
      } else {
        const { data, error } = await authClient.signIn.email({ email: email.trim().toLowerCase(), password });
        if (error) {
          setError(errorMessage(error));
        } else {
          const must = (data?.user as { mustChangePassword?: boolean } | undefined)?.mustChangePassword;
          router.push(must ? `/account/password?next=${encodeURIComponent(next)}` : next);
          router.refresh();
        }
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate style={{ display: "grid", gap: 12 }}>
      <div className="seg" aria-label={he.auth.loginTitle} style={{ justifySelf: "start" }}>
        {(["magic", "password"] as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            onClick={() => {
              setTab(t);
              setError(null);
              setSent(false);
            }}
          >
            {t === "magic" ? he.auth.tabMagic : he.auth.tabPassword}
          </button>
        ))}
      </div>
      <BoxedInput id="email" label={he.auth.email} type="email" dir="ltr" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
      {tab === "password" ? <PasswordField value={password} onChange={setPassword} /> : null}
      {error ? <Notice kind="err">{error}</Notice> : null}
      {sent ? <Notice kind="ok">{he.auth.magicSent}</Notice> : null}
      <button type="submit" className="btn primary block" style={{ height: 40 }} disabled={busy || !email}>
        {busy ? he.common.loading : tab === "magic" ? he.auth.sendMagic : he.auth.signIn}
      </button>
      <Link href="/forgot-password" className="mut2" style={{ fontSize: 13 }}>{he.auth.forgot}</Link>
    </form>
  );
}
