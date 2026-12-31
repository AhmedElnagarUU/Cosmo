'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { get } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { useTab } from '@/lib/use-tab';
import { may, useMe } from '@/lib/me-context';
import { useDateFormat } from '@/lib/catalog';
import { CollectBy } from '@/components/collect-by';
import { Badge, Card, ErrorBox, Loading, PageTitle, Money } from '@/components/ui';

interface Row {
  id: string;
  returnNumber: string;
  status: 'requested' | 'completed' | 'cancelled';
  source: 'normal' | 'at_the_door';
  creditAmount: string;
  leftOver: string;
  leftOverChoice: string | null;
  createdAt: string;
  customerName: string;
  orderNumber: string;
  collectBy?: string | null;
}

const QUERY = { all: '', toCheck: 'status=requested', collectSoon: 'collectSoon=1', toSettle: 'toSettle=1' };

// CUS-13, STK-13, ACC-11, ACC-13
export default function ReturnsPage() {
  const t = useTranslations('returns');
  const fmt = useDateFormat();
  const { me } = useMe();
  const staff = me.userType === 'employee';
  // The two kinds of waiting work, for the people who do it
  const tabs = (['all', 'toCheck', 'collectSoon', 'toSettle'] as const).filter((x) => x === 'all' || may(me, x === 'toSettle' ? 'money.manage' : 'returns.check'));
  const [tab, setTab] = useTab(tabs, 'all');
  const { data, error } = useLoad(() => get<{ items: Row[] }>(`/returns?${QUERY[tab]}`), [tab]);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  return (
    <div className="space-y-4">
      <PageTitle>{t('title')}</PageTitle>
      {staff && tabs.length > 1 && (
        <div className="chips">
          {tabs.map((x) => (
            <button key={x} type="button" aria-pressed={tab === x} className="chip" onClick={() => setTab(x)}>
              {t(x)}
            </button>
          ))}
        </div>
      )}
      {data.items.length === 0 && <p className="muted py-6 text-center">{t('none')}</p>}
      {data.items.map((r) => (
        <Link key={r.id} href={`/app/returns/${r.id}`} className="block">
          <Card className="space-y-1 hover:border-brand">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">{staff ? r.customerName : <span dir="ltr">{r.returnNumber}</span>}</span>
              <span className="flex gap-1">
                {r.source === 'at_the_door' && <Badge>{t('atDoor')}</Badge>}
                <Badge tone={r.status === 'completed' ? 'green' : r.status === 'requested' ? 'accent' : 'gray'}>{t(r.status)}</Badge>
                {staff && r.status === 'completed' && r.leftOver !== '0.00' && !r.leftOverChoice && <Badge tone="red">{t('leftOver')}</Badge>}
              </span>
            </div>
            <div className="muted flex flex-wrap justify-between gap-2 text-sm">
              <span>
                <span dir="ltr">{r.orderNumber}</span> · {fmt(r.createdAt)}
              </span>
              <span className="text-[var(--text)]">
                {t('credit')}: <b><Money v={r.creditAmount} /></b>
              </span>
            </div>
            <CollectBy date={r.collectBy} />
          </Card>
        </Link>
      ))}
    </div>
  );
}
