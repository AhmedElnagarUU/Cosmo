'use client';

import type { Box } from '@cosmo/shared';
import type { ApiErrorBody, ErrorCode } from '@cosmo/shared';

// The only place that talks to the backend (docs/technical/03-project-structure.md).
// The browser sends requests to this website, and Next.js passes them to Express.

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: ErrorCode,
    message: string,
    public details?: Record<string, unknown>,
  ) {
    super(message);
  }
  get fields(): Record<string, string> {
    return ((this.details?.fields as Record<string, string>) ?? {});
  }
}

function currentLocale(): string {
  if (typeof document === 'undefined') return 'ar';
  return document.documentElement.lang || 'ar';
}

const noConnection = () => new ApiError(0, 'SERVER_ERROR', currentLocale() === 'en' ? 'No connection. Please try again.' : 'لا يوجد اتصال. حاول مرة أخرى.');

export async function api<T = unknown>(method: string, path: string, body?: unknown, extraHeaders: Record<string, string> = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        'Accept-Language': currentLocale(),
        ...extraHeaders,
        // A file upload sets its own Content-Type, with the boundary
        ...(body !== undefined && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw noConnection();
  }
  const data = (await res.json().catch(() => ({}))) as unknown;
  if (!res.ok) throw refused(res.status, data);
  return data as T;
}

function refused(status: number, data: unknown) {
  const err = (data as ApiErrorBody).error;
  return new ApiError(status, err?.code ?? 'SERVER_ERROR', err?.message ?? 'Error', err?.details);
}

// A PDF made by the backend, in the language of the screen
export async function getPdf(path: string, name: string): Promise<File> {
  let res: Response;
  let blob: Blob;
  try {
    res = await fetch(`/api/v1${path}`, { credentials: 'same-origin', headers: { 'Accept-Language': currentLocale() } });
    if (!res.ok) throw refused(res.status, await res.json().catch(() => ({})));
    blob = await res.blob();
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw noConnection();
  }
  return new File([blob], name, { type: 'application/pdf' });
}

export const get = <T>(path: string) => api<T>('GET', path);
export const post = <T>(path: string, body?: unknown, headers?: Record<string, string>) => api<T>('POST', path, body ?? {}, headers);
export const patch = <T>(path: string, body: unknown) => api<T>('PATCH', path, body);
export const put = <T>(path: string, body: unknown) => api<T>('PUT', path, body);
export const del = <T>(path: string) => api<T>('DELETE', path);
// Sends one file as a form upload, for example a product photo
export function upload<T>(path: string, field: string, file: File) {
  const form = new FormData();
  form.append(field, file);
  return api<T>('PUT', path, form);
}

// Types of the answers used by the screens
export type OpenStatus =
  | { open: true; closesAt: string }
  | { open: false; nextOpening: { date: string; time: string } | null };

export interface Me {
  userId: string;
  userType: 'employee' | 'customer';
  name: string;
  isOwner: boolean;
  boxes: Box[];
  employeeId: string | null;
  customerId: string | null;
  mustChangePassword: boolean;
  wholesaler: { name: string; loginCode: string };
  openStatus: OpenStatus;
}

export interface FirstLogin {
  loginCode: string;
  phone: string;
  temporaryPassword: string;
}
