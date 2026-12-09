"use client";

import Link from "next/link";
import { useState } from "react";
import { BoxedInput, Notice } from "@/components/auth/password-field";
import { authClient } from "@/lib/auth-client";
import { he } from "@/lib/i18n/he";

export function ForgotForm() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent" | "error">("idle");
  return (
    <form
      style={{ display: "grid", gap: 12 }}
      onSubmit={async (e) => {
        e.preventDefault();
        setState("busy");
        const { error } = await authClient.requestPasswordReset({ email: email.trim().toLowerCase(), redirectTo: "/reset-password" });
        setState(error && error.status === 429 ? "error" : "sent");
      }}
    >
      <BoxedInput id="email" label={he.auth.email} type="email" dir="ltr" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
      {state === "sent" ? <Notice kind="ok">{he.auth.resetSent}</Notice> : null}
      {state === "error" ? <Notice kind="err">{he.auth.tooMany}</Notice> : null}
      <button className="btn primary block" style={{ height: 40 }} disabled={state === "busy" || !email}>{he.auth.sendReset}</button>
      <Link href="/login" className="mut2" style={{ fontSize: 13 }}>{he.auth.backToLogin}</Link>
    </form>
  );
}
