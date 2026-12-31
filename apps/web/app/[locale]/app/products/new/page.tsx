'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { post, upload } from '@/lib/api';
import { Card, PageTitle } from '@/components/ui';
import { ProductForm, emptyProduct, toBody, type ProductFormValue } from '@/components/product-form';
import { PhotoPicker } from '@/components/photo-picker';
import { SuggestionStart, type Suggestion } from '@/components/suggestion-start';

const TYPE_KEY = 'cosmo.productType';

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
  // The product saved just now, when the person adds one after the other
  const [saved, setSaved] = useState<{ id: string; name: string; photoFailed: boolean } | null>(null);
  // A new number gives an empty form, with "More details" closed again
  const [round, setRound] = useState(0);
  const form = useRef<HTMLFormElement>(null);

  // The same type as last time
  useEffect(() => {
    if (localStorage.getItem(TYPE_KEY) === 'cosmetic') setValue((v) => ({ ...v, productType: 'cosmetic' }));
  }, []);

  function change(v: ProductFormValue) {
    if (v.productType !== value.productType) localStorage.setItem(TYPE_KEY, v.productType);
    setValue(v);
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const another = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === 'another';
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      const p = await post<{ id: string }>('/products', { ...toBody(value, 'create'), ...(suggestion && { suggestionId: suggestion.id }) });
      // The product exists now. A failed photo must not let the user save it again.
      let photoFailed = false;
      if (file) await upload(`/products/${p.id}/image`, 'image', file).catch(() => (photoFailed = true));
      if (!another) return router.replace(`/app/products/${p.id}${photoFailed ? '?photoError=1' : ''}`);
      setSaved({ id: p.id, name: value.nameAr, photoFailed });
      setValue({ ...emptyProduct, productType: value.productType, priceBy: value.priceBy });
      setSuggestion(null);
      setFile(null);
      setRound((n) => n + 1);
      setBusy(false);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  // Ready for the next name
  useEffect(() => {
    if (!round) return;
    window.scrollTo({ top: 0 });
    form.current?.querySelector('input')?.focus({ preventScroll: true });
  }, [round]);

  return (
    <div className="space-y-4">
      <PageTitle>{t('add')}</PageTitle>
      {saved && (
        <p role="status" className="rounded-2xl bg-green-100 px-4 py-3 text-sm text-green-900">
          ✓ {tApp('saved')}:{' '}
          <Link href={`/app/products/${saved.id}`} className="font-semibold underline">
            {saved.name}
          </Link>
          {saved.photoFailed && <span className="block">{tPhoto('productSavedNoPhoto')}</span>}
        </p>
      )}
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
        <form ref={form} onSubmit={submit} className="space-y-4">
          <ProductForm
            key={round}
            value={value}
            onChange={change}
            mode="create"
            error={error}
            photo={
              <div className="space-y-1">
                <span className="text-sm font-medium">{tPhoto('label')}</span>
                <PhotoPicker file={file} onChange={setFile} current={suggestion?.thumbUrl} alt={value.nameEn} disabled={busy} />
              </div>
            }
          />
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled={busy}>
              {tApp('save')}
            </button>
            <button className="btn btn-secondary" name="then" value="another" disabled={busy}>
              {t('saveAndAdd')}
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
