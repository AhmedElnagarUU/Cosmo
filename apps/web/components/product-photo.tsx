'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { del, upload } from '@/lib/api';
import { useName, type Product } from '@/lib/catalog';
import { Card, ErrorBox } from './ui';
import { PhotoPicker } from './photo-picker';
import { ProductVisual } from './product-visual';
import { ConfirmDialog } from './platform/confirm-dialog';

// The product's photo. The owner and the stock manager change or remove it.
export function ProductPhoto({ product: p, canEdit, onChanged }: { product: Product; canEdit: boolean; onChanged: () => Promise<void> }) {
  const t = useTranslations('photo');
  const name = useName();
  const [file, setFile] = useState<File | null>(null);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await work();
      await onChanged();
      setFile(null);
      setRemoving(false);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  if (!canEdit) {
    return p.imageUrl ? <ProductVisual src={p.imageUrl} alt={name(p)} className="mx-auto h-56 w-full max-w-sm rounded-2xl" /> : null;
  }

  return (
    <Card className="space-y-3">
      <h2 className="font-bold">{t('label')}</h2>
      <ErrorBox error={error} />
      {p.imageUrl && <ProductVisual src={p.imageUrl} alt={name(p)} className="mx-auto h-56 w-full max-w-sm rounded-2xl border border-[var(--line)]" />}
      <PhotoPicker file={file} onChange={setFile} current={p.thumbUrl} alt={name(p)} disabled={busy} />
      <div className="flex flex-wrap gap-2">
        {file && (
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(() => upload(`/products/${p.id}/image`, 'image', file))}>
            {t('save')}
          </button>
        )}
        {p.imageUrl && !file && (
          <button type="button" className="btn btn-secondary text-red-700 dark:text-red-300" disabled={busy} onClick={() => setRemoving(true)}>
            {t('remove')}
          </button>
        )}
      </div>
      {removing && (
        <ConfirmDialog
          danger
          title={t('removeTitle')}
          confirm={t('remove')}
          busy={busy}
          error={error}
          onConfirm={() => void run(() => del(`/products/${p.id}/image`))}
          onClose={() => setRemoving(false)}
        >
          <p>{name(p)}</p>
        </ConfirmDialog>
      )}
    </Card>
  );
}
