# Operations

**Purpose:** Tell operators how to run, migrate, and verify this checkout, and where the longer repository runbooks live.

**Audience:** People installing a local stack, preparing a deployment, or checking a release.

This page summarizes. It does not replace the repository documents:

- Local start and verification: [README.md](../../README.md)
- Production, providers, migrations: [docs/deployment.md](../deployment.md)
- Tested scope and limits: [docs/coverage.md](../coverage.md)
- Query plans and concurrency: [docs/performance.md](../performance.md)

Do not print or copy `.env` values. Keep the database volume and the private environment file together.

## Local complete stack

Requirements: Docker Compose 2.24+ and OpenSSL.

From the repository root:

```sh
sh scripts/start.sh
```

The script creates credentials only when `.env` is absent, then runs `docker compose up -d --build --wait`. Open `http://127.0.0.1:3000` and sign in with the admin email and password from that private file. The default admin email in the script is `admin@desk.test`. Register a customer to start a conversation. Mailpit at `http://127.0.0.1:8025` catches outgoing mail. The local worker has no live SMS or phone credentials.

If an installation already exists, preserve the database password and admin credentials. Add `APP_DB_PASSWORD` only as the start script and README describe. Inspect with `docker compose ps -a`. The one-shot migrate container should exit successfully. `docker compose down` keeps PostgreSQL data.

Local Compose enables the outbox worker and points SMTP at Mailpit. Change `LOCAL_DB_PORT` if 5432 is occupied.

## Run Node on the host

Use Node.js 24, npm 11, and Docker Compose. The README lists the exact Bash sequence: `npm ci`, start only the `db` service, export database and admin variables, then `npm run dev`. Visit `http://127.0.0.1:3000`. For the customer view, register a new customer or use a demo account created only when `DEMO_PASSWORD` is set, `NODE_ENV` is not production, and the ticket table is empty.

The API listens on loopback port 4000. Next.js proxies `/api`. For compiled apps: `npm run build`, then `npm start -w api` and `npm start -w web` with the same environment. Restart the API dev task after TypeScript edits.

When the API starts without `MIGRATED_EXTERNALLY=true`, it applies migrations itself.

## Production Compose

Use `compose.production.yaml` with a new project name and a private environment file outside the checkout. Required ideas, without values:

- Random URL-safe database password
- Separate random runtime password
- Initial admin email and a unique admin password (10–72 bytes)
- `PUBLIC_URL` as the external HTTPS origin with no trailing slash

Admin bootstrapping only inserts missing accounts. Changing the password variable does not rotate an existing account.

```bash
docker compose --env-file /secure/desk.env -p rasa -f compose.production.yaml config --quiet
docker compose --env-file /secure/desk.env -p rasa -f compose.production.yaml build
docker compose --env-file /secure/desk.env -p rasa -f compose.production.yaml up -d --wait
```

The API and database have no published host ports. Web binds to localhost port 3000. Put HTTPS on a reverse proxy, disable buffering for `/api/live`, allow long-lived HTTP responses, set trusted forwarding headers, and set `TRUST_PROXY_HOPS` to the verified hop count. Check `/api/health` for database availability.

Use a dedicated PostgreSQL cluster per deployment because `desk_runtime` is cluster-wide. Keep test and production databases separate. Back up and verify restore before upgrading. Schedule upgrades in a maintenance window because index creation can block writes.

Production `OUTBOX_ENABLED` defaults to false. Inspect queued jobs before enabling the worker. Provider variables, IMAP, Kavenegar, PBX, messenger, widget origins, LDAP, OIDC, API keys, and webhooks are listed in the deployment notes. Local tests did not exercise live providers.

## Migrations

Current range: `schema.sql` then `migrations/002.sql` through `016.sql`.

The Compose migrate job:

1. Applies any missing versions under advisory lock `716812`
2. Creates or updates `desk_runtime`
3. Reapplies table and sequence grants

The API then connects as `desk_runtime` with `MIGRATED_EXTERNALLY=true`.

On a schema change: add a migration, extend the version list in `Database.migrate()`, update Drizzle mappings, and review grants in `apps/api/src/migrate.ts`.

Upgrade fixture, after building the API, with `TEST_DATABASE_URL` pointing at an empty disposable database whose name ends in `_test`:

```sh
node apps/api/test/upgrade.mjs
```

The fixture starts at schema 004, populates sample records, runs two migration attempts concurrently, and checks preservation. Coverage notes a populated upgrade from 004 through 016.

Notable migration effects (details in deployment notes):

| Version | Operational note |
| --- | --- |
| 005 | Companies, teams, shifts, tags, fields; existing accounts join the default company |
| 006–008 | Macros, views, watchers, activities, notices, closing policy |
| 009 | Knowledge publishing; existing articles stay published for signed-in customers |
| 010 | Portal contracts default off |
| 011 | Advanced rules; simple flows remain the first routing stage |
| 012 | Survey metadata, boards, calls |
| 013 | IMAP, SMS choice, PBX, messenger, widget |
| 014 | Security policy, scopes, API keys, webhooks, availability |
| 015 | Form access, custom records, menu, print |
| 016 | Optional OIDC; service rename propagation |

Shift changes affect newly calculated deadlines only. Previously recorded deadlines stay unchanged.

## Verification

Stop dev servers first. Use an isolated local installation. The API suite writes to a database whose name ends in `_test`. The browser suite starts the built servers and writes to `DATABASE_URL`. Never point these tests at a live installation.

```bash
docker compose exec -T db createdb -U postgres desk_test
export TEST_DATABASE_URL="postgres://postgres:$POSTGRES_PASSWORD@127.0.0.1:5432/desk_test"
npm run build
npm test
npm run load -w api
npx playwright install chromium
npm run e2e
```

Set `CHROMIUM_PATH` to use an existing Chromium executable. Coverage notes a local run of 40 API/integration cases and 16 browser cases on PostgreSQL 17, Node.js 24, and headless Chromium. Those counts are a regression sample, not a capacity or certification claim.

The load script fails on request errors or a p95 above `LOAD_P95_MS` (default 3000). Local samples do not establish production capacity. Query-plan checks: `node apps/api/test/plans.mjs` after building, against a disposable `_test` database.

There is no automatic rollout, registry publication, or live provider setup in the verification pipeline. A manually started workflow can package images as a short-lived artifact.

## Day-two operations

| Task | Where |
| --- | --- |
| Health | `GET /api/health` through the web origin |
| Queue depth | **صف ارسال** (administrators) |
| SLA sweep | Minute worker; administrators can run the automation check |
| Close policy | **بستن خودکار** on the macros screen |
| Staff availability | **وضعیت ارجاع** |
| Security policy and scopes | **امنیت و دسترسی** |
| Directory sync | Manual action in security settings; LDAPS required |
| Lost authenticator | Separate administrative process; TOTP survives password reset |
| Backups | Database volume, including attachments and authenticator material |

Inbox paging, lock timeouts, `SKIP LOCKED` workers, and expensive legacy full-list endpoints are described in the performance notes. Monitor those against production data before adding indexes or caches.

## Related documents

- [Architecture](architecture.md) for containers, workers, and live updates
- [Data and security](data-and-security.md) for sessions, grants, and files
- [How it works](how-it-works.md) for the flows operators support
- [Features](features.md) for the screen catalog
