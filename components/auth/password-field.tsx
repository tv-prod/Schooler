"use client";

import { useState } from "react";
import { he } from "@/lib/i18n/he";

/** Same as TV OS PasswordField: .fld.boxed, height 40, eye toggle. Controlled variant. */
export function PasswordField({
  id = "password",
  label = he.auth.password,
  value,
  onChange,
  autoComplete = "current-password",
  autoFocus,
}: {
  id?: string;
  label?: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete?: string;
  autoFocus?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <div style={{ position: "relative" }}>
      <label className="sr" htmlFor={id}>{label}</label>
      <input
        id={id}
        name={id}
        type={show ? "text" : "password"}
        className="fld boxed"
        placeholder={label}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        required
        dir="ltr"
        spellCheck={false}
        autoCapitalize="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ height: 40, paddingInlineEnd: 44 }}
      />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        aria-pressed={show}
        aria-label={show ? "הסתרת הסיסמה" : "הצגת הסיסמה"}
        title={show ? "הסתרה" : "הצגה"}
        style={{ position: "absolute", insetBlock: 0, right: 0, width: 40, display: "grid", placeItems: "center", color: "var(--mut)" }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
          <circle cx="12" cy="12" r="3" />
          {show && <path d="M3 3l18 18" />}
        </svg>
      </button>
    </div>
  );
}

/** Boxed text input (email etc.) with a visually-hidden label, like the TV OS login. */
export function BoxedInput({
  id,
  label,
  ...rest
}: { id: string; label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label className="sr" htmlFor={id}>{label}</label>
      <input id={id} name={id} className="fld boxed" placeholder={label} style={{ height: 40 }} {...rest} />
    </div>
  );
}

/** Inline notice used on auth screens: p.err for errors (TV OS), p.ok / p.warn for others. */
export function Notice({ kind, children }: { kind: "err" | "ok" | "warn"; children: React.ReactNode }) {
  return (
    <p className={kind} role={kind === "err" ? "alert" : "status"} style={{ margin: 0, fontSize: 14 }}>
      {children}
    </p>
  );
}
