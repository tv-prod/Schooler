import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { he } from "@/lib/i18n/he";

export default function Forbidden() {
  return (
    <main id="main" className="state-box">
      <div className="state-icon"><ShieldAlert aria-hidden /></div>
      <h1>{he.admin.forbidden}</h1>
      <p className="muted">{he.admin.forbiddenHelp}</p>
      <Link className="btn" href="/my">{he.student.myCourses}</Link>
    </main>
  );
}
