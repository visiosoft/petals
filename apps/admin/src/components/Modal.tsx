import { useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { useT } from "../strings";
import { ErrorText } from "./ui";
import { Icon } from "./Icon";

/**
 * Dialog. Closes on Escape and backdrop click.
 * With `onSubmit`, the body is a form and the footer shows Cancel + a submit button.
 */
export function Modal({
  open,
  title,
  onClose,
  children,
  footer,
  width = 520,
  onSubmit,
  submitLabel,
  busy,
  error,
  danger,
  submitDisabled,
}: {
  open: boolean;
  title: ReactNode;
  onClose: () => void;
  children?: ReactNode;
  footer?: ReactNode;
  width?: number;
  onSubmit?: () => unknown;
  submitLabel?: ReactNode;
  busy?: boolean;
  error?: string | null;
  danger?: boolean;
  submitDisabled?: boolean;
}) {
  const tr = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const first = ref.current?.querySelector<HTMLElement>("input, select, textarea, button:not(.modal-x)");
    first?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;

  const body = (
    <>
      <div className="modal-body">
        {children}
        <ErrorText error={error} />
      </div>
      {(footer || onSubmit) && (
        <div className="modal-foot">
          {footer ?? (
            <>
              <button type="button" className="btn ghost" onClick={onClose}>
                {tr("c.cancel")}
              </button>
              <button type="submit" className={`btn ${danger ? "danger" : "primary"}`} disabled={busy || submitDisabled}>
                {busy ? tr("c.saving") : submitLabel ?? tr("c.save")}
              </button>
            </>
          )}
        </div>
      )}
    </>
  );

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" style={{ maxWidth: width }} ref={ref}>
        <div className="modal-head">
          <h2 className="h3">{title}</h2>
          <button type="button" className="modal-x" onClick={onClose} aria-label={tr("c.close")}>
            <Icon name="x" size={18} />
          </button>
        </div>
        {onSubmit ? (
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              void onSubmit();
            }}
          >
            {body}
          </form>
        ) : (
          body
        )}
      </div>
    </div>
  );
}
