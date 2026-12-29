// Prints the settings to paste into Railway, with new random secrets (docs/technical/06-deployment.md).
//   node deploy/railway-variables.mjs
// Run it once per environment. Never save the output in Git, and keep a safe copy of PLATFORM_KEY.
import { randomBytes } from 'node:crypto';

const secret = () => randomBytes(32).toString('hex');
const database = '@${{Postgres.PGHOST}}:${{Postgres.PGPORT}}/${{Postgres.PGDATABASE}}';

console.log(`
=== Service "api" -> Variables -> Raw Editor ===

RAILWAY_DOCKERFILE_PATH=apps/api/Dockerfile
PORT=4000
ADMIN_DATABASE_URL=\${{Postgres.DATABASE_URL}}
MIGRATION_DATABASE_URL=postgres://cosmo_owner:${secret()}${database}
DATABASE_URL=postgres://cosmo_app:${secret()}${database}
WEB_ORIGIN=https://\${{web.RAILWAY_PUBLIC_DOMAIN}}
COOKIE_SECURE=true
CLIENT_IP_HEADER=x-real-ip
PLATFORM_KEY=${randomBytes(32).toString('base64')}
STORAGE_DRIVER=r2
R2_ACCOUNT_ID=write-yours-here
R2_ACCESS_KEY_ID=write-yours-here
R2_SECRET_ACCESS_KEY=write-yours-here
R2_BUCKET=write-yours-here
R2_PUBLIC_URL=write-yours-here

=== Service "web" -> Variables -> Raw Editor ===

RAILWAY_DOCKERFILE_PATH=apps/web/Dockerfile
PORT=3000
API_URL=http://api.railway.internal:4000

=== Only for the test server, in "api": the password of every demo account ===

DEMO_PASSWORD=${randomBytes(6).toString('hex')}
`);
