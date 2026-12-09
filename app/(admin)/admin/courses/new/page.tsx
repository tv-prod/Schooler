import { CourseForm } from "@/components/admin/course-form";
import { he } from "@/lib/i18n/he";
import { requireAdmin } from "@/lib/session";
import { createCourse } from "../actions";

export const metadata = { title: he.admin.courses.new };

export default async function NewCoursePage() {
  await requireAdmin();
  return (
    <>
      <div className="head">
        <div>
          <h1 className="h1">{he.admin.courses.new}</h1>
          <div className="sub">אחרי השמירה אפשר להוסיף פרקים ושיעורים</div>
        </div>
      </div>
      <CourseForm action={createCourse} submitLabel={he.common.create} />
    </>
  );
}
