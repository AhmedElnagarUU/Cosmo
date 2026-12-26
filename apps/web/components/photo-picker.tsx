'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Icon } from './icon';
import { ProductVisual } from './product-visual';

// The same rules as the backend (images.service.ts)
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 10 * 1024 * 1024;

// Chooses a photo and shows it before it is sent. current is the photo saved now.
export function PhotoPicker({
  file,
  onChange,
  current,
  alt,
  disabled = false,
}: {
  file: File | null;
  onChange: (f: File | null) => void;
  current?: string | null;
  alt: string;
  disabled?: boolean;
}) {
  const t = useTranslations('photo');
  const [preview, setPreview] = useState<string | null>(null);
  const [problem, setProblem] = useState<'badType' | 'tooBig' | null>(null);

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const src = preview ?? current;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <ProductVisual src={src} alt={alt || t('label')} className="h-24 w-24 rounded-2xl border border-[var(--line)]" />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap gap-2">
          <label className={`btn btn-secondary cursor-pointer focus-within:outline-2 ${disabled ? 'opacity-50' : ''}`}>
            <Icon name="camera" size={20} />
            {src ? t('change') : t('choose')}
            <input
              type="file"
              className="sr-only"
              accept={TYPES.join(',')}
              disabled={disabled}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = ''; // the same file can be chosen again
                if (!f) return;
                const bad = !TYPES.includes(f.type) ? 'badType' : f.size > MAX_BYTES ? 'tooBig' : null;
                setProblem(bad);
                if (!bad) onChange(f);
              }}
            />
          </label>
          {file && (
            <button type="button" className="btn btn-secondary" disabled={disabled} onClick={() => onChange(null)}>
              {t('clear')}
            </button>
          )}
        </div>
        {problem && (
          <p role="alert" className="text-sm text-red-600">
            {t(problem)}
          </p>
        )}
        <p className="muted text-xs">{t('hint')}</p>
      </div>
    </div>
  );
}
