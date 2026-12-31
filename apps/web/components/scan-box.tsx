'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { scannedCode } from '@/lib/scan';

export interface ScanResult {
  ok: boolean;
  text: string;
}

// One box for a barcode scanner (STK-09). It empties itself, so the next scan can follow at once.
export function ScanBox({ onScan }: { onScan: (code: string) => ScanResult }) {
  const t = useTranslations('scan');
  const [value, setValue] = useState('');
  const [last, setLast] = useState<ScanResult | null>(null);
  return (
    <div className="space-y-2">
      <input
        className="field"
        dir="auto"
        autoComplete="off"
        // On a computer the scanner works at once. On a phone the keyboard would cover the page.
        ref={(el) => {
          if (el && !el.dataset.ready) {
            el.dataset.ready = '1';
            if (window.matchMedia('(pointer: fine)').matches) el.focus();
          }
        }}
        aria-label={t('label')}
        placeholder={t('label')}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          const text = e.currentTarget.value.trim();
          if (!text) return;
          setValue('');
          setLast(onScan(scannedCode(text) ?? text));
        }}
      />
      <p role={last && !last.ok ? 'alert' : 'status'} className={last ? `rounded-lg px-3 py-2 font-semibold ${last.ok ? 'bg-[var(--soft-blue)]' : 'bg-[var(--soft-red)]'}` : 'sr-only'}>
        {last?.text}
      </p>
    </div>
  );
}
