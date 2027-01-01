# Putting Cosmo online

Everything runs on one Linux server with Docker. `compose.yml` starts six parts:

| Part | Work |
|---|---|
| `caddy` | The only door to the internet. It makes the HTTPS certificate by itself |
| `web` | The website |
| `api` | The backend, and Chromium for the PDF of an invoice |
| `migrate` | Changes the tables for a new version, then stops |
| `db` | PostgreSQL 16. It sends every change to the backup storage, at least once a minute |
| `backup` | A full backup every night, kept for 30 days, encrypted |

GitHub tests all of this after every push: it starts the parts, makes a real order, loses the database, and brings it back ([test/stack.sh](test/stack.sh)).

## What you need

1. **A server** with Ubuntu, 2 processors, 4 GB of memory, and 40 GB of disk. Nothing else runs on it.
2. **A domain**, for example `app.example.com`, with an A record that points to the server.
3. **Two buckets in Cloudflare R2**, each with its own key:
   - one public, for product photos ([how](../docs/workflows/14-product-images.md));
   - one **private**, for backups.

## The first time

```bash
# 1. Docker, and a firewall. 22 is for SSH
curl -fsSL https://get.docker.com | sh
ufw allow 22 && ufw allow 80 && ufw allow 443 && ufw --force enable

# 2. The code. The server needs its own read-only deploy key on GitHub
git clone git@github.com:AhmedElnagarUU/Cosmo.git cosmo && cd cosmo/deploy

# 3. The settings. This makes strong passwords
./new-env.sh app.example.com
nano .env              # fill in the two buckets

# 4. Start. The first time takes about 10 minutes
./release.sh
```

Now copy `deploy/.env` to a password manager. **Without `BACKUP_PASSWORD` no backup can be opened.**

Then make the platform admin and the first wholesaler:

```bash
docker compose run --rm migrate node dist/scripts/create-platform-admin.js --email you@example.com --name "Your name"
docker compose run --rm migrate node dist/scripts/create-wholesaler.js --name "Name" --login-code code --owner-name "First Last" --owner-phone 01012345678
```

Last, let a free service such as UptimeRobot open `https://app.example.com/health` every 5 minutes and tell you when it does not answer. For other alerts, fill in `ALERT_URL`.

## Every day

| I want to | Command, in the `deploy` folder |
|---|---|
| Put a new version online | `git pull && ./release.sh` |
| See if all is well | `docker compose ps` |
| Read the log of the API | `docker compose logs --tail 100 api` |
| See the backups | `docker compose exec -u postgres db pgbackrest info` |
| Check that the newest backup opens | `./test-restore.sh` |
| Go back to an earlier moment | `./restore.sh "2027-01-15 13:45:00+02"` **Everything after it is lost** |
| Change a setting | Change `.env`, then `docker compose up -d` |

**Once a month, test the backup on another computer with Docker:** copy the code and `.env` there, and run `docker compose build db && ./test-restore.sh`. It only reads the backup storage and starts nothing. Delete `.env` there afterwards.

`docker compose down` keeps the data. `docker compose down -v` **deletes it**.

The database passwords are used only when the database is new. To change one later, change it in PostgreSQL too.

## The server is lost

On a new server do steps 1 and 2. Put the saved `.env` in the `deploy` folder. Then, **before** `release.sh`:

```bash
docker compose build && ./restore.sh
```

At most about one minute of work is lost.

## Staging

Use a second server, with its own `.env` and its own buckets. Never the same backup bucket.
