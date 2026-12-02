import type { ComponentChildren } from "preact";
import { useId, useLayoutEffect, useRef, useState } from "preact/hooks";

interface TransactionDialogProps {
  title: string;
  children: ComponentChildren;
  confirmationControls?: ComponentChildren;
  onConfirm: (confirmationId: symbol) => string;
  onClose: () => void;
  trigger: HTMLElement;
  saveWarning?: string | null;
}

export function TransactionDialog({
  title,
  children,
  confirmationControls,
  onConfirm,
  onClose,
  trigger,
  saveWarning,
}: TransactionDialogProps) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const finish = useRef<HTMLButtonElement>(null);
  const [confirmationId] = useState(() => Symbol());
  const [result, setResult] = useState<string>();
  const submitted = useRef(false);

  useLayoutEffect(() => {
    // Some touch browsers do not focus buttons on tap. Let the dialog remember the invoker.
    trigger.focus();
    dialog.current?.showModal();
    cancel.current?.focus();
  }, [trigger]);

  useLayoutEffect(() => {
    if (result !== undefined) finish.current?.focus();
  }, [result]);

  function close(event: Event) {
    // Native close events arrive later. Clear this confirmation before the trigger can reopen it.
    event.preventDefault();
    dialog.current?.close();
    onClose();
  }

  return (
    <dialog ref={dialog} class="transaction-dialog" aria-labelledby={titleId} onCancel={close}>
      <h1 id={titleId}>{title}</h1>
      <div class="transaction-preview">
        {children}
        {result === undefined && confirmationControls}
      </div>
      <div role="status">{result}</div>
      {saveWarning && <p role="alert">{saveWarning}</p>}
      <form class="transaction-actions" method="dialog" onSubmit={close}>
        {result === undefined ? (
          <>
            <button ref={cancel} type="submit">
              取消
            </button>
            <button
              type="button"
              onClick={() => {
                if (submitted.current) return;
                submitted.current = true;
                setResult(onConfirm(confirmationId));
              }}
            >
              確認
            </button>
          </>
        ) : (
          <button ref={finish} type="submit">
            完成
          </button>
        )}
      </form>
    </dialog>
  );
}
