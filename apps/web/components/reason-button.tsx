'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Star } from '@/components/ui';

// The common reasons of each question. They are texts under "reasons" in the message files.
const COMMON = {
  rejectPayment: ['notArrived', 'wrongAmount', 'wrongReference'],
  cancelPayment: ['mistake', 'wrongAmount', 'twice'],
  rejectOrder: ['notAvailable', 'latePayment', 'farAway'],
  orderProblem: ['damaged', 'notFound', 'strangeOrder'],
  cancelOrder: ['customerAsked', 'notAvailable', 'twice'],
} as const;

// A button for an action that needs a reason (C-10). It opens a small window: tap a common reason or write one.
// Without a reason nothing is sent, and the window says why.
export function ReasonButton({ kind, label, send = label, className, disabled, onReason }: { kind: keyof typeof COMMON; label: string; send?: string; className: string; disabled?: boolean; onReason: (reason: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} disabled={disabled} onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && (
        <ReasonDialog
          kind={kind}
          label={send}
          onClose={() => setOpen(false)}
          onReason={(r) => {
            setOpen(false);
            onReason(r);
          }}
        />
      )}
    </>
  );
}

function ReasonDialog({ kind, label, onReason, onClose }: { kind: keyof typeof COMMON; label: string; onReason: (reason: string) => void; onClose: () => void }) {
  const t = useTranslations('reasons');
  const tC = useTranslations('app');
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  useEffect(() => ref.current?.showModal(), []);

  function send(e: FormEvent) {
    e.preventDefault();
    if (reason.trim()) return onReason(reason.trim());
    setMissing(true);
    field.current?.focus();
  }
  function change(text: string) {
    setReason(text);
    setMissing(false);
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      onClose={onClose}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-[1.375rem] bg-[var(--card)] p-5 text-start text-[var(--text)] backdrop:bg-black/50"
    >
      <form onSubmit={send} noValidate className="space-y-4">
        <div>
          <h2 id={`${id}-title`} className="text-lg font-bold">
            {t(kind)}
          </h2>
          <p className="muted text-sm">{t(`${kind}_help`)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {COMMON[kind].map((x) => (
            <button key={x} type="button" className="chip" aria-pressed={reason === t(x)} onClick={() => change(t(x))}>
              {t(x)}
            </button>
          ))}
        </div>
        <label className="block space-y-1">
          <span className="text-sm font-medium">
            {t('reason')}
            <Star />
          </span>
          <textarea ref={field} className="field" rows={3} maxLength={500} required aria-invalid={missing || undefined} value={reason} onChange={(e) => change(e.target.value)} />
          {missing && (
            <span role="alert" className="text-sm text-red-600">
              {t('missing')}
            </span>
          )}
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-secondary flex-1" onClick={() => ref.current?.close()}>
            {tC('back')}
          </button>
          <button type="submit" className="btn flex-1 bg-red-700 text-white">
            {label}
          </button>
        </div>
      </form>
    </dialog>
  );
}
