"use client";

import { Icon } from "@/components/ui/icon";
import { deleteCourse } from "@/app/(admin)/admin/courses/actions";
import { toast } from "@/components/ui/toast";
import { he } from "@/lib/i18n/he";

export function DeleteCourseButton({ courseId }: { courseId: string }) {
  return (
    <button
      type="button"
      className="btn danger"
      onClick={async () => {
        if (!confirm(he.common.confirmDelete)) return;
        const r = await deleteCourse(courseId);
        if (r && !r.ok) toast(r.error, "err");
      }}
    >
      <Icon name="trash" size={16} />
      {he.admin.courses.deleteCourse}
    </button>
  );
}
