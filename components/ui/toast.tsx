"use client";

import { useEffect, useRef, useState } from "react";

const EVT = "tv-toast";
type Detail = { msg: string; kind: "ok" | "err" };

/** Fire a toast from any client component (TV OS: one toast at a time). */
export function toast(msg: string, kind: "ok" | "err" = "ok") {
  window.dispatchEvent(new CustomEvent<Detail>(EVT, { detail: { msg, kind } }));
}

export function Toaster() {
  const [state, setState] = useState<(Detail & { id: number }) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<Detail>).detail;
      if (timer.current) clearTimeout(timer.current);
      setState({ ...d, id: Date.now() });
      timer.current = setTimeout(() => setState(null), d.kind === "err" ? 6000 : 3200);
    };
    window.addEventListener(EVT, on);
    return () => window.removeEventListener(EVT, on);
  }, []);
  return state ? (
    <div key={state.id} role="status" className={"toast" + (state.kind === "err" ? " err" : "")}>
      {state.msg}
    </div>
  ) : null;
}
