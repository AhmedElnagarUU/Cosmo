import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useSaveOnce } from '@/lib/save-once';

afterEach(() => vi.unstubAllGlobals());

// A payment that is pressed again after a lost answer must carry the same code
describe('useSaveOnce', () => {
  it('keeps the code while the result is unknown, and takes a new one after a clear answer', async () => {
    const answers: Array<() => Promise<Response>> = [
      () => Promise.reject(new TypeError('offline')),
      () => Promise.resolve(new Response('', { status: 500 })),
      () => Promise.resolve(Response.json({ id: '1' }, { status: 201 })),
      () => Promise.resolve(Response.json({ error: { code: 'RULE_BROKEN', message: 'No' } }, { status: 409 })),
      () => Promise.resolve(Response.json({ id: '2' }, { status: 201 })),
    ];
    const keys: string[] = [];
    vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
      keys.push((init.headers as Record<string, string>)['Idempotency-Key']!);
      return answers[keys.length - 1]!();
    });
    const { result } = renderHook(() => useSaveOnce());
    for (let i = 0; i < answers.length; i++) await result.current('/payments', {}).catch(() => {});

    expect(keys[0]).toMatch(/^[A-Za-z0-9_-]{8,100}$/);
    expect(keys.slice(0, 3)).toEqual([keys[0], keys[0], keys[0]]);
    expect(new Set([keys[0], keys[3], keys[4]]).size).toBe(3);
  });
});
