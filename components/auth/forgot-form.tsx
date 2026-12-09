"use client";

import Link from "next/link";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { he } from "@/lib/i18n/he";

export function ForgotForm() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent" | "error">("idle");
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        setState("busy");
        const { error } = await authClient.requestPasswordReset({ email: email.trim().toLowerCase(), redirectTo: "/reset-password" });
        setState(error && error.status === 429 ? "error" : "sent");
      }}
    >
      <p className="muted" style={{ textAlign: "center" }}>{he.auth.forgotHelp}</p>
      {state === "sent" ? <div className="form-ok" role="status">{he.auth.resetSent}</div> : null}
      {state === "error" ? <div className="form-error" role="alert">{he.auth.tooMany}</div> : null}
      <div className="field">
        <label className="label" htmlFor="email">{he.auth.email}</label>
        <input id="email" type="email" dir="ltr" autoComplete="email" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <button className="btn btn-primary btn-block" disabled={state === "busy" || !email}>{he.auth.sendReset}</button>
      <div style={{ textAlign: "center" }}><Link href="/login" className="small">{he.auth.backToLogin}</Link></div>
    </form>
  );
}
