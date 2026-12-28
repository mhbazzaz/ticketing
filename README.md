# رسا | Rasa Desk

A Persian, right-to-left support desk built with NestJS, PostgreSQL and Next.js in an npm / Turborepo monorepo. One deployment serves one support organization. The interface uses Vazirmatn and Lucide.

![Agent inbox](docs/desktop.png)

[Mobile ticket](docs/mobile.png) · [Reference and feature coverage](docs/coverage.md)

## Run locally

Use Node.js 24, npm 11 and Docker Compose. Run these commands from the repository root in the same Bash session. Save the printed local passwords for the session. The database volume keeps the initial passwords across restarts.

```bash
npm ci
export POSTGRES_PASSWORD=$(openssl rand -hex 20)
export DATABASE_URL="postgres://postgres:$POSTGRES_PASSWORD@127.0.0.1:5432/desk"
export ADMIN_EMAIL=admin@desk.test
export ADMIN_PASSWORD=$(openssl rand -hex 16)
export DEMO_PASSWORD=$(openssl rand -hex 16)
export COOKIE_SECURE=false
printf 'Admin %s\nDemo %s\n' "$ADMIN_PASSWORD" "$DEMO_PASSWORD"
docker compose up -d db
until docker compose exec -T db pg_isready -U postgres -d desk; do sleep 1; done
npm run dev
```

Visit [127.0.0.1:3000](http://127.0.0.1:3000). Sign in with the admin email above. For the customer view use demo0@desk.test and the demo password, or register a new customer. Use **مخاطبان** to create an agent. A customer must exist before staff can open a ticket on their behalf.

The API listens on loopback port 4000. Next.js proxies /api on the same origin. To run compiled apps, run `npm run build`, then `npm start -w api` and `npm start -w web` in separate terminals with the same environment. For development, restart the API dev task after TypeScript edits.

## Verification

Stop the dev servers first. Use an isolated local installation with demo data. The API suite writes to a dedicated database whose name ends in _test. The browser suite starts the built servers and writes to DATABASE_URL. Never point these tests at a live installation.

```bash
docker compose exec -T db createdb -U postgres desk_test # once
export TEST_DATABASE_URL="postgres://postgres:$POSTGRES_PASSWORD@127.0.0.1:5432/desk_test"
npm run build
npm test
npx playwright install chromium
npm run e2e
```

Set CHROMIUM_PATH to use an existing Chromium executable. The API suite exercises sessions, authorization, assignment, deadlines, attachment visibility, replies, satisfaction and publishing. Browser tests use synthetic accounts and capture screenshots under test-results.

## Code map

- apps/api/src/main.ts composes the Nest modules into one process. Database access uses parameterized pg queries and a transaction helper. Each ticket change and its history entry commit together.
- apps/api/src/accounts.ts handles registration, staff provisioning, cookie sessions, roles and request limits. Session tokens expire in 12 hours. Only their digests are persisted.
- apps/api/src/tickets.ts owns ticket transitions, conversations, protected files and ratings. Staff can access all tickets in the organization. Customers see only their own public messages.
- apps/api/src/workspace.ts defines the service catalog, knowledge and routing modules. Rules apply to newly created tickets. Default first replies are due in 1, 4, 24 or 48 hours by priority. Follow-ups default to 8 hours and resolution to 72 hours from creation. The clock runs continuously.
- apps/api/schema.sql is applied at startup. apps/api/src/seed.ts provisions the admin once and seeds demo accounts only when explicitly enabled in a non-production environment with no tickets.
- apps/web/app contains the inbox, thread, customer forms and management screens. packages/contracts contains shared TypeScript response types.

## Deployment boundaries

Use HTTPS, leave COOKIE_SECURE enabled, set NODE_ENV=production, omit DEMO_PASSWORD and provide a private database and a unique admin password before first startup. Changing the bootstrap variables does not rotate existing passwords. The current app is for evaluation. Plan for versioned migrations, backups, rate limiting at the trusted edge, password recovery, attachment scanning and monitoring before operating with real customers. The queue and reports currently load all visible tickets. Add server-side paging and aggregation before large-scale use.
