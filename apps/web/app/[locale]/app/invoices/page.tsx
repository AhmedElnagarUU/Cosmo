'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { usePages } from '@/lib/use-pages';
import { useTab } from '@/lib/use-tab';
import { useMe } from '@/lib/me-context';
import { useDateFormat } from '@/lib/catalog';
import { Card, ErrorBox, Loading, PageTitle, Money } from '@/components/ui';
import { InvoiceStatus } from '@/components/invoice-status';

interface Row {
  id: string;
  invoiceNumber: string;
  isOldDebt: boolean;
  invoiceDate: string;
  dueDate: string;
  total: string;
  remaining: string;
  status: string;
  paymentChoice: string;
  customerName: string;
  overdue: boolean;
  daysLate: number;
}

const TABS = ['open', 'overdue', 'all'] as const;
const QUERY = { open: 'status=open', overdue: 'overdue=1', all: '' };

// ACC-01, ACC-08, CUS-11
export default function InvoicesPage() {
  const t = useTranslations('billing');
  const fmt = useDateFormat();
  const { me } = useMe();
  const staff = me.userType === 'employee';
  const tApp = useTranslations('app');
  const [tab, setTab] = useTab(TABS, 'open');
  const { data, error, showMore } = usePages<{ items: Row[] }>('/invoices', QUERY[tab]);

  return (
    <div className="space-y-4">
      <PageTitle>{t('invoices')}</PageTitle>
      <div className="chips">
        {TABS.map((x) => (
          <button key={x} type="button" aria-pressed={tab === x} className="chip" onClick={() => setTab(x)}>
            {t(x)}
          </button>
        ))}
      </div>
      <ErrorBox error={error} />
      {!data ? (
        !error && <Loading />
      ) : data.items.length === 0 ? (
        <p className="muted py-6 text-center">{t('none')}</p>
      ) : (
        data.items.map((i) => (
          <Link key={i.id} href={`/app/invoices/${i.id}`} className="block">
            <Card className="space-y-1 hover:border-brand">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{staff ? i.customerName : <span dir="ltr">{i.invoiceNumber}</span>}</span>
                <InvoiceStatus status={i.status} overdue={i.overdue} />
              </div>
              <div className="muted flex flex-wrap justify-between gap-2 text-sm">
                <span>
                  {staff && (
                    <>
                      <span dir="ltr">{i.invoiceNumber}</span> ·{' '}
                    </>
                  )}
                  {i.isOldDebt && `${t('oldDebt')} · `}
                  {fmt(i.invoiceDate)}
                  {i.paymentChoice === 'credit' && ` · ${t('due')} ${fmt(i.dueDate)}`}
                  {i.daysLate > 0 && <span className="text-red-700"> · {t('daysLate', { n: i.daysLate })}</span>}
                </span>
                <span className="text-[var(--text)]">
                  {t('remaining')}: <b><Money v={i.remaining} /></b> / <span><Money v={i.total} /></span>
                </span>
              </div>
            </Card>
          </Link>
        ))
      )}
      {data?.more && (
        <button type="button" className="btn btn-secondary w-full" onClick={showMore}>
          {tApp('showMore')}
        </button>
      )}
    </div>
  );
}
