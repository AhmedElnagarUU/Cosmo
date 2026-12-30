'use client';

import { useTranslations } from 'next-intl';
import { useDateFormat } from '@/lib/catalog';
import { Card, Meta } from '@/components/ui';

export interface Problem {
  id: string;
  reason: string;
  by: string | null;
  at: string;
  solvedBy: string | null;
  solvedAt: string | null;
}

// What the warehouse told the manager about an order (C-111). Only people with "Orders" get the button "Solved".
export function OrderProblems({ problems, busy, onSolve }: { problems: Problem[]; busy?: boolean; onSolve?: (id: string) => void }) {
  const t = useTranslations('orders');
  const fmt = useDateFormat();
  return problems.map((p) => (
    <Card key={p.id} className={`flex flex-wrap items-center justify-between gap-2 ${p.solvedAt ? '' : 'border-red-500'}`}>
      <div className="min-w-0 text-sm">
        <div className={`font-bold ${p.solvedAt ? '' : 'text-red-700'}`}>
          {p.solvedAt ? '✓' : '⚠'} {p.solvedAt ? t('problemSolved') : t('problem')}
        </div>
        <div className="text-base">{p.reason}</div>
        <div className="muted">
          <Meta items={[p.by, fmt(p.at, true)]} />
        </div>
        {p.solvedAt && (
          <div className="muted">
            {t('solvedBy')} <Meta items={[p.solvedBy, fmt(p.solvedAt, true)]} />
          </div>
        )}
      </div>
      {onSolve && !p.solvedAt && (
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onSolve(p.id)}>
          ✓ {t('solve')}
        </button>
      )}
    </Card>
  ));
}
