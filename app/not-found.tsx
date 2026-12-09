import Link from "next/link";
import { StateBox } from "@/components/ui/state";
import { he } from "@/lib/i18n/he";

export default function NotFound() {
  return (
    <main id="main">
      <StateBox icon="search" title="העמוד לא נמצא" text="ייתכן שהקישור שגוי או שהתוכן הוסר.">
        <Link className="btn" href="/my">{he.student.myCourses}</Link>
      </StateBox>
    </main>
  );
}
