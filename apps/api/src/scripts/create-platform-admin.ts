import { parseArgs } from 'node:util';
import { createDb } from '../core/db';
import { createPlatformAdmin } from '../modules/platform/platform.auth';
import { printPlatformLogin, requirePlatformKey } from './platform-admin-output';

// Makes a person who can use the platform admin panel (C-98).
// pnpm --filter @cosmo/api platform:create-admin --email me@example.com --name "Ahmed"
const { values } = parseArgs({
  options: { email: { type: 'string' }, name: { type: 'string' } },
});

const url = process.env.MIGRATION_DATABASE_URL;
if (!url || !values.email || !values.name?.trim()) {
  console.error('Usage: --email <email> --name <name>, with MIGRATION_DATABASE_URL and PLATFORM_KEY set');
  process.exit(1);
}
const key = requirePlatformKey();

const db = createDb(url);
createPlatformAdmin(db, key, { email: values.email, name: values.name })
  .then((r) => {
    console.log('Platform admin created.');
    printPlatformLogin(r);
  })
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => db.destroy());
