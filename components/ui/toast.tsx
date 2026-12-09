"use client";

import { useEffect, useState } from "react";

type ToastItem = { id: number; text: string; kind: "ok" | "err" };
const EVT = "tv-toast";

/** Fire a toast from any client component. */
export function toast(text: string, kind: "ok" | "err" = "ok") {
  window.dispatchEvent(new CustomEvent<Omit<ToastItem, "id">>(EVT, { detail: { text, kind } }));
}

export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => {
    let n = 0;
    const on = (e: Event) => {
      const detail = (e as CustomEvent<Omit<ToastItem, "id">>).detail;
      const id = ++n;
      setItems((xs) => [...xs, { id, ...detail }]);
      setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 3600);
    };
    window.addEventListener(EVT, on);
    return () => window.removeEventListener(EVT, on);
  }, []);
  return (
    <div className="toast-root" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={t.kind === "err" ? "toast toast-err" : "toast"}>
          {t.text}
        </div>
      ))}
    </div>
  );
}
