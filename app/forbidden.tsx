import Link from "next/link";
import { StateBox } from "@/components/ui/state";
import { he } from "@/lib/i18n/he";

export default function Forbidden() {
  return (
    <main id="main">
      <StateBox icon="shield" title={he.admin.forbidden} text={he.admin.forbiddenHelp}>
        <Link className="btn" href="/my">{he.student.myCourses}</Link>
      </StateBox>
    </main>
  );
}
