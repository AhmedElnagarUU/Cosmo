'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { SHORTAGE_MAX_ROWS, type ReadShortageListResult } from '@cosmo/shared';
import { hasAnyRole, useMe } from '@/lib/me-context';
import { Card, ErrorBox, PageTitle } from '@/components/ui';
import { ShortageListReader } from '@/components/shortage-list-reader';

// Sub-plan 11, step 2: read a photo or pasted shortage list and show the rows that were read.
// A standalone page until the step 1 upload page offers the reader next to the sheet upload;
// there, onRows passes the rows to the same matching request and review screen as a sheet.
export default function ReadShortageListPage() {
  const t = useTranslations('ai');
  const { me } = useMe();
  const allowed = me.userType === 'customer' || hasAnyRole(me, 'sales');
  const [result, setResult] = useState<ReadShortageListResult | null>(null);

  if (!allowed) return <ErrorBox error={new Error('not allowed')} />;

  return (
    <div className="space-y-4">
      <PageTitle>{t('readTitle')}</PageTitle>
      <p className="muted text-sm">{t('readIntro')}</p>

      {!result ? (
        <Card>
          <ShortageListReader onRows={setResult} />
        </Card>
      ) : (
        <Card className="space-y-3">
          <p className="font-medium">{t('rowsRead', { count: result.rows.length })}</p>
          {result.truncated && <p className="text-sm text-amber-800">{t('truncated', { max: SHORTAGE_MAX_ROWS })}</p>}
          {result.rows.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <th className="py-1 text-start">{t('row')}</th>
                    <th className="py-1 text-start">{t('name')}</th>
                    <th className="py-1 text-start">{t('quantity')}</th>
                    <th className="py-1 text-start">{t('barcode')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {result.rows.map((r) => (
                    <tr key={r.rowNumber}>
                      <td className="py-1">{r.rowNumber}</td>
                      <td className="py-1" dir="auto">
                        {r.name}
                      </td>
                      <td className="py-1">{r.quantity ?? t('noQuantity')}</td>
                      <td className="py-1" dir="ltr">
                        {r.barcode ?? ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <button type="button" className="btn btn-secondary" onClick={() => setResult(null)}>
            {t('readAnother')}
          </button>
        </Card>
      )}
    </div>
  );
}
