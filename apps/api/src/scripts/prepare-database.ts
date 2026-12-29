import { setTimeout as wait } from 'node:timers/promises';
import pg from 'pg';
import { migrate } from './migrate';

// Runs on the server before every start (docker-start.sh). Makes the two database accounts of
// db-init/01-roles.sql, then runs the new migrations. Safe to run again.
//   ADMIN_DATABASE_URL       the administrator the hosting service gives us
//   MIGRATION_DATABASE_URL   cosmo_owner, which owns the tables
//   DATABASE_URL             cosmo_app, which the running app uses

function account(variable: string, expectedUser: string): { url: string; user: string; password: string } {
  const url = process.env[variable];
  if (!url) throw new Error(`Missing environment variable ${variable}`);
  const { username, password } = new URL(url);
  // An administrator here would switch off row level security without anyone noticing
  if (username !== expectedUser) throw new Error(`${variable} must use the account ${expectedUser}`);
  if (password.length < 16) throw new Error(`The password in ${variable} is too short. Use at least 16 characters`);
  return { url, user: username, password: decodeURIComponent(password) };
}

// A new server can start a few seconds before its database or its private network
async function connect(connectionString: string): Promise<pg.Client> {
  for (let attempt = 1; ; attempt++) {
    const client = new pg.Client({ connectionString, connectionTimeoutMillis: 5000 });
    try {
      await client.connect();
      return client;
    } catch (e) {
      await client.end().catch(() => {});
      if (attempt === 15) throw e;
      console.log('Waiting for the database');
      await wait(2000);
    }
  }
}

async function main() {
  const adminUrl = process.env.ADMIN_DATABASE_URL;
  if (!adminUrl) throw new Error('Missing environment variable ADMIN_DATABASE_URL');
  const owner = account('MIGRATION_DATABASE_URL', 'cosmo_owner');
  const app = account('DATABASE_URL', 'cosmo_app');

  const client = await connect(adminUrl);
  try {
    for (const { user, password } of [owner, app]) {
      const found = await client.query('select 1 from pg_roles where rolname = $1', [user]);
      const verb = found.rowCount ? 'ALTER' : 'CREATE';
      await client.query(`${verb} ROLE ${user} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB PASSWORD ${client.escapeLiteral(password)}`);
    }
    const { rows } = await client.query<{ name: string }>('select current_database() as name');
    await client.query(`GRANT CONNECT, CREATE ON DATABASE ${client.escapeIdentifier(rows[0]!.name)} TO cosmo_owner`);
    await client.query('ALTER SCHEMA public OWNER TO cosmo_owner');
  } finally {
    await client.end();
  }

  await migrate(owner.url);
  console.log('Database is up to date');
}

main().catch((e) => {
  console.error(`Preparing the database failed: ${(e as Error).message}`);
  process.exit(1);
});
