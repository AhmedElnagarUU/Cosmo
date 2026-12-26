'use client';

import type { ApiErrorBody } from '@cosmo/shared';
import { ApiError } from './api';

// Sends a picture as the raw request body. api() only sends JSON.
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const IMAGE_MAX_BYTES = 10 * 1024 * 1024;

export async function uploadImage<T>(path: string, file: File): Promise<T> {
  const locale = (typeof document !== 'undefined' && document.documentElement.lang) || 'ar';
  const text = (en: string, ar: string) => (locale === 'en' ? en : ar);
  if (!IMAGE_TYPES.includes(file.type)) {
    throw new ApiError(400, 'VALIDATION_FAILED', text('Choose a JPG, PNG, or WebP picture', 'اختر صورة بصيغة JPG أو PNG أو WebP'));
  }
  if (file.size > IMAGE_MAX_BYTES) {
    throw new ApiError(400, 'VALIDATION_FAILED', text('The picture is larger than 10 MB', 'حجم الصورة أكبر من ١٠ ميجابايت'));
  }
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Accept-Language': locale, 'Content-Type': file.type },
      body: file,
    });
  } catch {
    throw new ApiError(0, 'SERVER_ERROR', text('No connection. Please try again.', 'لا يوجد اتصال. حاول مرة أخرى.'));
  }
  const data = (await res.json().catch(() => ({}))) as unknown;
  if (!res.ok) {
    const err = (data as ApiErrorBody).error;
    throw new ApiError(res.status, err?.code ?? 'SERVER_ERROR', err?.message ?? 'Error', err?.details);
  }
  return data as T;
}
