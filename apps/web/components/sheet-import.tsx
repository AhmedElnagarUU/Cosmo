'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { ImportProblem } from '@cosmo/shared';

// The parts that the product import and the opening stock have in common

export interface ColumnOption {
  key: string;
  label: string;
  required: boolean;
}

// Each column of the sheet, with the field it means. '' = ignore. A field is used once.
export function ColumnMatch({ headers, sample, mapping, options, onChange }: { headers: string[]; sample: string[]; mapping: string[]; options: ColumnOption[]; onChange: (m: string[]) => void }) {
  const t = useTranslations('productImport');
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-start">
            <th className="p-2 text-start">{t('colSheet')}</th>
            <th className="p-2 text-start">{t('colSample')}</th>
            <th className="p-2 text-start">{t('colField')}</th>
          </tr>
        </thead>
        <tbody>
          {headers.map((h, i) => (
            <tr key={i} className="border-t border-gray-200">
              <td className="p-2 font-medium">{h || <span className="muted">—</span>}</td>
              <td className="muted max-w-[14rem] truncate p-2" dir="auto">
                {sample[i] ?? ''}
              </td>
              <td className="p-2">
                <select className="field" value={mapping[i] ?? ''} onChange={(e) => onChange(mapping.map((v, j) => (j === i ? e.target.value : v)))} aria-label={h}>
                  <option value="">{t('ignore')}</option>
                  {options.map((o) => (
                    <option key={o.key} value={o.key} disabled={mapping.some((m, j) => j !== i && m === o.key)}>
                      {o.label}
                      {o.required && ' *'}
                    </option>
                  ))}
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SheetProblems({ problems, labelOf }: { problems: ImportProblem[]; labelOf: (field: string | null) => string }) {
  const t = useTranslations('productImport');
  const locale = useLocale();
  return (
    <div className="max-h-96 overflow-auto">
      <table className="w-full text-sm">
        <thead>
          <tr>
            <th className="p-2 text-start">{t('row')}</th>
            <th className="p-2 text-start">{t('column')}</th>
            <th className="p-2 text-start">{t('problem')}</th>
          </tr>
        </thead>
        <tbody>
          {problems.map((p, i) => (
            <tr key={i} className="border-t border-gray-200">
              <td className="p-2" dir="ltr">
                {p.row}
              </td>
              <td className="p-2">{labelOf(p.field)}</td>
              <td className="p-2">{locale === 'ar' ? p.message.ar : p.message.en}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
