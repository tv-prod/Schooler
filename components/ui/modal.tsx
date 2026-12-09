"use client";

import { useEffect, useId, useRef } from "react";
import { Icon } from "@/components/ui/icon";
import { he } from "@/lib/i18n/he";

/**
 * TV OS modal: .overlay (closes on mousedown on itself) > .modal[role=dialog] > h2.h1 … buttons row.
 * Pass onSubmit to render the dialog as a <form> (TV OS pattern), footer = buttons (primary first).
 */
export function Modal({
  title,
  open,
  onClose,
  children,
  footer,
  onSubmit,
  wide,
}: {
  title: string;
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  onSubmit?: (e: React.FormEvent<HTMLFormElement>) => void;
  wide?: boolean;
}) {
  const titleId = useId();
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("input,select,textarea,button:not([data-close])")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, [open, onClose]);
  if (!open) return null;
  const inner = (
    <>
      <h2 id={titleId} className="h1" style={{ paddingInlineEnd: 36 }}>{title}</h2>
      <button type="button" data-close className="btn ghost sm icon x" onClick={onClose} aria-label={he.common.close}>
        <Icon name="x" size={16} />
      </button>
      {children}
      {footer ? <div className="foot">{footer}</div> : null}
    </>
  );
  const common = {
    className: "modal",
    role: "dialog",
    "aria-modal": true,
    "aria-labelledby": titleId,
    style: wide ? { width: "min(720px, 100%)" } : undefined,
  } as const;
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      {onSubmit ? (
        <form ref={ref as React.RefObject<HTMLFormElement>} {...common} onSubmit={onSubmit}>{inner}</form>
      ) : (
        <div ref={ref as React.RefObject<HTMLDivElement>} {...common}>{inner}</div>
      )}
    </div>
  );
}
