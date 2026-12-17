import React, { useEffect, useId, useRef, useState } from 'react';
import type { MemberProfile } from '../lib/backend';

interface TaskEditorDialogProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialTitle: string;
  headingLabel: string;
  assignableMembers?: MemberProfile[];
  initialAssignedUserId?: string;
  onClose: () => void;
  onSubmit: (title: string, assignedUserId?: string) => Promise<void>;
}

export const TaskEditorDialog: React.FC<TaskEditorDialogProps> = ({
  open,
  mode,
  initialTitle,
  headingLabel,
  assignableMembers,
  initialAssignedUserId,
  onClose,
  onSubmit,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const inputId = useId();
  const memberSelectId = useId();
  const [title, setTitle] = useState(initialTitle);
  const [assignedUserId, setAssignedUserId] = useState(initialAssignedUserId ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTitle(initialTitle);
    setAssignedUserId(initialAssignedUserId ?? assignableMembers?.[0]?.id ?? '');
    setError(null);
  }, [initialTitle, initialAssignedUserId, assignableMembers, open, mode]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };

    dialog.addEventListener('close', handleClose);

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      const onPointerDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onPointerUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e)) {
          dialog.close();
        }
      };
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
      return () => {
        dialog.removeEventListener('close', handleClose);
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
    };
  }, [onClose]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (trimmed.length < 2) {
      setError('Wpisz co najmniej 2 znaki.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSubmit(trimmed, assignableMembers ? assignedUserId : undefined);
      dialogRef.current?.close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nie udało się zapisać zadania.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="task-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <h1 id={titleId} className="dialog-title">
        {headingLabel}
      </h1>

      <form className="form-stack" onSubmit={handleSave}>
        {mode === 'create' && assignableMembers && assignableMembers.length > 0 && (
          <div className="field-group">
            <label className="field-label" htmlFor={memberSelectId}>
              Dla kogo zadanie?
            </label>
            <select
              id={memberSelectId}
              name="assigned_user_id"
              className="input-control"
              value={assignedUserId}
              onChange={(e) => setAssignedUserId(e.target.value)}
            >
              {assignableMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.displayName} ({m.role === 'admin' ? 'admin domu' : 'domownik'})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="field-group">
          <label className="field-label" htmlFor={inputId}>
            Treść zadania
          </label>
          <input
            id={inputId}
            name="title"
            type="text"
            className="input-control"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="np. Umycie blatu i zlewu"
            minLength={2}
            maxLength={220}
            required
            autoFocus
          />
        </div>

        {error && (
          <div className="alert-error" role="alert">
            {error}
          </div>
        )}

        <div className="dialog-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => dialogRef.current?.close()}
            disabled={saving}
          >
            Anuluj
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Zapisywanie...' : mode === 'create' ? 'Dodaj zadanie' : 'Zapisz zmiany'}
          </button>
        </div>
      </form>
    </dialog>
  );
};
