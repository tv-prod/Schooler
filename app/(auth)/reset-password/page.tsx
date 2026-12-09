import Link from "next/link";
import { AuthFrame } from "@/components/auth/auth-frame";
import { NewPasswordForm } from "@/components/auth/new-password-form";
import { he } from "@/lib/i18n/he";

export const metadata = { title: he.auth.resetTitle };

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const { token, error } = await searchParams;
  return (
    <AuthFrame title={he.auth.resetTitle}>
      {!token || error ? (
        <>
          <div className="form-error" role="alert">{he.auth.linkInvalid}</div>
          <Link href="/forgot-password" className="btn btn-block">{he.auth.forgot}</Link>
        </>
      ) : (
        <NewPasswordForm mode="reset" token={token} />
      )}
    </AuthFrame>
  );
}
