import { parseArgs } from 'node:util';
import { createDb } from '../core/db';
import { setUpPlatformAdmin } from '../modules/platform/admin-auth';

// Creates a platform administrator, or resets one who lost the password or the phone.
// pnpm --filter @cosmo/api platform:admin --email you@example.com --name "Your Name"
const { values } = parseArgs({ options: { email: { type: 'string' }, name: { type: 'string' } } });

const url = process.env.MIGRATION_DATABASE_URL;
if (!url || !values.email) {
  console.error('Usage: --email <email> --name <name>, with MIGRATION_DATABASE_URL set');
  process.exit(1);
}

const db = createDb(url);
setUpPlatformAdmin(db, { email: values.email, name: values.name })
  .then((r) => {
    console.log('Keep these in a safe place. They are shown once.\n');
    console.log(`Email:             ${r.email}`);
    console.log(`Password:          ${r.password}`);
    console.log(`Authenticator key: ${r.secret}`);
    console.log('  Add it in Google Authenticator: + > Enter a setup key > time based\n');
    console.log('Backup codes, each works once if you lose your phone:');
    for (const c of r.codes) console.log(`  ${c}`);
    console.log('\nThen open /ar/admin on the website.');
  })
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => db.destroy());
