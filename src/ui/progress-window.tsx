import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";

export function ProgressWindow({
  id,
  title,
  label = title,
  onClose,
  headerActions,
  children,
}: {
  id: string;
  title: string;
  label?: string;
  onClose: () => void;
  headerActions?: ComponentChildren;
  children: ComponentChildren;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = `${id}-title`;
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.show();
    return () => element?.close();
  }, []);

  return (
    <dialog id={id} ref={dialog} class="progress-window" aria-labelledby={titleId}>
      <header>
        <h2 id={titleId}>{title}</h2>
        {headerActions}
        <button type="button" aria-label={`關閉${label}視窗`} onClick={onClose}>
          ×
        </button>
      </header>
      {children}
    </dialog>
  );
}
