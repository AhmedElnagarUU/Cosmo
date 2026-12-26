'use client';

import { createContext, useContext } from 'react';
import { ApiError, api } from './api';

// Requests of the platform admin panel (docs/sub-plans/13-platform-admin-panel.md).
// When the session has ended, the page is loaded again at the panel's own login, so nothing stays on the screen.
async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  try {
    return await api<T>(method, `/platform${path}`, body);
  } catch (e) {
    if (e instanceof ApiError && e.code === 'NOT_LOGGED_IN' && path !== '/login') {
      const first = path === '/me'; // opened without a session: no need to say that it ended
      window.location.replace(`/${document.documentElement.lang}/platform/login${first ? '' : '?ended'}`);
    }
    throw e;
  }
}
export const platformGet = <T>(path: string) => call<T>('GET', path);
export const platformPost = <T>(path: string, body: unknown = {}) => call<T>('POST', path, body);
export const platformPatch = <T>(path: string, body: unknown) => call<T>('PATCH', path, body);
export const platformDel = <T>(path: string) => call<T>('DELETE', path);
export function platformUpload<T>(path: string, field: string, file: File) {
  const form = new FormData();
  form.append(field, file);
  return call<T>('PUT', path, form);
}

export interface PlatformMe {
  name: string;
  email: string;
  mustChangePassword: boolean;
}

export interface Wholesaler {
  id: string;
  name: string;
  loginCode: string;
  isActive: boolean;
  createdAt: string;
  phone: string | null;
  address: string | null;
  totals: { customers: number; employees: number; ordersThisMonth: number; lastActivityAt: string | null };
}

export interface WholesalerDetails extends Wholesaler {
  owners: { id: string; name: string; phone: string; isActive: boolean }[];
}

export interface Summary {
  active: number;
  stopped: number;
  customers: number;
  uniqueCustomers: number;
  products: number;
  suggestions: number;
  suggestionsWithoutImage: number;
}

export const PlatformContext = createContext<{ me: PlatformMe; reload: () => Promise<void> } | null>(null);

export function usePlatform() {
  const c = useContext(PlatformContext);
  if (!c) throw new Error('usePlatform is used outside the platform panel');
  return c;
}
