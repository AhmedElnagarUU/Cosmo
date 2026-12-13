'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { SHORTAGE_MAX_TEXT, type AiBlockReason, type ReadShortageListResult } from '@cosmo/shared';
import { get, post } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { ErrorBox, Loading } from '@/components/ui';

// Sub-plan 11, step 2: a photo of a written list, or pasted text, becomes shortage list rows
// (CUS-17, SAL-06). onRows gets the same rows the sheet upload produces, so the step 1 upload
// page can pass them to the same matching request and review screen.
// The photo is made smaller in the browser, sent once, and not kept (C-96).

// The longest side of the photo sent. Enough to read handwriting, and keeps the upload small on a phone.
const MAX_SIDE = 2000;

async function photoToJpeg(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
  return dataUrl.slice(dataUrl.indexOf(',') + 1);
}

// hideWhenUnavailable: show nothing when AI is off or at its limit, for pages that offer a sheet anyway
export function ShortageListReader({
  onRows,
  hideWhenUnavailable = false,
}: {
  onRows: (result: ReadShortageListResult) => void | Promise<void>;
  hideWhenUnavailable?: boolean;
}) {
  const t = useTranslations('ai');
  const status = useLoad(() => get<{ available: boolean; reason: AiBlockReason | null }>('/ai/status'));
  const [mode, setMode] = useState<'photo' | 'paste'>('photo');
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [localError, setLocalError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  if (status.loading && !status.data) return hideWhenUnavailable ? null : <Loading />;
  if (status.error) return hideWhenUnavailable ? null : <ErrorBox error={status.error} />;
  if (status.data && !status.data.available) {
    if (hideWhenUnavailable) return null;
    return (
      <p role="note" className="rounded-lg border border-[var(--line)] px-3 py-2 text-sm">
        {t(`unavailable.${status.data.reason ?? 'off'}`)}
      </p>
    );
  }

  async function read() {
    setError(null);
    setLocalError('');
    let body: unknown;
    if (mode === 'paste') {
      if (text.trim() === '') return;
      if (text.length > SHORTAGE_MAX_TEXT) return setLocalError(t('errTooLong', { max: SHORTAGE_MAX_TEXT }));
      body = { text };
    } else {
      if (!photo) return fileInput.current?.click();
      try {
        body = { image: { mediaType: 'image/jpeg', data: await photoToJpeg(photo) } };
      } catch {
        return setLocalError(t('errImage'));
      }
    }
    setBusy(true);
    try {
      const read = await post<ReadShortageListResult>('/shortage-lists/read', body);
      await onRows(read);
      setPhoto(null);
      setText('');
      if (fileInput.current) fileInput.current.value = '';
    } catch (e) {
      setError(e);
      // The switch or the limit may have changed: show the reason instead of the form
      await status.reload();
    } finally {
      setBusy(false);
    }
  }

  const tab = (m: 'photo' | 'paste') =>
    `rounded-lg px-3 py-1.5 text-sm ${mode === m ? 'bg-teal-50 font-semibold text-teal-800 dark:bg-teal-950 dark:text-teal-100' : 'hover:bg-black/5'}`;

  return (
    <div className="space-y-3">
      <div role="tablist" className="flex gap-2">
        <button type="button" role="tab" aria-selected={mode === 'photo'} className={tab('photo')} onClick={() => setMode('photo')}>
          {t('photo')}
        </button>
        <button type="button" role="tab" aria-selected={mode === 'paste'} className={tab('paste')} onClick={() => setMode('paste')}>
          {t('paste')}
        </button>
      </div>

      {mode === 'photo' ? (
        <div className="space-y-2">
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            className="block w-full text-sm"
            aria-label={t('choosePhoto')}
            onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
          />
          <p className="muted text-xs">{t('photoNotKept')}</p>
        </div>
      ) : (
        <label className="block space-y-1">
          <span className="text-sm font-medium">{t('pasteLabel')}</span>
          <textarea
            className="field min-h-40"
            dir="auto"
            value={text}
            maxLength={SHORTAGE_MAX_TEXT}
            placeholder={t('pastePlaceholder')}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
      )}

      {localError && <p className="text-sm text-red-600">{localError}</p>}
      <ErrorBox error={error} />
      <button
        type="button"
        className="btn btn-primary"
        disabled={busy || (mode === 'photo' ? !photo : text.trim() === '')}
        onClick={() => void read()}
      >
        {busy ? t('reading') : t('read')}
      </button>
    </div>
  );
}
