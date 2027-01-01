'use client';

import { useRef } from 'react';
import { ApiError, post } from './api';

const newKey = () => 'k' + Math.random().toString(36).slice(2) + Date.now().toString(36);

// Sends a payment so that it is saved once, also when the answer is lost and the person presses again.
// The code stays the same until the backend gives a clear answer (docs/technical/02-api-design.md).
export function useSaveOnce() {
  const key = useRef(newKey());
  return async <T>(path: string, body: unknown): Promise<T> => {
    try {
      const answer = await post<T>(path, body, { 'Idempotency-Key': key.current });
      key.current = newKey();
      return answer;
    } catch (e) {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) key.current = newKey();
      throw e;
    }
  };
}
