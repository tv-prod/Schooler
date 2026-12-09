import { SearchX } from "lucide-react";
import Link from "next/link";
import { he } from "@/lib/i18n/he";

export default function NotFound() {
  return (
    <main id="main" className="state-box">
      <div className="state-icon"><SearchX aria-hidden /></div>
      <h1>העמוד לא נמצא</h1>
      <p className="muted">ייתכן שהקישור שגוי או שהתוכן הוסר.</p>
      <Link className="btn" href="/my">{he.student.myCourses}</Link>
    </main>
  );
}
