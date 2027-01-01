'use client';

import { useTranslations } from 'next-intl';
import { PASSWORD_MIN, passwordProblem } from '@cosmo/shared';
import { Field } from './ui';
import { Icon } from './icon';

// The field for a new password, with the rules below it. Each rule gets a check mark while the person types (C-108).
export function NewPasswordField({ value, onChange, own, error, dir }: { value: string; onChange: (v: string) => void; own?: string[]; error?: string; dir?: 'ltr' }) {
  const t = useTranslations('changePassword');
  const problem = passwordProblem(value, own);
  const rules = [
    { text: t('ruleLength', { min: PASSWORD_MIN }), ok: [...value].length >= PASSWORD_MIN },
    { text: t('ruleMix'), ok: /\p{L}/u.test(value) && /\p{N}/u.test(value) },
    { text: t('ruleNotEasy'), ok: problem === null },
  ];
  return (
    <div className="space-y-2">
      <Field icon="lock" label={t('new')} type="password" autoComplete="new-password" dir={dir} required maxLength={200} aria-describedby="password-rules" value={value} onChange={(e) => onChange(e.target.value)} error={error} />
      <ul id="password-rules" className="space-y-1 text-sm">
        {rules.map((r) => (
          <li key={r.text} className={`flex items-start gap-2 ${r.ok ? 'text-green-700' : 'muted'}`}>
            <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center">{r.ok ? <Icon name="check" size={16} /> : <span className="size-1.5 rounded-full bg-current" />}</span>
            <span>
              {r.text}
              {r.ok && <span className="sr-only"> ({t('ruleDone')})</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
