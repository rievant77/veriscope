import React, { useEffect, useRef } from 'react';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
  busy?: boolean;
}

/**
 * Accessible native <dialog> destructive confirmation modal.
 * Places autoFocus on the safe Cancel action per modern-web-guidance (dialog).
 */
export function ConfirmDialog({
  isOpen,
  title,
  description,
  confirmLabel,
  onConfirm,
  onCancel,
  busy = false,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="confirm-dialog-title"
      onClose={onCancel}
    >
      <div className="p-6 space-y-4">
        <div
          className="flex items-center gap-2.5 pb-3 border-b"
          style={{ borderColor: 'var(--border-color)' }}
        >
          <span className="wat-chip-crit">KONFIRMASI</span>
          <h1 id="confirm-dialog-title" className="text-base font-bold m-0">
            {title}
          </h1>
        </div>

        <p className="text-sm m-0" style={{ color: 'var(--text-muted)' }}>
          {description}
        </p>

        <div
          className="flex flex-wrap justify-end gap-3 pt-3 border-t"
          style={{ borderColor: 'var(--border-color)' }}
        >
          <button
            type="button"
            autoFocus
            disabled={busy}
            onClick={onCancel}
            className="wat-btn-secondary text-sm"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="wat-btn-primary text-sm"
          >
            {busy ? 'Memproses...' : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
