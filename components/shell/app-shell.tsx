"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { authClient } from "@/lib/auth-client";
import { he } from "@/lib/i18n/he";

type Area = "admin" | "student";
type NavItem = { href: string; label: string; icon: IconName; exact?: boolean; badgeKey?: string };

const ADMIN_NAV: NavItem[] = [
  { href: "/admin", label: he.admin.nav.dashboard, icon: "dashboard", exact: true },
  { href: "/admin/courses", label: he.admin.nav.courses, icon: "book" },
  { href: "/admin/students", label: he.admin.nav.students, icon: "users" },
  { href: "/admin/purchases", label: he.admin.nav.purchases, icon: "card", badgeKey: "failedWebhooks" },
  { href: "/admin/devices", label: he.admin.nav.devices, icon: "devices", badgeKey: "ipAlerts" },
  { href: "/admin/setup", label: he.admin.nav.setup, icon: "tasks" },
  { href: "/admin/settings", label: he.admin.nav.settings, icon: "settings" },
];
const STUDENT_NAV: NavItem[] = [{ href: "/my", label: he.student.myCourses, icon: "graduation" }];

/** Same structure and classes as the TV OS Shell (aside.side › .logo › .nav, header.top › .search, main.page). */
export function AppShell({
  area,
  user,
  badges = {},
  children,
}: {
  area: Area;
  user: { name: string; email: string; role: "admin" | "student" };
  badges?: Record<string, number>;
  children: React.ReactNode;
}) {
  const path = usePathname();
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const nav = area === "admin" ? ADMIN_NAV : STUDENT_NAV;
  const [prevPath, setPrevPath] = useState(path);
  if (prevPath !== path) {
    setPrevPath(path);
    setMenu(false);
  }
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menu]);

  const active = (n: NavItem) => (n.exact ? path === n.href : path === n.href || path.startsWith(`${n.href}/`));
  const logout = async () => {
    await authClient.signOut();
    router.push("/login");
    router.refresh();
  };

  return (
    <div className="shell">
      <aside id="app-side" className={"side" + (menu ? " open" : "")} aria-label={he.common.menu}>
        <Link href={area === "admin" ? "/admin" : "/my"} className="logo" aria-label={`${he.brand.name} · ראשי`} />
        {area === "admin" ? (
          <Link href="/admin/courses/new" className="btn primary block newbtn">
            <Icon name="plus" size={16} />
            {he.admin.courses.new}
          </Link>
        ) : null}
        <nav className="nav" aria-label={he.common.menu}>
          {nav.map((n) => {
            const count = n.badgeKey ? badges[n.badgeKey] ?? 0 : 0;
            return (
              <Link key={n.href} href={n.href} aria-current={active(n) ? "page" : undefined}>
                <span className="nav-l">
                  <Icon name={n.icon} />
                  {n.label}
                </span>
                {count > 0 ? <span className="count num hot">{count}</span> : null}
              </Link>
            );
          })}
        </nav>
        <div className="side-foot">
          {user.role === "admin" ? (
            <Link href={area === "admin" ? "/my" : "/admin"} className="btn ghost sm foot-btn" style={{ justifyContent: "flex-start", marginInline: -10 }}>
              <Icon name={area === "admin" ? "graduation" : "dashboard"} size={16} />
              {area === "admin" ? he.admin.nav.studentView : he.admin.area}
            </Link>
          ) : null}
          <Link href="/account/password" className="btn ghost sm foot-btn" style={{ justifyContent: "flex-start", marginInline: -10 }}>
            <Icon name="key" size={16} />
            {he.auth.changeTitle}
          </Link>
          <ThemeToggle />
          <button type="button" className="mut2 ell" style={{ fontSize: 13, textAlign: "start" }} onClick={logout} title={user.email}>
            {(user.name || user.email) + " · " + he.common.logout}
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="top">
          <button
            type="button"
            className="btn ghost sm menu-btn"
            onClick={() => setMenu((v) => !v)}
            aria-expanded={menu}
            aria-controls="app-side"
            aria-label={he.common.menu}
          >
            <Icon name="menu" />
          </button>
          {area === "admin" ? (
            <form className="search" role="search" action="/admin/students">
              <label htmlFor="q" className="sr">{he.common.search}</label>
              <svg className="s-ic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.500-3.500" />
              </svg>
              <input id="q" name="q" autoComplete="off" placeholder={he.admin.searchPlaceholder} />
              <kbd>/</kbd>
            </form>
          ) : (
            <span className="mut" style={{ fontSize: 14 }}>{he.brand.name}</span>
          )}
        </header>
        <main id="main" className="page">
          {children}
        </main>
      </div>
      {menu ? <div className="overlay" style={{ zIndex: 44, padding: 0 }} onClick={() => setMenu(false)} aria-hidden /> : null}
      <SlashFocus />
    </div>
  );
}

/** "/" focuses the search box, as in TV OS. */
function SlashFocus() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
        const q = document.getElementById("q");
        if (q) {
          e.preventDefault();
          q.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return null;
}
