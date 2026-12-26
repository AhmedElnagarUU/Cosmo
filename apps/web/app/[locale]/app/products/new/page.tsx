'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { post, upload } from '@/lib/api';
import { Card, PageTitle } from '@/components/ui';
import { ProductForm, emptyProduct, toBody } from '@/components/product-form';
import { PhotoPicker } from '@/components/photo-picker';
import { SuggestionStart, type Suggestion } from '@/components/suggestion-start';

export default function NewProductPage() {
  const t = useTranslations('products');
  const tApp = useTranslations('app');
  const router = useRouter();
  const tPhoto = useTranslations('photo');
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
      const p = await post<{ id: string }>('/products', { ...toBody(value, 'create'), ...(suggestion && { suggestionId: suggestion.id }) });
      // The product exists now. A failed photo must not let the user save it again.
      let query = '';
      if (file) await upload(`/products/${p.id}/image`, 'image', file).catch(() => (query = '?photoError=1'));
      router.replace(`/app/products/${p.id}${query}`);
    } catch (err) {
      setError(err);
      setBusy(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  return (
    <div className="space-y-4">
      <PageTitle>{t('add')}</PageTitle>
      <SuggestionStart
        chosen={suggestion}
        disabled={busy}
        onPick={(s) => {
          setSuggestion(s);
          setValue((v) => ({ ...v, nameAr: s.nameAr, nameEn: s.nameEn }));
        }}
        onClear={() => setSuggestion(null)}
      />
      <Card>
        <form onSubmit={submit} className="space-y-4">
          <ProductForm value={value} onChange={setValue} mode="create" error={error} />
          <div className="space-y-1">
            <span className="text-sm font-medium">{tPhoto('own')}</span>
            <PhotoPicker file={file} onChange={setFile} current={suggestion?.thumbUrl} alt={value.nameEn} disabled={busy} />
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
