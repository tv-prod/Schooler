"use client";

import {
  BookOpen,
  Cable,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  MonitorSmartphone,
  Search,
  Settings,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LogoMark } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { authClient } from "@/lib/auth-client";
import { he } from "@/lib/i18n/he";

type Area = "admin" | "student";
type NavItem = { href: string; label: string; icon: React.ComponentType<{ "aria-hidden"?: boolean }>; exact?: boolean; badgeKey?: string };

const ADMIN_NAV: NavItem[] = [
  { href: "/admin", label: he.admin.nav.dashboard, icon: LayoutDashboard, exact: true },
  { href: "/admin/courses", label: he.admin.nav.courses, icon: BookOpen },
  { href: "/admin/students", label: he.admin.nav.students, icon: Users },
  { href: "/admin/purchases", label: he.admin.nav.purchases, icon: Cable, badgeKey: "failedWebhooks" },
  { href: "/admin/devices", label: he.admin.nav.devices, icon: MonitorSmartphone, badgeKey: "ipAlerts" },
  { href: "/admin/settings", label: he.admin.nav.settings, icon: Settings },
];
const STUDENT_NAV: NavItem[] = [{ href: "/my", label: he.student.myCourses, icon: GraduationCap }];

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
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const nav = area === "admin" ? ADMIN_NAV : STUDENT_NAV;

  // close the mobile drawer on navigation / Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const isActive = (item: NavItem) => (item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`));
  const initials = (user.name || user.email).trim().slice(0, 1).toUpperCase();

  return (
    <div className="shell">
      <aside id="app-sidebar" className="side" data-open={open} aria-label={he.common.menu}>
        <Link href={area === "admin" ? "/admin" : "/my"} className="side-brand" onClick={() => setOpen(false)}>
          <LogoMark />
          <span className="side-brand-text">
            {he.brand.name}
            <span className="side-brand-sub">{area === "admin" ? he.admin.area : he.brand.company}</span>
          </span>
        </Link>
        <nav aria-label={he.common.menu} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {nav.map((item) => {
            const Icon = item.icon;
            const count = item.badgeKey ? badges[item.badgeKey] ?? 0 : 0;
            return (
              <Link key={item.href} href={item.href} className="nav-item" aria-current={isActive(item) ? "page" : undefined} onClick={() => setOpen(false)}>
                <Icon aria-hidden />
                <span>{item.label}</span>
                {count > 0 ? <span className="badge badge-err" aria-label={`${count}`}>{count}</span> : null}
              </Link>
            );
          })}
        </nav>
        <div className="side-foot">
          {user.role === "admin" && area === "admin" ? (
            <Link href="/my" className="nav-item" onClick={() => setOpen(false)}>
              <GraduationCap aria-hidden />
              <span>{he.admin.nav.studentView}</span>
            </Link>
          ) : null}
          {user.role === "admin" && area === "student" ? (
            <Link href="/admin" className="nav-item" onClick={() => setOpen(false)}>
              <LayoutDashboard aria-hidden />
              <span>{he.admin.area}</span>
            </Link>
          ) : null}
          <div className="side-user">
            <span className="avatar" aria-hidden>{initials}</span>
            <span className="grow">
              <span className="truncate" style={{ display: "block", fontSize: 14, fontWeight: 500 }}>{user.name || user.email}</span>
              <span className="truncate ltr muted-2" style={{ display: "block", fontSize: 12 }}>{user.email}</span>
            </span>
          </div>
          <button
            type="button"
            className="nav-item"
            style={{ border: 0, background: "none", font: "inherit", cursor: "pointer", width: "100%" }}
            onClick={async () => {
              await authClient.signOut();
              router.push("/login");
              router.refresh();
            }}
          >
            <LogOut aria-hidden />
            <span>{he.common.logout}</span>
          </button>
        </div>
      </aside>
      {open ? <div className="scrim" onClick={() => setOpen(false)} aria-hidden style={{ zIndex: 39 }} /> : null}

      <div className="main">
        <header className="topbar">
          <button
            type="button"
            className="btn btn-ghost btn-icon menu-btn"
            aria-label={he.common.menu}
            aria-expanded={open}
            aria-controls="app-sidebar"
            onClick={() => setOpen((v) => !v)}
          >
            <Menu aria-hidden />
          </button>
          {area === "admin" ? (
            <form className="topbar-search" action="/admin/students" role="search">
              <Search aria-hidden />
              <label className="sr-only" htmlFor="global-search">{he.common.search}</label>
              <input id="global-search" name="q" className="input" placeholder={`${he.common.search} ${he.admin.nav.students}…`} />
            </form>
          ) : null}
          <div className="topbar-end">
            <ThemeToggle />
            <span className="avatar" title={user.email} aria-hidden>{initials}</span>
          </div>
        </header>
        <main id="main" className="page">
          {children}
        </main>
      </div>
    </div>
  );
}
