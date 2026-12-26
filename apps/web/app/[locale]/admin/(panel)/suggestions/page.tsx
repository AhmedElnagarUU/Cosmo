'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { del, get, patch, post } from '@/lib/api';
import { uploadImage } from '@/lib/upload';
import { useLoad } from '@/lib/use-load';
import { Badge, Card, ErrorBox, Field, Loading, PageTitle, fieldError } from '@/components/ui';
import { ImageInput } from '@/components/image-input';
import { ProductImage } from '@/components/product-image';
import { Pager, query, useSearch, type Page } from '@/components/admin/common';

interface Suggestion {
  id: string;
  nameAr: string;
  nameEn: string;
  isActive: boolean;
  usedBy: number;
  image: { large: string; small: string } | null;
}

export default function SuggestionsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <FromUrl />
    </Suspense>
  );
}

function FromUrl() {
  const missing = useSearchParams().get('image') === 'missing';
  return <Suggestions key={String(missing)} initialMissing={missing} />;
}

function Suggestions({ initialMissing }: { initialMissing: boolean }) {
  const t = useTranslations('admin.suggestions');
  const { q, setQ, search, page, setPage } = useSearch();
  const [missing, setMissing] = useState(initialMissing);
  const [adding, setAdding] = useState(false);
  // Set when the suggestion was saved but its picture was not
  const [imageFailed, setImageFailed] = useState<unknown>(null);
  const { data, error, loading, reload } = useLoad(
    () => get<Page<Suggestion>>(`/platform/suggestions?${query({ page, q: search, image: missing ? 'missing' : undefined })}`),
    [page, search, missing],
  );

  return (
    <div>
      <PageTitle
        action={
          !adding && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setAdding(true);
                setImageFailed(null);
              }}
            >
              {t('add')}
            </button>
          )
        }
      >
        {t('title')}
      </PageTitle>
      <p className="muted mb-4 text-sm">{t('about')}</p>
      {adding && (
        <AddForm
          onCancel={() => setAdding(false)}
          onSaved={(uploadError) => {
            setAdding(false);
            setImageFailed(uploadError);
            void reload();
          }}
        />
      )}
      {!!imageFailed && (
        <div className="mb-4 space-y-2">
          <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {t('imageFailed')}
          </div>
          <ErrorBox error={imageFailed} />
        </div>
      )}
      <div className="mb-4 space-y-2">
        <input className="field" type="search" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={missing}
            onChange={(e) => {
              setMissing(e.target.checked);
              setPage(1);
            }}
          />
          {t('withoutImage')}
        </label>
      </div>
      <ErrorBox error={error} />
      {loading && !data ? (
        <Loading />
      ) : data?.items.length === 0 ? (
        <p className="muted py-6 text-center">{t('none')}</p>
      ) : (
        <div className="space-y-2">
          {data?.items.map((s) => (
            <Item key={s.id} item={s} reload={reload} />
          ))}
        </div>
      )}
      <Pager data={data} onPage={setPage} />
    </div>
  );
}

function AddForm({ onSaved, onCancel }: { onSaved: (uploadError: unknown) => void; onCancel: () => void }) {
  const t = useTranslations('admin.suggestions');
  const tApp = useTranslations('app');
  const tErr = useTranslations('errors');
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    let id: string;
    try {
      id = (await post<{ id: string }>('/platform/suggestions', { nameAr, nameEn })).id;
    } catch (err) {
      setError(err);
      setBusy(false);
      return;
    }
    let uploadError: unknown = null;
    if (file) {
      try {
        await uploadImage(`/platform/suggestions/${id}/image`, file);
      } catch (err) {
        uploadError = err;
      }
    }
    onSaved(uploadError);
  }

  return (
    <Card className="mb-4">
      <form onSubmit={submit} className="space-y-3">
        <ErrorBox error={error} />
        <Field label={t('nameAr')} name="nameAr" dir="rtl" required maxLength={200} value={nameAr} onChange={(e) => setNameAr(e.target.value)} error={fieldError(error, 'nameAr', tErr)} />
        <Field label={t('nameEn')} name="nameEn" dir="ltr" required maxLength={200} value={nameEn} onChange={(e) => setNameEn(e.target.value)} error={fieldError(error, 'nameEn', tErr)} />
        <ImageInput file={file} onChange={setFile} />
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" disabled={busy}>
            {tApp('save')}
          </button>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={onCancel}>
            {tApp('cancel')}
          </button>
        </div>
      </form>
    </Card>
  );
}

function Item({ item, reload }: { item: Suggestion; reload: () => Promise<void> }) {
  const t = useTranslations('admin.suggestions');
  const tApp = useTranslations('app');
  const tErr = useTranslations('errors');
  const locale = useLocale();
  const [editing, setEditing] = useState(false);
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const name = locale === 'ar' ? item.nameAr : item.nameEn;

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await work();
      return true;
    } catch (e) {
      setError(e);
      return false;
    } finally {
      // Loaded again also after an error, because part of the change may be saved
      await reload();
      setBusy(false);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const ok = await run(async () => {
      if (nameAr !== item.nameAr || nameEn !== item.nameEn) await patch(`/platform/suggestions/${item.id}`, { nameAr, nameEn });
      if (file) await uploadImage(`/platform/suggestions/${item.id}/image`, file);
    });
    if (ok) {
      setEditing(false);
      setFile(null);
    }
  }

  if (editing) {
    return (
      <Card>
        <form onSubmit={save} className="space-y-3">
          <ErrorBox error={error} />
          <Field label={t('nameAr')} name="nameAr" dir="rtl" required maxLength={200} value={nameAr} onChange={(e) => setNameAr(e.target.value)} error={fieldError(error, 'nameAr', tErr)} />
          <Field label={t('nameEn')} name="nameEn" dir="ltr" required maxLength={200} value={nameEn} onChange={(e) => setNameEn(e.target.value)} error={fieldError(error, 'nameEn', tErr)} />
          <ImageInput file={file} onChange={setFile} current={item.image} />
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled={busy}>
              {tApp('save')}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => {
                setEditing(false);
                setFile(null);
                setError(null);
              }}
            >
              {tApp('cancel')}
            </button>
            {item.image && (
              <button
                type="button"
                className="btn btn-secondary text-red-600"
                disabled={busy}
                onClick={() => {
                  if (window.confirm(t('removeImageConfirm'))) void run(() => del(`/platform/suggestions/${item.id}/image`));
                }}
              >
                {t('removeImage')}
              </button>
            )}
          </div>
        </form>
      </Card>
    );
  }

  return (
    <Card className="space-y-2">
      <ErrorBox error={error} />
      <div className="flex items-start gap-3">
        <ProductImage image={item.image} alt={name} />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">{name}</span>
            {!item.isActive && <Badge tone="red">{t('hidden')}</Badge>}
          </div>
          <div className="muted text-sm">{locale === 'ar' ? item.nameEn : item.nameAr}</div>
          {item.usedBy > 0 ? (
            <Link href={`/admin/products?suggestionId=${item.id}`} className="block text-sm underline">
              {t('usedBy', { count: item.usedBy })}
            </Link>
          ) : (
            <div className="muted text-sm">{t('usedBy', { count: 0 })}</div>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            setNameAr(item.nameAr);
            setNameEn(item.nameEn);
            setError(null);
            setEditing(true);
          }}
        >
          {tApp('edit')}
        </button>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void run(() => patch(`/platform/suggestions/${item.id}`, { isActive: !item.isActive }))}>
          {item.isActive ? t('hide') : t('show')}
        </button>
      </div>
    </Card>
  );
}
