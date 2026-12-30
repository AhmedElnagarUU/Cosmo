'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { get, post } from '@/lib/api';
import { useTab } from '@/lib/use-tab';
import { useLoad } from '@/lib/use-load';
import { may, useMe } from '@/lib/me-context';
import { useDateFormat } from '@/lib/catalog';
import { Badge, Card, ErrorBox, PageTitle, Money, Star } from '@/components/ui';

interface Ready {
  id: string;
  orderNumber: string;
  total: string;
  paymentChoice: string;
  readySince: string;
  customer: { businessName: string; address: string; area: string | null };
}

// Trips that did not end yet, trips whose cash waits to be checked, and all of them
const STATUSES = { ready: '', current: 'planned,in_progress', finished: 'finished', all: '' };

// DM-01 to DM-05: ready orders and trips
export default function DeliveryPage() {
  const t = useTranslations('delivery');
  const fmt = useDateFormat();
  const router = useRouter();
  const { me } = useMe();
  // "Money" opens this page too, for the cash of each trip
  const canPlan = may(me, 'trips.plan');
  const tabs = (['ready', 'current', 'finished', 'all'] as const).filter((x) => x !== 'ready' || canPlan);
  const [tab, setTab] = useTab(tabs, canPlan ? 'ready' : 'finished');
  const ready = useLoad(() => (canPlan ? get<{ items: Ready[] }>('/ready-orders') : Promise.resolve({ items: [] })));
  const people = useLoad(() => (canPlan ? get<{ items: Array<{ userId: string; name: string; isOwner: boolean }> }>('/delivery-people') : Promise.resolve({ items: [] })));
  const trips = useLoad(() => get<{ items: Array<{ id: string; tripNumber: string; status: string; deliveryPerson: string; stops: number; done: number; createdAt: string }> }>(`/trips?status=${STATUSES[tab]}`), [tab]);
  const [selected, setSelected] = useState<string[]>([]);
  const [chosen, setPerson] = useState('');
  // With one delivery person there is nothing to choose. The owner can deliver too, but is chosen only by hand.
  const drivers = people.data?.items.filter((p) => !p.isOwner) ?? [];
  const person = chosen || (drivers.length === 1 ? drivers[0]!.userId : '');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  return (
    <div className="space-y-4">
      <PageTitle>{t('title')}</PageTitle>
      <div className="chips">
        {tabs.map((x) => (
          <button key={x} type="button" aria-pressed={tab === x} className="chip" onClick={() => setTab(x)}>
            {t(`tab_${x}`)}
          </button>
        ))}
      </div>
      <ErrorBox error={error ?? ready.error ?? people.error ?? trips.error} />
      {tab === 'ready' && <Card className="space-y-3">
        {ready.data?.items.length === 0 && <p className="muted text-sm">{t('noReady')}</p>}
        {ready.data?.items.map((o) => (
          <label key={o.id} className="flex items-start gap-3 rounded-lg border border-[var(--line)] p-2">
            <input type="checkbox" className="mt-1" checked={selected.includes(o.id)} onChange={(e) => setSelected(e.target.checked ? [...selected, o.id] : selected.filter((x) => x !== o.id))} />
            <span className="flex-1">
              <span className="font-semibold">{o.customer.businessName}</span>
              <span className="muted block text-sm">
                {o.customer.address}
                {o.customer.area && ` · ${o.customer.area}`}
              </span>
              <span className="muted block text-xs">
                <span dir="ltr">{o.orderNumber}</span> · {fmt(o.readySince, true)}
              </span>
            </span>
            <span className="font-bold">
              <Money v={o.total} />
            </span>
          </label>
        ))}
        {!!ready.data?.items.length && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="block flex-1 space-y-1">
              <span className="text-sm font-medium">
                {t('person')}
                <Star />
              </span>
              <select className="field" value={person} onChange={(e) => setPerson(e.target.value)}>
                <option value="">…</option>
                {people.data?.items.map((p) => (
                  <option key={p.userId} value={p.userId}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !person || selected.length === 0}
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  const trip = await post<{ id: string }>('/trips', { deliveryPersonId: person, orderIds: selected });
                  router.push(`/app/trips/${trip.id}`);
                } catch (e) {
                  setError(e);
                  setBusy(false);
                }
              }}
            >
              {t('createTrip')} ({selected.length})
            </button>
          </div>
        )}
      </Card>}

      {tab !== 'ready' && <Card className="space-y-2">
        {trips.data?.items.length === 0 && <p className="muted text-sm">{t('noTrips')}</p>}
        {trips.data?.items.map((tr) => (
          <Link key={tr.id} href={`/app/trips/${tr.id}`} className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] py-2 last:border-0">
            <span>
              <span dir="ltr" className="font-medium">
                {tr.tripNumber}
              </span>{' '}
              · {tr.deliveryPerson}
            </span>
            <span className="flex items-center gap-2 text-sm">
              {t('stops', { done: tr.done, n: tr.stops })}
              <Badge tone={tr.status === 'in_progress' ? 'accent' : tr.status === 'planned' ? 'gray' : 'green'}>{t(tr.status as 'planned')}</Badge>
            </span>
          </Link>
        ))}
      </Card>}
    </div>
  );
}
