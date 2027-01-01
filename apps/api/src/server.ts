import { config } from './core/config';
import { createAiClient } from './core/ai';
import { createDb } from './core/db';
import { createSpeechClient } from './core/speech';
import { createApp } from './app';
import { scheduleExpiryJob } from './jobs/expiry';
import { scheduleTotalsCheck } from './jobs/totals-check';
import { scheduleWaitingOrdersJob } from './jobs/waiting-orders';

const db = createDb(config.databaseUrl);
const app = createApp(
  db,
  config.anthropicApiKey ? createAiClient(config.anthropicApiKey, config.aiModel) : null,
  config.platformKey,
  config.elevenLabsApiKey ? createSpeechClient(config.elevenLabsApiKey) : null,
);

const server = app.listen(config.port, () => {
  console.log(`Cosmo API listening on port ${config.port}`);
});

const expiryTimer = scheduleExpiryJob(db);
const waitingTimer = scheduleWaitingOrdersJob(db);
const stopTotalsCheck = scheduleTotalsCheck(db);

async function shutdown() {
  clearInterval(expiryTimer);
  clearInterval(waitingTimer);
  stopTotalsCheck();
  server.close();
  await db.destroy();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
