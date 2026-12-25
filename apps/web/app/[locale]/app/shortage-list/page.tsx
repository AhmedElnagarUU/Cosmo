'use client';

import { useTranslations } from 'next-intl';
import { hasAnyRole, useMe } from '@/lib/me-context';
import { useReview } from '@/lib/shortage-list';
import { Loading } from '@/components/ui';
import { ShortageReview } from '@/components/shortage-review';
import { ShortageStart } from '@/components/shortage-start';

// CUS-17, SAL-06: a shortage list becomes a cart. A person checks every row, and the order is placed as usual.
export default function ShortageListPage() {
  const t = useTranslations('shortageList');
  const { me } = useMe();
  const [review, setReview] = useReview(me.userId);

  if (me.userType !== 'customer' && !hasAnyRole(me, 'sales')) return <p className="muted py-6 text-center">{t('notAllowed')}</p>;
  if (review === undefined) return <Loading />;
  if (review) return <ShortageReview review={review} onChange={setReview} />;
  return (
    <ShortageStart
      onReview={(r) => {
        setReview(r);
        window.scrollTo({ top: 0 });
      }}
    />
  );
}
