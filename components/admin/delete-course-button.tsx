"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteCourse } from "@/app/(admin)/admin/courses/actions";
import { Icon } from "@/components/ui/icon";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";
import { he } from "@/lib/i18n/he";

const t = he.admin.courses;

export type DeleteCourseInfo = {
  id: string;
  title: string;
  chapters: number;
  lessons: number;
  /** enrollments of any status: they are deleted with the course */
  enrollments: number;
  mappings: number;
};

/** Delete button + confirmation dialog. `compact` = small button for the course cards. */
export function DeleteCourseButton({ course, compact }: { course: DeleteCourseInfo; compact?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [ack, setAck] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const needsAck = course.enrollments > 0;

  const close = () => {
    if (pending) return;
    setOpen(false);
    setAck(false);
    setError(null);
  };

  return (
    <>
      <button
        type="button"
        className={compact ? "btn sm ghost danger" : "btn danger"}
        onClick={() => setOpen(true)}
        data-testid="delete-course"
      >
        <Icon name="trash" size={compact ? 15 : 16} />
        {compact ? t.deleteShort : t.deleteCourse}
        {compact ? <span className="sr">: {course.title}</span> : null}
      </button>
      <Modal
        open={open}
        onClose={close}
        title={t.deleteTitle(course.title)}
        footer={
          <>
            <button type="button" className="btn ghost" onClick={close} disabled={pending}>
              {he.common.cancel}
            </button>
            <button
              type="button"
              className="btn danger"
              disabled={pending || (needsAck && !ack)}
              onClick={() =>
                start(async () => {
                  setError(null);
                  const r = await deleteCourse(course.id, { confirmStudents: ack });
                  if (!r.ok) return setError(r.error);
                  setOpen(false);
                  toast(t.deleteDone(course.title));
                  router.push("/admin/courses");
                  router.refresh();
                })
              }
            >
              <Icon name="trash" size={16} />
              {pending ? he.common.loading : t.deleteConfirm}
            </button>
          </>
        }
      >
        <div className="vstack" style={{ gap: 12 }}>
          <p style={{ margin: 0 }}>{t.deleteWhat}</p>
          <ul className="del-list">
            <li>
              <Icon name="book" size={16} />
              <span>{t.deleteContent(course.chapters, course.lessons)}</span>
            </li>
            {course.mappings > 0 ? (
              <li>
                <Icon name="link" size={16} />
                <span>{t.deleteMappings}</span>
              </li>
            ) : null}
            {needsAck ? (
              <li className="err">
                <Icon name="users" size={16} />
                <span>{t.deleteStudents(course.enrollments)}</span>
              </li>
            ) : null}
          </ul>
          <div className="banner warn">
            <Icon name="alert" size={16} /> {t.deleteNoUndo} {t.deleteDraftTip}
          </div>
          {needsAck ? (
            <label className="check">
              <input type="checkbox" className="cb" checked={ack} onChange={(e) => setAck(e.target.checked)} />
              {t.deleteConfirmStudents(course.enrollments)}
            </label>
          ) : null}
          {error ? (
            <p className="err small" role="alert" style={{ margin: 0 }}>
              {error}
            </p>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
