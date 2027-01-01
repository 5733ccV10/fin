import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type SubmitEvent,
} from "react";
import { api, messageOf } from "../api";
import { refresh } from "../hooks";
import { tabNumber } from "../keyboard";
import { createStore, say, useStore } from "../store";

type OpenDialog = { id: number; draw: (close: () => void) => ReactNode };

const openDialog = createStore<OpenDialog | undefined>(undefined);
let lastId = 0;

function closeDialog(id: number) {
  if (openDialog.get()?.id === id) openDialog.set(undefined);
}

export function showDialog(draw: OpenDialog["draw"]) {
  lastId += 1;
  openDialog.set({ id: lastId, draw });
}

export function DialogHost() {
  const dialog = useStore(openDialog);
  if (!dialog) return null;
  return <Fragment key={dialog.id}>{dialog.draw(() => closeDialog(dialog.id))}</Fragment>;
}

function controlsOf(root: HTMLElement): HTMLElement[] {
  return [
    ...root.querySelectorAll<HTMLElement>(
      'input:not([type="radio"]), input[type="radio"]:checked, select',
    ),
  ];
}

function enter(control: HTMLElement | undefined) {
  control?.focus();
  if (control instanceof HTMLInputElement && control.type === "text") control.select();
}

function useAction(onClose: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (action: () => Promise<void>, done: string) => {
    if (busy) return;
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
    say(done);
  };
  return { busy, error, setError, run };
}

export function Modal({
  title,
  start = 0,
  onClose,
  onKeyDown,
  children,
}: {
  title: string;
  start?: number;
  onClose: () => void;
  onKeyDown?: (key: string) => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const before = document.activeElement;
    element.showModal();
    enter(element.querySelector<HTMLElement>("[data-start]") ?? controlsOf(element)[start]);
    return () => {
      element.close();
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, [start]);

  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
        onKeyDown?.(event.key.toLowerCase());
      }}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={(event) => {
        if (!event.currentTarget.open) onClose();
      }}
    >
      <h2>{title}</h2>
      <div className="inside">{children}</div>
    </dialog>
  );
}

export function FormDialog({
  title,
  submitLabel = "Save",
  done = "Saved.",
  start,
  onClose,
  onSubmit,
  children,
}: {
  title: string;
  submitLabel?: string;
  done?: string;
  start?: number;
  onClose: () => void;
  onSubmit: () => Promise<void>;
  children: ReactNode;
}) {
  const { busy, error, setError, run } = useAction(onClose);

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const wrong = event.currentTarget.querySelector<HTMLInputElement | HTMLSelectElement>(
      "input:invalid, select:invalid",
    );
    if (wrong) {
      const label = wrong.labels?.[0]?.querySelector(".field-label")?.textContent ?? "One field";
      setError(`${label}: ${wrong.validationMessage}`);
      enter(wrong);
      return;
    }
    void run(onSubmit, done);
  };

  const switchTab = (event: KeyboardEvent<HTMLFormElement>) => {
    const tabs = event.currentTarget.querySelectorAll<HTMLInputElement>(".segments input");
    const tab = tabs[tabNumber(event) - 1];
    if (!tab) return;
    event.preventDefault();
    tab.click();
    tab.focus();
  };

  const nextField = (event: KeyboardEvent<HTMLFormElement>) => {
    switchTab(event);
    if (event.key !== "Enter" || event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    if (event.repeat) return;
    const controls = controlsOf(event.currentTarget);
    const next = controls[controls.indexOf(event.target as HTMLElement) + 1];
    if (event.ctrlKey || !next) {
      event.currentTarget.requestSubmit();
    } else {
      enter(next);
    }
  };

  return (
    <Modal title={title} start={start} onClose={() => !busy && onClose()}>
      <form noValidate onSubmit={submit} onKeyDown={nextField}>
        {children}
        <p className="problem" role="alert">
          {error}
        </p>
        <div className="buttons">
          <button type="submit" className="main" aria-disabled={busy}>
            {busy ? "Saving…" : submitLabel}
          </button>
          <button type="button" aria-disabled={busy} onClick={() => !busy && onClose()}>
            Cancel
          </button>
        </div>
        <p className="keys">
          <kbd>Enter</kbd>next field <kbd>Ctrl+Enter</kbd>save <kbd>Esc</kbd>cancel
        </p>
      </form>
    </Modal>
  );
}

export function ConfirmDialog({
  title,
  confirmLabel = "Delete",
  done,
  onClose,
  onConfirm,
  children,
}: {
  title: string;
  confirmLabel?: string;
  done: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  children: ReactNode;
}) {
  const { busy, error, run } = useAction(onClose);
  const confirm = () => void run(onConfirm, done);
  const cancel = () => !busy && onClose();

  return (
    <Modal
      title={title}
      onClose={cancel}
      onKeyDown={(key) => {
        if (key === "y") confirm();
        if (key === "n") cancel();
      }}
    >
      <p>{children}</p>
      <p className="problem" role="alert">
        {error}
      </p>
      <div className="buttons">
        <button type="button" aria-disabled={busy} onClick={confirm}>
          <kbd>Y</kbd>
          {confirmLabel}
        </button>
        <button type="button" className="main" data-start aria-disabled={busy} onClick={cancel}>
          <kbd>N</kbd>Cancel
        </button>
      </div>
    </Modal>
  );
}

export function confirmDelete(title: string, question: string, path: string) {
  showDialog((close) => (
    <ConfirmDialog
      title={title}
      done="Deleted. You can restore it on the Deleted page."
      onClose={close}
      onConfirm={() => api.remove(path)}
    >
      {question}
    </ConfirmDialog>
  ));
}
