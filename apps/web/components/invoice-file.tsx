'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { getPdf } from '@/lib/api';
import { ErrorBox } from './ui';
import { Icon } from './icon';

function save(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// ACC-07, CUS-11: the invoice as a PDF, on WhatsApp, or on paper (C-115).
// The person chooses the chat and sends it. The app sends nothing (C-46).
export function InvoiceFile({ id, number, wholesaler, customerPhone }: { id: string; number: string; wholesaler: string; customerPhone: string | null }) {
  const t = useTranslations('billing');
  const made = useRef<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // "again": the phone wants a new tap after the wait. "attach": this browser cannot give a file to WhatsApp.
  const [next, setNext] = useState<'again' | 'attach' | null>(null);

  async function withFile(use: (f: File) => void | Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      made.current ??= await getPdf(`/invoices/${id}/pdf`, `${number}.pdf`);
      await use(made.current);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  async function share(file: File) {
    if (!navigator.canShare?.({ files: [file] })) {
      save(file);
      return setNext('attach');
    }
    try {
      await navigator.share({ files: [file] });
      setNext(null);
    } catch (e) {
      const why = (e as Error).name;
      // The person closed the list
      if (why === 'AbortError') return setNext(null);
      // Refused twice: this browser does not really share files
      if (why === 'NotAllowedError' && next !== 'again') return setNext('again');
      save(file);
      setNext('attach');
    }
  }

  const chat = `https://wa.me/${customerPhone ? '2' + customerPhone : ''}?text=${encodeURIComponent(t('whatsappText', { number, wholesaler }))}`;
  return (
    <div className="no-print space-y-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void withFile(share)}>
          {t(next === 'again' ? 'tapAgain' : 'whatsapp')}
        </button>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void withFile(save)}>
          <Icon name="invoice" size={18} /> {t('pdf')}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
          <Icon name="print" size={18} /> {t('print')}
        </button>
      </div>
      <p role="status" className="muted text-sm">
        {busy && t('makingPdf')}
        {!busy && next === 'attach' && (
          <>
            {t('attachIt', { file: `${number}.pdf` })}{' '}
            <a href={chat} target="_blank" rel="noreferrer" className="font-semibold underline">
              {t('openWhatsapp')}
            </a>
          </>
        )}
      </p>
      <ErrorBox error={error} />
    </div>
  );
}
