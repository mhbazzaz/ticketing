import { createPortal } from "react-dom";
import {
  useLayoutEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { X } from "lucide-react";

export function Modal({
  title,
  children,
  close,
  compact = false,
  busy = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  compact?: boolean;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const trigger = document.activeElement;
    dialog.showModal();
    dialog
      .querySelector<HTMLElement>(
        "[data-initial-focus], .modal-body input:not([type=hidden]), .modal-body select",
      )
      ?.focus();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus({ preventScroll: true });
    };
  }, []);
  return createPortal(
    <dialog
      ref={ref}
      className={compact ? "modal compact" : "modal"}
      aria-labelledby={heading}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <header className="row">
        <h2 id={heading}>{title}</h2>
        <button aria-label="بستن" type="button" onClick={close} disabled={busy}>
          <X />
        </button>
      </header>
      {children}
    </dialog>,
    document.body,
  );
}

export function Confirm({
  action,
  title,
  description,
  onConfirm,
  danger = true,
}: {
  action: string;
  title: string;
  description: string;
  onConfirm: () => void;
  danger?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <button
        type="button"
        className={danger ? "remove" : "secondary"}
        onClick={() => setOpen(true)}
      >
        {action}
      </button>
      {open && (
        <Modal title={title} close={close} compact>
          <div className="modal-body">
            <p>{description}</p>
          </div>
          <footer>
            <button type="button" data-initial-focus onClick={close}>
              انصراف
            </button>
            <button
              type="button"
              className={danger ? "primary destructive" : "primary"}
              onClick={() => {
                close();
                onConfirm();
              }}
            >
              {action}
            </button>
          </footer>
        </Modal>
      )}
    </>
  );
}
