import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, get, post } from '@/lib/api';

const answer = (status: number, body: string) => vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })));
const errorOf = (p: Promise<unknown>) => p.then(() => null, (e: unknown) => e as ApiError);
afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.lang = '';
});

describe('talking to the server', () => {
  it('sends the language of the page and returns the answer', async () => {
    document.documentElement.lang = 'en';
    answer(200, '{"id":"1"}');
    expect(await post('/orders', { a: 1 })).toEqual({ id: '1' });
    expect(fetch).toHaveBeenCalledWith('/api/v1/orders', expect.objectContaining({ method: 'POST', body: '{"a":1}', headers: { 'Accept-Language': 'en', 'Content-Type': 'application/json' } }));
  });

  it('turns a refusal into an error with the message and the fields', async () => {
    answer(400, '{"error":{"code":"VALIDATION_FAILED","message":"Check the form","details":{"fields":{"phone":"invalid_phone"}}}}');
    expect(await errorOf(get('/x'))).toMatchObject({ status: 400, code: 'VALIDATION_FAILED', message: 'Check the form', fields: { phone: 'invalid_phone' } });
  });

  it('gives a clear error when there is no connection, or an answer that is not ours', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('failed'))));
    expect((await errorOf(get('/x')))!.message).toMatch(/[ء-ي]/);
    answer(502, '<html>Bad gateway</html>');
    expect(await errorOf(get('/x'))).toMatchObject({ status: 502, code: 'SERVER_ERROR', fields: {} });
  });
});
