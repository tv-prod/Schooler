import { LogoMark } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";

export function AuthFrame({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <main id="main" className="auth-wrap">
      <div style={{ position: "fixed", insetBlockStart: 14, insetInlineEnd: 14 }}>
        <ThemeToggle />
      </div>
      <div className="auth-col">
        <div className="auth-logo"><LogoMark /></div>
        <h1>{title}</h1>
        {subtitle ? <p className="auth-sub">{subtitle}</p> : null}
        {children}
      </div>
    </main>
  );
}
