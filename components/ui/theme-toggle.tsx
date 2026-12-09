"use client";

import { useSyncExternalStore } from "react";
import { Icon } from "@/components/ui/icon";
import { he } from "@/lib/i18n/he";

const readTheme = () => (document.documentElement.dataset.theme === "light" ? ("light" as const) : ("dark" as const));
function subscribeTheme(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => mo.disconnect();
}

/** Same behaviour as TV OS useTheme(): no data-theme = dark; stored under "tvos-theme". */
export function useTheme() {
  const theme = useSyncExternalStore(subscribeTheme, readTheme, () => "dark" as const);
  const toggle = () => {
    const t = theme === "dark" ? "light" : "dark";
    if (t === "light") document.documentElement.dataset.theme = "light";
    else delete document.documentElement.dataset.theme;
    try {
      localStorage.setItem("tvos-theme", t);
    } catch {
      /* private mode */
    }
  };
  return { theme, toggle };
}

/** Sidebar-footer theme button, as in the TV OS Shell. */
export function ThemeToggle({ className = "btn ghost sm foot-btn", style }: { className?: string; style?: React.CSSProperties }) {
  const { theme, toggle } = useTheme();
  return (
    <button type="button" className={className} style={{ justifyContent: "flex-start", marginInline: -10, ...style }} onClick={toggle}>
      <Icon name={theme === "dark" ? "sun" : "moon"} size={16} />
      {theme === "dark" ? he.common.themeLight : he.common.themeDark}
    </button>
  );
}
