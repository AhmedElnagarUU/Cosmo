import { config } from './core/config';
import { createDb } from './core/db';
import { createApp } from './app';
import { scheduleExpiryJob } from './jobs/expiry';
import { scheduleWaitingOrdersJob } from './jobs/waiting-orders';

const db = createDb(config.databaseUrl);
const platformDb = config.platformDatabaseUrl ? createDb(config.platformDatabaseUrl) : undefined;
const app = createApp(db, platformDb);

const server = app.listen(config.port, () => {
  console.log(`Cosmo API listening on port ${config.port}`);
});

const expiryTimer = scheduleExpiryJob(db);
const waitingTimer = scheduleWaitingOrdersJob(db);

async function shutdown() {
  clearInterval(expiryTimer);
  clearInterval(waitingTimer);
  server.close();
  await db.destroy();
  await platformDb?.destroy();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
