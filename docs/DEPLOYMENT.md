# Deployment

This guide covers running the system on a real host. Local development is in [SETUP.md](SETUP.md); every variable is in [CONFIGURATION.md](CONFIGURATION.md); the security checklist is in [SECURITY.md](SECURITY.md).

The short version: **use a hosted PostgreSQL, set `DEMO_MODE=false`, set a strong `AUTH_SECRET`, serve over HTTPS, and create the first librarian with `ADMIN_*`.**

---

## 1. Pre-flight

Before deploying:

```bash
npm ci
npm run typecheck
npm run lint
npm run verify
npm run verify:server
npx tsx scripts/verify-analytics.ts
npx tsx scripts/verify-topup.ts
npm run build
```

Checklist:

- [ ] Everything above passes.
- [ ] A PostgreSQL database exists (Neon, Supabase, Railway, Render, RDS, Azure, or self-hosted).
- [ ] The connection string works from the host.
- [ ] `AUTH_SECRET` is generated and stored as a secret.
- [ ] `ADMIN_EMAIL` / `ADMIN_PASSWORD` are ready for the first librarian.
- [ ] The public HTTPS URL is known (`APP_URL`).
- [ ] A backup plan exists.

---

## 2. How the app starts in production

`npm run build` compiles the Next.js app. `npm run start` runs the production server on `PORT` (default 3000).

At startup, `instrumentation-node.ts`:

1. opens the database (`DATABASE_URL` or PGlite),
2. applies pending migrations under an advisory lock,
3. bootstraps an empty database:
   - `DEMO_MODE=false` → creates one librarian from `ADMIN_*`,
   - `DEMO_MODE=true` → seeds the demo,
4. in demo mode only, tops up the demo to today,
5. logs `[database] ready (...)` and begins serving.

A bad configuration (unreachable database, missing `ADMIN_PASSWORD` on an empty production database, unreadable `.data` when no `AUTH_SECRET` is set) exits with a clear message before accepting traffic. That is intentional: fail at boot, not on the first sign-in.

---

## 3. Option A — Vercel

Vercel runs serverless functions. **PGlite cannot be used**: the filesystem is ephemeral and read-only outside `/tmp`. You must provide `DATABASE_URL`.

### Steps

1. Push the repository to GitHub/GitLab/Bitbucket.
2. **New Project** in Vercel and import the repo.
3. Framework preset: **Next.js**. Build command `npm run build`, output handled automatically.
4. Environment variables (Production and Preview):

   ```dotenv
   DATABASE_URL=postgresql://...        # pooled/serverless connection string
   AUTH_SECRET=<long random value>
   DEMO_MODE=false
   ADMIN_EMAIL=library@yourcollege.ac.in
   ADMIN_PASSWORD=<strong password>
   ADMIN_NAME=Head Librarian
   APP_URL=https://your-app.vercel.app
   ```

5. Deploy. The first request runs migrations and creates the librarian.
6. Sign in, change the password, enrol members and import the catalogue.

Notes:

- Use the connection string your provider labels for serverless/pooled connections.
- Keep `DATABASE_POOL_MAX` modest (for example 3–5) on serverless plans.
- Do not write to `.data`; the filesystem is not durable.
- Set the function region close to the database to reduce latency.
- Preview deployments share the production database unless you give them a separate one. Use a separate database for previews if that matters.

---

## 4. Option B — Railway, Render or Fly.io

These platforms run a long-lived Node process, so both Postgres and PGlite are technically possible. Use hosted Postgres for anything real.

### Railway

1. Create a project and add **PostgreSQL**.
2. Add a service from the repo. Build `npm ci && npm run build`, start `npm run start`.
3. Copy the database's internal connection string into `DATABASE_URL`.
4. Add the other variables from section 3.
5. Deploy and check the logs for `[database] ready (Postgres, production mode)`.

### Render

1. **New → Web Service**, connect the repo.
2. Environment: Node 20. Build `npm ci && npm run build`. Start `npm run start`.
3. Create a Render PostgreSQL instance and use its internal URL.
4. Add the variables. Set the health check path to `/api/state` (it returns JSON even when signed out).
5. Deploy.

### Fly.io

1. `fly launch` with a Node app, or write a `Dockerfile` (section 6).
2. `fly postgres create` and `fly postgres attach`.
3. `fly secrets set AUTH_SECRET=... DEMO_MODE=false ADMIN_EMAIL=... ADMIN_PASSWORD=... APP_URL=...`
4. `fly deploy`.

Notes:

- If you use PGlite on these platforms, attach a persistent volume and run **exactly one** instance. A rolling deploy with two instances will corrupt or lock the database.
- Configure the platform health check to tolerate a slower first boot (migrations and seeding).

---

## 5. Option C — VPS (Ubuntu) with systemd and nginx

A small VPS is a good fit for a college library.

### 5.1 Install Node and PostgreSQL

```bash
# Node 20 via NodeSource
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs postgresql nginx

node --version   # v20.x
```

### 5.2 Create the database

```bash
sudo -u postgres psql
```

```sql
CREATE USER lms WITH PASSWORD 'change-me';
CREATE DATABASE lms OWNER lms;
\q
```

Connection string:

```text
postgresql://lms:change-me@127.0.0.1:5432/lms
```

### 5.3 Deploy the app

```bash
sudo mkdir -p /srv/lms && sudo chown "$USER":"$USER" /srv/lms
cd /srv/lms
git clone <repo> .
npm ci
npm run build
```

Create `/srv/lms/.env.production`:

```dotenv
NODE_ENV=production
PORT=3000
DATABASE_URL=postgresql://lms:change-me@127.0.0.1:5432/lms
AUTH_SECRET=<generated>
DEMO_MODE=false
ADMIN_EMAIL=library@yourcollege.ac.in
ADMIN_PASSWORD=<strong password>
ADMIN_NAME=Head Librarian
APP_URL=https://library.yourcollege.ac.in
```

Protect it:

```bash
chmod 600 /srv/lms/.env.production
```

### 5.4 systemd service

`/etc/systemd/system/lms.service`:

```ini
[Unit]
Description=MIT Central Library
After=network.target postgresql.service

[Service]
Type=simple
User=www-data
WorkingDirectory=/srv/lms
EnvironmentFile=/srv/lms/.env.production
ExecStart=/usr/bin/npm run start
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

```bash
sudo chown -R www-data:www-data /srv/lms
sudo systemctl daemon-reload
sudo systemctl enable --now lms
sudo systemctl status lms
```

### 5.5 nginx reverse proxy

`/etc/nginx/sites-available/lms`:

```nginx
server {
  listen 80;
  server_name library.yourcollege.ac.in;

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 120s;
  }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/lms /etc/nginx/sites-enabled/lms
sudo nginx -t && sudo systemctl reload nginx
```

`X-Forwarded-Proto` is important: the app uses it to mark the session cookie `Secure` and to decide HTTPS behaviour.

### 5.6 HTTPS with Let's Encrypt

```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d library.yourcollege.ac.in
sudo systemctl enable --now certbot.timer
```

### 5.7 Updates

```bash
cd /srv/lms
git pull
npm ci
npm run build
sudo systemctl restart lms
```

Migrations run automatically at restart. Back up first (section 8).

---

## 6. Option D — Docker

`Dockerfile`:

```dockerfile
FROM node:20-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:20-bookworm-slim AS run
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/next.config.mjs ./next.config.mjs
EXPOSE 3000
CMD ["npm", "run", "start"]
```

`.dockerignore`:

```text
node_modules
.next
.data
.env
.env.local
*.tsbuildinfo
```

Build and run:

```bash
docker build -t lms .
docker run --rm -p 3000:3000 --env-file .env.production lms
```

With Compose:

```yaml
services:
  db:
    image: postgres:16
    environment:
      POSTGRES_USER: lms
      POSTGRES_PASSWORD: change-me
      POSTGRES_DB: lms
    volumes:
      - pgdata:/var/lib/postgresql/data
  app:
    build: .
    environment:
      DATABASE_URL: postgresql://lms:change-me@db:5432/lms
      AUTH_SECRET: ${AUTH_SECRET}
      DEMO_MODE: "false"
      ADMIN_EMAIL: ${ADMIN_EMAIL}
      ADMIN_PASSWORD: ${ADMIN_PASSWORD}
      ADMIN_NAME: Head Librarian
      APP_URL: https://library.yourcollege.ac.in
    depends_on:
      - db
    ports:
      - "3000:3000"
volumes:
  pgdata:
```

The first build needs internet access for Google Fonts. Build once, then deploy the image.

---

## 7. First-run steps after deployment

1. Open the public URL.
2. Sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`.
3. Change the password immediately (**Profile → Change password**).
4. Create an assistant account if needed (enrol as Staff, then set `staff_role` to assistant through the database or an admin workflow).
5. Enrol real members (**Members → Enrol** or **Import CSV**).
6. Import the catalogue (**Books → Import CSV** or add by ISBN).
7. Set rules, holidays and opening hours (**Rules & Settings**).
8. Post a welcome notice.
9. Confirm the production database contains no demo rows.
10. Verify sign-in, issuing, returning, fines and analytics once.

---

## 8. Backups

### Hosted Postgres

```bash
pg_dump --format=custom --no-owner --file=lms-$(date +%F).dump "$DATABASE_URL"
pg_restore --clean --if-exists --no-owner --dbname="$DATABASE_URL" lms-YYYY-MM-DD.dump
```

Schedule daily backups and keep several generations. Test a restore into a scratch database at least once.

What must be included:

- `users`, `credentials` (otherwise everyone is locked out),
- `books`, `copies`, `loans`, `reservations`, `fines`,
- `settings`, `activity`, `notifications`,
- `email_prefs`, `outbox`, `book_requests`, `notices`, `visits`.

A `pg_dump` of the whole database covers all of it.

### PGlite

Stop the app, copy `.data/pglite` to a safe location, restart. Restore by replacing the folder while stopped. Do not copy a live PGlite folder.

---

## 9. E-mail delivery

Demo mode writes messages to `outbox`. To send real mail:

1. Choose a provider (SMTP, Amazon SES, Resend, SendGrid, Postmark, …).
2. Add its credentials as environment variables.
3. In `server/extras.ts`, extend `queueEmails` to call the provider after inserting the outbox row (or move sending to a small worker that drains the outbox).
4. Keep the unsubscribe token and `APP_URL`.
5. Configure SPF, DKIM and DMARC for the sending domain.

Never send from the request transaction without a timeout and error handling; a slow provider should not block circulation.

---

## 10. Scaling

The current design is comfortable for a single college:

- one or two app instances,
- about a thousand members,
- tens of thousands of historical loans.

If you need more:

| Bottleneck | Change |
| --- | --- |
| Whole working window per mutation | Move actions to targeted SQL |
| Global advisory write lock | Shard by library or use finer locks |
| In-memory rate limiter | Shared Redis store |
| Analytics recomputation | Materialised views or a warehouse |
| PGlite | Hosted Postgres (required for multiple instances) |
| No background worker | Add a queue for e-mail and housekeeping |

Do not run multiple app instances against the same PGlite folder.

---

## 11. Monitoring

- Watch the process logs for `[database] ready`, `[demo]`, and `[action:<name>]` errors.
- Use the platform health check against `/api/state`; it returns JSON when signed out.
- Alert on repeated 500s and on database connection failures.
- Monitor disk for backups and, if used, PGlite.
- Check the outbox size if e-mail is not being drained.
- Review the `activity` table for unexpected bulk changes.

---

## 12. Rollback

1. Stop the app.
2. Restore the previous release (`git checkout <tag>` or the previous image).
3. If the release added a migration, restoring the old code against a newer schema is usually safe for additive migrations, but **restore the database backup** if the migration changed or removed data.
4. `npm ci && npm run build` and restart.
5. Confirm sign-in and one circulation action.

Always back up before deploying a release that includes a migration.

---

## 13. Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Boot exits with a database error | Wrong `DATABASE_URL`, database asleep, firewall, or missing TLS parameters. Test with `psql`. |
| `AUTH_SECRET must be at least 16 characters` | Use a longer random value. |
| `DEMO_MODE is off and the database is empty` | Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` (8+ chars) for the first boot. |
| Everyone is signed out after deploy | `AUTH_SECRET` changed or a new instance generated its own. Set one shared value. |
| Sessions disappear on serverless | No shared `AUTH_SECRET`, or the cookie is not `Secure` behind a proxy that does not send `X-Forwarded-Proto`. |
| Database locked (PGlite) | Two instances or two processes on one folder. Use Postgres or scale to one instance. |
| 502 from nginx | App not running or wrong port. Check `systemctl status lms` and the service logs. |
| Camera does not open | HTTPS is required. Check the browser permission and the `Permissions-Policy` header. |
| Slow first request on serverless | Cold start plus migrations. Keep the database warm or run migrations in the deploy step. |
| Fonts fail during build | The build host has no internet. Build where Google Fonts is reachable, or self-host the fonts. |
| Outbox grows forever | E-mail delivery is not integrated or failing. Drain or prune it. |

---

## 14. Go-live checklist

- [ ] Production database provisioned and backed up.
- [ ] `DEMO_MODE=false`; no demo rows.
- [ ] `AUTH_SECRET` set in the host, shared by all instances.
- [ ] `ADMIN_*` used once; staff passwords changed.
- [ ] HTTPS enforced; HSTS enabled; security headers added.
- [ ] `APP_URL` correct for unsubscribe links.
- [ ] E-mail provider configured (or delivery intentionally deferred).
- [ ] Rate limiting shared if multiple instances.
- [ ] Monitoring and alerting on.
- [ ] Restore tested from a backup.
- [ ] Manual smoke test of sign-in, issue, return, fine and analytics.
