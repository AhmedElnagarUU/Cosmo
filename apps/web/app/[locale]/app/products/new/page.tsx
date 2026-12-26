'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { get, post } from '@/lib/api';
import { uploadImage } from '@/lib/upload';
import { useName, type ImageUrls, type Named } from '@/lib/catalog';
import { Card, ErrorBox, PageTitle } from '@/components/ui';
import { ProductImage } from '@/components/product-image';
import { ImageInput } from '@/components/image-input';
import { ProductForm, emptyProduct, toBody } from '@/components/product-form';

// A shared name and picture only. Barcode, price and the rest stay the wholesaler's own.
interface Suggestion extends Named {
  id: string;
  image: ImageUrls | null;
}

function SuggestionSearch({ onPick }: { onPick: (s: Suggestion) => void }) {
  const t = useTranslations('products');
  const name = useName();
  const [q, setQ] = useState('');
  const [result, setResult] = useState<{ q: string; items: Suggestion[] } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const term = q.trim();

  useEffect(() => {
    setError(null);
    if (term.length < 2) return;
    let stale = false; // an older answer must not replace a newer one
    const id = setTimeout(async () => {
      try {
        const data = await get<{ items: Suggestion[] }>(`/product-suggestions?q=${encodeURIComponent(term)}`);
        if (!stale) setResult({ q: term, items: data.items });
      } catch (e) {
        if (!stale) setError(e);
      }
    }, 300);
    return () => {
      stale = true;
      clearTimeout(id);
    };
  }, [term]);

  const items = term.length >= 2 ? (result?.items ?? []) : [];

  return (
    <div className="space-y-2">
      <label className="block space-y-1">
        <span className="text-sm font-medium">{t('suggestTitle')}</span>
        <input className="field" type="search" placeholder={t('suggestPlaceholder')} value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <ErrorBox error={error} />
      {term.length >= 2 && result?.q === term && items.length === 0 && <p className="muted text-sm">{t('suggestNone')}</p>}
      {items.length > 0 && (
        <ul className="max-h-72 divide-y divide-[var(--line)] overflow-y-auto">
          {items.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                className="flex w-full items-center gap-3 py-2 text-start"
                onClick={() => {
                  onPick(s);
                  setQ('');
                  setResult(null);
                }}
              >
                <span className="shrink-0">
                  <ProductImage image={s.image} alt="" size="small" />
                </span>
                <span className="min-w-0 flex-1">{name(s)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function NewProductPage() {
  const t = useTranslations('products');
  const tApp = useTranslations('app');
  const router = useRouter();
  const name = useName();
  const [value, setValue] = useState(emptyProduct);
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const p = await post<{ id: string }>('/products', { ...toBody(value, 'create'), ...(suggestion ? { suggestionId: suggestion.id } : {}) });
      // The product exists now. A failed image upload must not let the user save it again.
      let query = '';
      if (file) await uploadImage(`/products/${p.id}/image`, file).catch(() => (query = '?imageError=1'));
      router.replace(`/app/products/${p.id}${query}`);
    } catch (err) {
      setError(err);
      setBusy(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  return (
    <div>
      <PageTitle>{t('add')}</PageTitle>
      <Card className="mb-4 space-y-3">
        <SuggestionSearch
          onPick={(s) => {
            setSuggestion(s);
            setValue((v) => ({ ...v, nameAr: s.nameAr, nameEn: s.nameEn }));
          }}
        />
        {suggestion && (
          <div className="flex flex-wrap items-center gap-3">
            <ProductImage image={suggestion.image} alt={name(suggestion)} size="small" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{name(suggestion)}</div>
              {!suggestion.image && <div className="muted text-sm">{t('suggestNoImage')}</div>}
            </div>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setSuggestion(null)}>
              {t('suggestClear')}
            </button>
          </div>
        )}
        <p className="muted text-xs">{t('suggestHint')}</p>
      </Card>
      <Card>
        <form onSubmit={submit} className="space-y-4">
          <ProductForm value={value} onChange={setValue} mode="create" error={error} />
          <div className="space-y-1">
            <span className="text-sm font-medium">{t('ownImage')}</span>
            <ImageInput file={file} onChange={setFile} current={suggestion?.image ?? null} />
            {file && (
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setFile(null)}>
                {t('clearImage')}
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button className="btn btn-primary" disabled={busy}>
              {tApp('save')}
            </button>
            <Link href="/app/products" className="btn btn-secondary">
              {tApp('cancel')}
            </Link>
          </div>
        </form>
      </Card>
    </div>
  );
}
