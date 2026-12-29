# Deployment

How Cosmo goes online. Photos go to Cloudflare R2 (C-104). Railway is proposed for the app and the database, and waits for the project owner's yes (O-13).

## The parts

```mermaid
flowchart LR
    B[Phone or computer] -->|HTTPS| W[web<br/>the website]
    W -->|private network| A[api<br/>the backend]
    A -->|private network| D[(Postgres)]
    A -->|save photos| R[Cloudflare R2]
    B -->|load photos| R
```

Only `web` has a public address. `api` and `Postgres` must never get one: the backend trusts the visitor address that `web` passes on, and uses it to limit login tries.

| Environment | Railway plan | Data |
|---|---|---|
| Staging (first) | Hobby is enough | Demo data only |
| Production (the pilot) | Pro, for point-in-time recovery of the database | Real wholesalers |

## Setting up staging

Railway may rename buttons. The names of the services must be exactly `web`, `api`, and `Postgres`, because the settings use them.

**1. Cloudflare R2.** Follow "Setting up R2" in [Product images](../sub-plans/14-product-images.md), with a bucket named `cosmo-images-staging`. The public `r2.dev` address is fine for staging. Keep the five values for step 4.

**2. The settings.** On your computer, run:

```bash
node deploy/railway-variables.mjs
```

It prints the settings with new random secrets. Do not save them in Git or send them in a chat. Keep a copy of `PLATFORM_KEY` in a password manager.

**3. The Railway project.** Choose a region in Europe for all three services.

1. Create an empty project.
2. Add a PostgreSQL database. It is named `Postgres`.
3. Add an empty service and name it `api`. Add another and name it `web`.
4. In `web`, open Settings → Networking and generate a domain with port `3000`. Give no domain to `api`.

**4. Variables.** In `api` and `web`, open Variables → Raw Editor and paste the matching part. Replace every `write-yours-here`. Add `DEMO_PASSWORD` to `api`.

**5. Connect GitHub.** In the Settings of `api`, then of `web`:

- connect the repository `Cosmo`, branch `main`, and leave the root directory empty;
- turn on **Wait for CI**, so a version with a failed check is not published;
- keep one replica of `api`. Its timers and login limits live in one process.

For `api`, set the health check path to `/health`. Deploy `api` first, then `web`.

**6. Demo data and your admin account.** In the menu of the `api` service, copy the SSH command and run it on your computer (it needs the Railway CLI). Then, inside the server:

```bash
node dist/scripts/seed-demo.js
node dist/scripts/create-platform-admin.js --email you@example.com --name "Your name"
```

**7. Try it.** Open `https://<web address>/ar/platform/login`, or `/ar/login/nour-pharma` with the password in `DEMO_PASSWORD`.

## What happens on every new version

1. The checks run on GitHub. One of them builds both server images and tries them (`deploy/test-images.sh`).
2. Railway builds `apps/api/Dockerfile` and `apps/web/Dockerfile`.
3. `api` prepares the database before it starts: it makes the accounts `cosmo_owner` and `cosmo_app` if needed, then runs the new migrations. If this fails, the new version does not start.
4. The backend starts with the `cosmo_app` account only, so row level security always applies.

The old version still runs for a moment after the migrations of the new one, so a migration must not remove something the old version uses. Remove it one version later.

## Good to know

- `web` saves the address of the backend while building. After changing `API_URL`, build again.
- To change a database password, change it in the variable and restart `api`.
- `demo:seed` refuses to run on a server without `DEMO_PASSWORD`. Never set that in production.
- Login limits need the real address of the visitor. Railway puts it in `X-Real-IP` (`CLIENT_IP_HEADER`). Its users reported a wrong value when Railway's CDN is on, so keep the CDN off, and check this on staging: 31 wrong logins on one phone network must not block another network.

## Before the first real wholesaler

- [ ] A separate production environment, with its own secrets and its own R2 bucket and address
- [ ] Railway Pro, with point-in-time recovery on
- [ ] A daily copy of the database outside Railway, kept 30 days ([Security](04-security.md) section 6). Not built yet
- [ ] A restore tried on a separate database
- [ ] A lawyer's answer about keeping the data of Egyptian pharmacies on servers outside Egypt
