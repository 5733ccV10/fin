import { useEffect, useRef, useState, type ReactNode } from "react";
import { messageOf } from "../api";
import { refresh } from "../hooks";

type FormDialogProps = {
  title: string;
  submitLabel?: string;
  onClose: () => void;
  onSubmit: () => Promise<void>;
  onDelete?: () => Promise<void>;
  deleteQuestion?: string;
  children: ReactNode;
};

export function FormDialog({
  title,
  submitLabel = "Save",
  onClose,
  onSubmit,
  onDelete,
  deleteQuestion = "Delete this?",
  children,
}: FormDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (dialog.current && !dialog.current.open) {
      dialog.current.showModal();
    }
  }, []);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (problem) {
      setError(messageOf(problem));
      setBusy(false);
      return;
    }
    refresh();
    onClose();
  };

  return (
    <dialog
      ref={dialog}
      className="dialog"
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) void run(onSubmit);
        }}
      >
        <h2>{title}</h2>
        <div className="fields">{children}</div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          {onDelete && (
            <button
              type="button"
              className="button danger"
              disabled={busy}
              onClick={() => {
                if (window.confirm(deleteQuestion)) void run(onDelete);
              }}
            >
              Delete
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="button" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button primary" disabled={busy}>
            {busy ? "Saving…" : submitLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
