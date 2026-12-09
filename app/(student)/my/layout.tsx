import { AppShell } from "@/components/shell/app-shell";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser("/my");
  return (
    <AppShell area="student" user={{ name: user.name, email: user.email, role: user.role }}>
      {children}
    </AppShell>
  );
}
