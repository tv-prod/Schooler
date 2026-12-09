import { Logo } from "@/components/ui/logo";

/** TV OS login layout: centered 340px column, logo mask, h1.h1, p.mut. */
export function AuthFrame({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <main id="main" style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 16 }}>
      <div style={{ width: "min(340px, 100%)" }}>
        <Logo style={{ margin: "0 0 36px" }} />
        <h1 className="h1" style={{ marginBottom: 6 }}>{title}</h1>
        {subtitle ? <p className="mut" style={{ margin: "0 0 24px" }}>{subtitle}</p> : <div style={{ height: 18 }} />}
        {children}
      </div>
    </main>
  );
}
