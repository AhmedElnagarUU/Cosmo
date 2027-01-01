import { withTenant, type Db } from '../core/db';
import { logError } from '../core/log';
import { expireBatches } from '../modules/stock/stock.service';

// Background job: expired batches stop counting as available (C-55).
// Runs once at start and then every hour. It is safe to run many times.
export async function runExpiryJob(db: Db): Promise<number> {
  const wholesalers = await db.selectFrom('wholesalers').select('id').where('is_active', '=', true).execute();
  let changed = 0;
  for (const w of wholesalers) {
    changed += await withTenant(db, w.id, (trx) => expireBatches(trx, w.id));
  }
  return changed;
}

// Sessions that ended are of no use, so they are not kept
export async function deleteEndedSessions(db: Db): Promise<number> {
  const r = await db.deleteFrom('sessions').where('expires_at', '<=', new Date()).executeTakeFirst();
  return Number(r.numDeletedRows);
}

export function scheduleExpiryJob(db: Db): NodeJS.Timeout {
  const run = async () => {
    await runExpiryJob(db).catch((e) => logError('Expiry job failed', e));
    await deleteEndedSessions(db).catch((e) => logError('Deleting ended sessions failed', e));
  };
  void run();
  return setInterval(run, 60 * 60 * 1000);
}
