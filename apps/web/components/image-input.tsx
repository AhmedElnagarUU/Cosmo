'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { IMAGE_TYPES } from '@/lib/upload';
import { ProductImage } from './product-image';

// Chooses a picture and shows it before it is sent. current is the picture saved now.
export function ImageInput({
  file,
  onChange,
  current,
}: {
  file: File | null;
  onChange: (f: File | null) => void;
  current?: { large: string; small: string } | null;
}) {
  const t = useTranslations('images');
  const [preview, setPreview] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!file) {
      // Empties the box after the file is cleared
      if (input.current) input.current.value = '';
      return setPreview(null);
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return (
    <div className="flex items-center gap-3">
      <ProductImage image={preview ? { large: preview, small: preview } : current} alt={t('label')} />
      <label className="block min-w-0 flex-1 space-y-1">
        <span className="text-sm font-medium">{t('label')}</span>
        <input
          ref={input}
          type="file"
          accept={IMAGE_TYPES.join(',')}
          className="block w-full text-sm"
          onChange={(e) => onChange(e.target.files?.[0] ?? null)}
        />
        <span className="muted block text-xs">{t('hint')}</span>
      </label>
    </div>
  );
}
