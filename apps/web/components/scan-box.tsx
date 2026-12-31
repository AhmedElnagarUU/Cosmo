'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { beep, scannedCode } from '@/lib/scan';

export interface ScanResult {
  ok: boolean;
  // The product, in large letters: the person looks at the box, not at a number
  title: string;
  text: string;
}

// One box for a barcode scanner (STK-09). It empties itself, so the next scan can follow at once.
export function ScanBox({ onScan }: { onScan: (code: string) => Promise<ScanResult> }) {
  const t = useTranslations('scan');
  const [value, setValue] = useState('');
  const [last, setLast] = useState<ScanResult | null>(null);
  const scans = useRef(0);
  return (
    <div className="space-y-2">
      <input
        className="field"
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
        onKeyDown={async (e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          const text = e.currentTarget.value.trim();
          if (!text) return;
          setValue('');
          const mine = ++scans.current;
          const result = await onScan(scannedCode(text) ?? text);
          beep(result.ok);
          // A slow answer never covers a newer scan
          if (mine === scans.current) setLast(result);
        }}
      />
      <div role={last && !last.ok ? 'alert' : 'status'} className={last ? `rounded-lg px-3 py-2 ${last.ok ? 'bg-[var(--soft-blue)]' : 'bg-[var(--soft-red)]'}` : 'sr-only'}>
        {last && (
          <>
            <p className="text-lg font-bold break-words">{last.title}</p>
            <p>{last.text}</p>
          </>
        )}
      </div>
    </div>
  );
}
