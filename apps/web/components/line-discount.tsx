'use client';

import { useTranslations } from 'next-intl';
import { discountedCost, isMoney, type EditLine } from '@/lib/invoice-reading';
import { Field, Money } from './ui';

// C-120: how a medicine is bought: the public price and the supplier's discount, or the unit cost
export function LineDiscount({ line, disabled, onChange }: { line: EditLine; disabled: boolean; onChange: (v: Partial<EditLine>) => void }) {
  const t = useTranslations('receipts');
  const d = line.byDiscount;
  const known = line.product?.publicPrice;
  const set = (v: { publicPrice: string; percent: string }) => onChange({ byDiscount: v, costPrice: discountedCost(v) });
  if (disabled && !d) return null;
  return (
    <div className="space-y-2">
      {!disabled && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="chip" aria-pressed={!!d} onClick={() => !d && set({ publicPrice: known ?? '', percent: '' })}>
            {t('purchaseByDiscount')}
          </button>
          <button type="button" className="chip" aria-pressed={!d} onClick={() => d && onChange({ byDiscount: undefined })}>
            {t('purchaseByCost')}
          </button>
        </div>
      )}
      {d && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('publicPrice')} required dir="ltr" inputMode="decimal" disabled={disabled} value={d.publicPrice} onChange={(e) => set({ ...d, publicPrice: e.target.value })} />
            <Field label={t('supplierDiscount')} required dir="ltr" inputMode="decimal" disabled={disabled} value={d.percent} onChange={(e) => set({ ...d, percent: e.target.value })} />
          </div>
          {!disabled && known && isMoney(d.publicPrice) && Number(d.publicPrice) !== Number(known) && (
            <p className="rounded-lg bg-[var(--soft-peach)] px-3 py-2 text-sm">{t('publicPriceDiffers', { price: known })}</p>
          )}
          <p aria-live="polite" className="text-sm font-semibold">
            {line.costPrice && (
              <>
                {t('unitCostIs')} <Money v={line.costPrice} />
              </>
            )}
          </p>
        </>
      )}
    </div>
  );
}
