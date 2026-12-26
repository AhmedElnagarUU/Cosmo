'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { platformDel, platformGet, platformPatch, platformPost, platformUpload } from '@/lib/platform';
import { useName } from '@/lib/catalog';
import { useLoad } from '@/lib/use-load';
import { Badge, Card, ErrorBox, Field, Loading, PageTitle } from '@/components/ui';
import { PhotoPicker } from '@/components/photo-picker';
import { ProductVisual } from '@/components/product-visual';
import { ConfirmDialog } from '@/components/platform/confirm-dialog';
import { PAGE_SIZE, Pager } from '@/components/platform/pager';
import { useSearch } from '@/components/platform/search';

interface Suggestion {
  id: string;
  nameAr: string;
  nameEn: string;
  isActive: boolean;
  usedBy: number;
  thumbUrl: string | null;
}

export default function SuggestionsPage() {
  const t = useTranslations('platform');
  const { q, setQ, search, page, setPage } = useSearch();
  const [missing, setMissing] = useState(false);
  const [adding, setAdding] = useState(false);
  // Set when the suggestion was saved but its photo was not
  const [photoError, setPhotoError] = useState<unknown>(null);
  const [added, setAdded] = useState(false);
  const { data, error, reload } = useLoad(
    () =>
      platformGet<{ items: Suggestion[]; total: number }>(
        `/suggestions?limit=${PAGE_SIZE}&page=${page}&q=${encodeURIComponent(search)}${missing ? '&image=missing' : ''}`,
      ),
    [search, page, missing],
  );

  return (
    <div className="space-y-4">
      <PageTitle
        action={
          !adding && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setAdding(true);
                setAdded(false);
                setPhotoError(null);
              }}
            >
              {t('addSuggestion')}
            </button>
          )
        }
      >
        {t('suggestions')}
      </PageTitle>
      <p className="muted text-sm">{t('suggestionsHelp')}</p>
      {added && (
        <p role="status" className="rounded-2xl bg-[var(--soft-blue)] px-4 py-3 text-sm font-medium">
          {t('suggestionAdded')}
        </p>
      )}
      {!!photoError && (
        <div className="space-y-2">
          <p role="alert" className="rounded-2xl bg-[var(--soft-peach)] px-4 py-3 text-sm font-medium">
            {t('photoFailed')}
          </p>
          <ErrorBox error={photoError} />
        </div>
      )}
      {adding && (
        <AddForm
          onCancel={() => setAdding(false)}
          onSaved={(uploadError) => {
            setAdding(false);
            setAdded(!uploadError);
            setPhotoError(uploadError);
            void reload();
          }}
        />
      )}
      <input className="field" type="search" aria-label={t('searchSuggestions')} placeholder={t('searchSuggestions')} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="chips">
        <button
          type="button"
          className="chip"
          aria-pressed={missing}
          onClick={() => {
            setMissing(!missing);
            setPage(1);
          }}
        >
          {t('withoutPhoto')}
        </button>
      </div>
      <ErrorBox error={error} />
      {!data ? (
        !error && <Loading />
      ) : data.items.length === 0 ? (
        <p className="muted py-6 text-center">{t('noSuggestions')}</p>
      ) : (
        <div className="grid items-start gap-3 lg:grid-cols-2">
          {data.items.map((s) => (
            <Item key={s.id} item={s} reload={reload} />
          ))}
        </div>
      )}
      {data && <Pager page={page} total={data.total} onPage={setPage} />}
    </div>
  );
}

function Names({ ar, en, onAr, onEn }: { ar: string; en: string; onAr: (v: string) => void; onEn: (v: string) => void }) {
  const t = useTranslations('platform');
  return (
    <>
      <Field label={t('nameAr')} dir="rtl" required maxLength={200} value={ar} onChange={(e) => onAr(e.target.value)} />
      <Field label={t('nameEn')} dir="ltr" required maxLength={200} value={en} onChange={(e) => onEn(e.target.value)} />
    </>
  );
}

function AddForm({ onSaved, onCancel }: { onSaved: (uploadError: unknown) => void; onCancel: () => void }) {
  const t = useTranslations('platform');
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    let id: string;
    try {
      id = (await platformPost<{ id: string }>('/suggestions', { nameAr, nameEn })).id;
    } catch (err) {
      setError(err);
      setBusy(false);
      return;
    }
    // The suggestion is saved now. A failed photo must not make the admin save it twice.
    let uploadError: unknown = null;
    if (file) await platformUpload(`/suggestions/${id}/image`, 'image', file).catch((err) => (uploadError = err));
    onSaved(uploadError);
  }

  return (
    <Card>
      <form onSubmit={submit} className="space-y-4">
        <ErrorBox error={error} />
        <Names ar={nameAr} en={nameEn} onAr={setNameAr} onEn={setNameEn} />
        <PhotoPicker file={file} onChange={setFile} alt={nameEn} disabled={busy} />
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" disabled={busy}>
            {t('save')}
          </button>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={onCancel}>
            {t('cancel')}
          </button>
        </div>
      </form>
    </Card>
  );
}

function Item({ item, reload }: { item: Suggestion; reload: () => Promise<void> }) {
  const t = useTranslations('platform');
  const tP = useTranslations('photo');
  const name = useName();
  const [editing, setEditing] = useState(false);
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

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
      await reload(); // also after an error, because part of the change may be saved
      setBusy(false);
    }
  }

  function close() {
    setEditing(false);
    setFile(null);
    setError(null);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    const ok = await run(async () => {
      if (nameAr !== item.nameAr || nameEn !== item.nameEn) await platformPatch(`/suggestions/${item.id}`, { nameAr, nameEn });
      if (file) await platformUpload(`/suggestions/${item.id}/image`, 'image', file);
    });
    if (ok) close();
  }

  if (editing) {
    return (
      <Card>
        <form onSubmit={save} className="space-y-4">
          <ErrorBox error={error} />
          <Names ar={nameAr} en={nameEn} onAr={setNameAr} onEn={setNameEn} />
          <PhotoPicker file={file} onChange={setFile} current={item.thumbUrl} alt={name(item)} disabled={busy} />
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled={busy}>
              {t('save')}
            </button>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={close}>
              {t('cancel')}
            </button>
            {item.thumbUrl && (
              <button type="button" className="btn btn-secondary text-red-700 dark:text-red-300" disabled={busy} onClick={() => setRemoving(true)}>
                {tP('remove')}
              </button>
            )}
          </div>
        </form>
        {removing && (
          <ConfirmDialog
            danger
            title={tP('removeTitle')}
            confirm={tP('remove')}
            busy={busy}
            error={error}
            onConfirm={async () => {
              if (await run(() => platformDel(`/suggestions/${item.id}/image`))) setRemoving(false);
            }}
            onClose={() => setRemoving(false)}
          >
            <p>{name(item)}</p>
          </ConfirmDialog>
        )}
      </Card>
    );
  }

  return (
    <Card className="min-w-0 space-y-3">
      <ErrorBox error={error} />
      <div className="flex items-start gap-3">
        <ProductVisual src={item.thumbUrl} alt={name(item)} className="h-16 w-16 rounded-2xl" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <span className="min-w-0 font-semibold break-words">{name(item)}</span>
            {!item.isActive && (
              <span className="shrink-0">
                <Badge tone="red">{t('hidden')}</Badge>
              </span>
            )}
          </div>
          <div className="muted text-sm break-words">
            <bdi>{name({ nameAr: item.nameEn, nameEn: item.nameAr })}</bdi>
          </div>
          {item.usedBy > 0 ? (
            <Link href={`/platform/products?suggestionId=${item.id}`} className="inline-flex min-h-11 items-center text-sm underline">
              {t('usedBy', { n: item.usedBy })}
            </Link>
          ) : (
            <div className="muted text-sm">{t('usedBy', { n: 0 })}</div>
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
          {t('edit')}
        </button>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void run(() => platformPatch(`/suggestions/${item.id}`, { isActive: !item.isActive }))}>
          {item.isActive ? t('hide') : t('show')}
        </button>
      </div>
    </Card>
  );
}
