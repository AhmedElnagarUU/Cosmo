import { parseArgs } from 'node:util';
import { createDb } from '../core/db';
import { resetPlatformAdmin } from '../modules/platform/platform.auth';
import { printPlatformLogin, requirePlatformKey } from './platform-admin-output';

// For a lost phone or a forgotten password: new password, new authenticator key, all sessions end.
// pnpm --filter @cosmo/api platform:reset-admin --email me@example.com
const { values } = parseArgs({ options: { email: { type: 'string' } } });

const url = process.env.MIGRATION_DATABASE_URL;
if (!url || !values.email) {
  console.error('Usage: --email <email>, with MIGRATION_DATABASE_URL and PLATFORM_KEY set');
  process.exit(1);
}
const key = requirePlatformKey();

const db = createDb(url);
resetPlatformAdmin(db, key, values.email)
  .then((r) => {
    console.log('Platform admin reset. The old password and the old authenticator key no longer work.');
    printPlatformLogin(r);
  })
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => db.destroy());
