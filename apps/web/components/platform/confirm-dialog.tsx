'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { ErrorBox } from '@/components/ui';

// Asks before an action and says what will happen
export function ConfirmDialog({
  title,
  children,
  confirm,
  danger = false,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  title: string;
  children: ReactNode;
  confirm: string;
  danger?: boolean;
  busy: boolean;
  error: unknown;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('platform');
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="confirm-title"
      onClose={onClose}
      onCancel={(e) => busy && e.preventDefault()}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-[1.375rem] bg-[var(--card)] p-5 text-[var(--text)] backdrop:bg-black/50"
    >
      <h2 id="confirm-title" className="mb-3 text-lg font-bold break-words">
        {title}
      </h2>
      <div className="mb-5 space-y-2 text-sm">{children}</div>
      <ErrorBox error={error} />
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" autoFocus className="btn btn-secondary flex-1" disabled={busy} onClick={() => ref.current?.close()}>
          {t('cancel')}
        </button>
        <button type="button" className={`btn flex-1 ${danger ? 'bg-red-700 text-white' : 'btn-primary'}`} disabled={busy} onClick={onConfirm}>
          {confirm}
        </button>
      </div>
    </dialog>
  );
}
