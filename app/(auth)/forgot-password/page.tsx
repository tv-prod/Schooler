import { AuthFrame } from "@/components/auth/auth-frame";
import { ForgotForm } from "@/components/auth/forgot-form";
import { he } from "@/lib/i18n/he";

export const metadata = { title: he.auth.forgotTitle };

export default function ForgotPage() {
  return (
    <AuthFrame title={he.auth.forgotTitle} subtitle={he.auth.forgotHelp}>
      <ForgotForm />
    </AuthFrame>
  );
}
