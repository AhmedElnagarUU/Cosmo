'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ApiError, del, upload } from '@/lib/api';
import { ErrorBox } from '@/components/ui';
import { BoxIcon } from '@/components/icons';

// Product photos (docs/sub-plans/13-product-images.md)
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX = 2 * 1024 * 1024;

// A square photo, or a soft placeholder when the product has none
export function ProductThumb({ src, alt, className = 'h-16 w-16' }: { src: string | null | undefined; alt: string; className?: string }) {
  return (
    <span className={`relative grid shrink-0 place-items-center overflow-hidden rounded-2xl bg-[var(--color-brand-soft)] text-blue-300 ring-1 ring-[var(--line)] dark:bg-blue-950 ${className}`}>
      {src ? <img src={src} alt={alt} loading="lazy" decoding="async" className="h-full w-full object-cover" /> : <BoxIcon className="h-1/2 w-1/2" />}
    </span>
  );
}

// The photo box on the product page. Only the owner and the stock manager see the buttons (A-35).
export function ProductImageEditor({
  productId,
  imageUrl,
  alt,
  canEdit,
  onChanged,
}: {
  productId: string;
  imageUrl: string | null;
  alt: string;
  canEdit: boolean;
  onChanged: () => Promise<unknown> | void;
}) {
  const t = useTranslations('images');
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [preview, setPreview] = useState<string | null>(null);

  async function send(file: File) {
    setError(null);
    // Checked here for a quick answer; the backend checks again
    if (!TYPES.includes(file.type)) return setError(new ApiError(400, 'VALIDATION_FAILED', t('image_type')));
    if (file.size > MAX) return setError(new ApiError(400, 'VALIDATION_FAILED', t('image_too_big')));
    setPreview(URL.createObjectURL(file));
    setBusy(true);
    try {
      await upload(`/products/${productId}/image`, 'image', file);
      await onChanged();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
      setPreview(null);
    }
  }
  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await del(`/products/${productId}/image`);
      await onChanged();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const shown = preview ?? imageUrl;
  if (!canEdit && !shown) return null;
  return (
    <div className="card overflow-hidden p-0">
      <div className="relative aspect-[4/3] w-full bg-[var(--color-brand-soft)] dark:bg-blue-950">
        {shown ? (
          <img src={shown} alt={alt} className={`h-full w-full object-contain ${busy ? 'opacity-50' : ''}`} />
        ) : (
          <div className="grid h-full place-items-center text-blue-300">
            <div className="text-center">
              <BoxIcon className="mx-auto h-14 w-14" />
              <div className="muted mt-2 text-sm">{t('none')}</div>
            </div>
          </div>
        )}
        {busy && <div className="absolute inset-x-0 bottom-0 bg-[var(--color-brand)] py-1.5 text-center text-sm font-semibold text-white">{t('uploading')}</div>}
      </div>
      {canEdit && (
        <div className="space-y-3 p-4">
          <ErrorBox error={error} />
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => input.current?.click()}>
              {imageUrl ? t('change') : t('add')}
            </button>
            {imageUrl && (
              <button type="button" className="btn btn-secondary text-rose-600" disabled={busy} onClick={remove}>
                {t('remove')}
              </button>
            )}
            <span className="muted text-xs">{t('hint')}</span>
          </div>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void send(f);
            }}
          />
        </div>
      )}
    </div>
  );
}
