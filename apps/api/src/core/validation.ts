import type { z } from 'zod';
import { errors } from './errors';

// The largest real request is an import: 2,000 rows with every field filled, about 250,000 values.
const MAX_LIST = 2_000;
const MAX_VALUES = 300_000;

// Zod 3 reads a whole list and keeps a message for every bad item, also past the limit of the list. A 4 MB body of
// bad rows stops the server for seconds and fills its memory (GHSA-mrhx-c7xc-m3w5), so such a body is refused first.
function tooManyValues(input: unknown): boolean {
  let seen = 0;
  const waiting: unknown[] = [input];
  while (waiting.length) {
    const v = waiting.pop();
    if (!v || typeof v !== 'object') continue;
    if (Array.isArray(v) && v.length > MAX_LIST) return true;
    const values = Object.values(v);
    seen += values.length;
    if (seen > MAX_VALUES) return true;
    for (const x of values) if (x && typeof x === 'object') waiting.push(x);
  }
  return false;
}

// Checks a request body against its shared rule. Unknown fields are removed.
export function validate<S extends z.ZodTypeAny>(schema: S, input: unknown): z.output<S> {
  if (tooManyValues(input)) throw errors.validation({ fields: { _: 'too_many_values' } });
  const result = schema.safeParse(input ?? {});
  if (!result.success) {
    const fields: Record<string, string> = {};
    for (const issue of result.error.issues) {
      fields[issue.path.join('.') || '_'] = issue.message;
    }
    throw errors.validation({ fields });
  }
  return result.data;
}
