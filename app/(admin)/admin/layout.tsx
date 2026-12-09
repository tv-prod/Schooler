import { AppShell } from "@/components/shell/app-shell";
import { adminBadges } from "@/lib/admin-badges";
import { requireAdmin } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAdmin();
  const badges = await adminBadges();
  return (
    <AppShell area="admin" user={{ name: user.name, email: user.email, role: user.role }} badges={badges}>
      {children}
    </AppShell>
  );
}
