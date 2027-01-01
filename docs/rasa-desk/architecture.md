# Architecture

**Purpose:** Describe how Rasa Desk is put together at runtime: context, monorepo, containers, request path, data, workers, and live updates.

**Audience:** Implementers, operators, and reviewers who need the system shape before reading flows or operations.

One deployment is one support organization. There is no tenant switcher and no multi-organization routing in this checkout.

## System context

```mermaid
flowchart LR
  Customer[Customer browser]
  Agent[Staff browser]
  Visitor[Anonymous visitor]
  Host[Host page with rasa.js]
  Proxy[HTTPS reverse proxy]
  Web[Next.js web]
  API[NestJS API]
  DB[(PostgreSQL 17)]
  Mail[SMTP / Mailpit]
  Providers[Email, SMS, voice, IMAP, PBX, messenger]

  Customer --> Proxy
  Agent --> Proxy
  Visitor --> Proxy
  Host --> Web
  Proxy --> Web
  Web -->|same-origin /api| API
  API --> DB
  API --> Mail
  Providers --> API
  API --> Providers
```

Browsers talk to the Next.js origin. Next.js rewrites `/api/:path*` to the internal API (`INTERNAL_API`, default `http://127.0.0.1:4000`). Public help pages fetch `/help` on the API from the Next.js server. The chat widget on a host page posts to `/api/widget/:action` without cookies.

Local Compose publishes the web app on loopback port 3000 and Mailpit on 8025. Production Compose publishes only the web service on localhost port 3000; the API and database stay unpublished. HTTPS, `/api/live` buffering, and trusted proxy hops are operator concerns described in the repository deployment notes.

## Monorepo layout

The repository is an npm workspaces + Turborepo monorepo (`packageManager` npm 11). Workspaces are `apps/*` and `packages/*`.

| Path | Role |
| --- | --- |
| `apps/api` | NestJS API, Drizzle mappings, `schema.sql`, numbered migrations `002`–`016` |
| `apps/web` | Next.js 16 app, App Router under `apps/web/app` |
| `packages/contracts` | Shared TypeScript response types (`@desk/contracts`) |
| `compose.yaml` | Local stack: PostgreSQL, Mailpit, migrate, API, web |
| `compose.production.yaml` | Production stack without Mailpit; HTTPS origin required |
| `Dockerfile` | Multi-stage Node 24 image with `api` and `web` targets |
| `scripts/start.sh` | Creates a private `.env` when absent, then `docker compose up` |
| `e2e/` | Playwright browser suite |

Root scripts: `npm run build`, `npm run dev`, `npm test`, `npm run e2e`. The API package also has `npm run load -w api`.

### API modules

Nest runs as a single modular application. Feature code lives under `apps/api/src`.

| Module | Responsibility |
| --- | --- |
| accounts | Registration, session cookies, agent permissions, TOTP, password recovery, optional OIDC, directory sync, security policy, API keys, webhooks |
| tickets | Intake, assignment, attachments, internal notes, ratings, queue, live conversations, macros, views, watchers, activities, notices |
| workspace | Service catalog, simple SLA rules, knowledge base |
| automation | Simple flows, holidays, escalation worker, advanced engine rules, approvals |
| channels | Inbound hooks, IMAP poller, widget, PBX/messenger bridges, transactional outbox, delivery strategies |
| surveys | Survey design, validation, per-ticket answers |
| reports | Historical grouping by creation date, dashboard counts, CSV, boards |
| portal / organization / custom | Branding, contracts, announcements, files; companies, teams, shifts, tags, fields; menu, print, custom records, agenda |

`CoreModule` provides the database pool and `VisibilityRepository`. Feature repositories extend `AbstractRepository`. DDL, indexes, triggers, and database functions live in `apps/api/schema.sql` and `apps/api/migrations`. `apps/api/src/database/schema.ts` maps runtime tables.

### Web app

`apps/web/app/page.tsx` is the signed-in shell. It loads `me`, then renders one of the numbered sections. Public help lives at `/help` and `/help/[slug]`. The widget script is `apps/web/public/rasa.js`.

## Runtime containers

```mermaid
flowchart TB
  subgraph local [Local Compose]
    db[(db: postgres:17-alpine)]
    mail[mail: Mailpit]
    migrate[migrate: one-shot]
    api[api: NestJS]
    web[web: Next.js]
  end
  migrate --> db
  api --> db
  api --> mail
  web --> api
```

Compose waits for PostgreSQL over TCP before migration. The API starts after migration succeeds. The web service waits for API health (`/api/health`, which proxies to API `/health`). Node containers drop Linux capabilities, set `no-new-privileges`, and rotate logs.

The migration job connects as the bootstrap database user, applies schema and migrations under advisory lock `716812`, then creates or updates the `desk_runtime` role and grants. The API then connects as `desk_runtime`. Runtime can insert messages and survey answers and read them; it cannot edit or delete those records. See [Data and security](data-and-security.md).

Local Compose also:

- Publishes PostgreSQL on `127.0.0.1:${LOCAL_DB_PORT:-5432}`
- Sets `OUTBOX_ENABLED=true`, `SMTP_URL=smtp://mail:1025`, `COOKIE_SECURE=false`, `PUBLIC_URL=http://127.0.0.1:3000`
- Optionally loads `.env.integrations` into the API

Production Compose omits Mailpit, requires `PUBLIC_URL` as an HTTPS origin with no trailing slash, sets `COOKIE_SECURE=true`, and defaults `OUTBOX_ENABLED` to false.

When Node runs on the host instead of in Compose, the API listens on loopback port 4000 and Next.js still proxies `/api`. If `MIGRATED_EXTERNALLY` is not `true`, the API process itself runs `Database.migrate()` at boot.

## Request path

```mermaid
sequenceDiagram
  participant B as Browser
  participant W as Next.js
  participant A as NestJS
  participant P as PostgreSQL

  B->>W: GET / or POST /api/login
  W->>A: rewrite /api/* to API
  A->>A: cookie parser, JSON 3 MB, security headers
  A->>A: ThrottlerGuard then SessionGuard
  A->>P: session lookup by SHA-256 of sid
  A->>P: feature query with visibility predicates
  A-->>W: JSON, file, or SSE
  W-->>B: same-origin response
```

Global API behavior from `apps/api/src/main.ts`:

- Trust proxy hops from `TRUST_PROXY_HOPS` when set
- `x-powered-by` disabled
- URL-encoded bodies limited to 100 KB; JSON bodies limited to 3 MB
- `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`

Guards and limits:

- Default throttle: 600 requests per minute per process
- Login, register, MFA, forgot, reset, and SSO start: 12 per minute
- Read API `GET /v1/:resource`: 100 per minute per IP
- Mutating requests require header `x-desk: 1` (the web client always sends it)
- Session cookie `sid` is HttpOnly, SameSite=Strict, 12-hour max age; Secure unless `COOKIE_SECURE=false`

Unauthenticated routes include health, login, register, forgot, reset, branding, public help, provider hooks, the widget, and OpenAPI. Provider-marked routes skip the session cookie and use their own authentication.

The Next.js app sets frame, content-type, referrer, permissions, and a content-security policy that includes `frame-ancestors 'none'`.

## Data stores

PostgreSQL is the system of record for accounts, sessions, tickets, messages, attachments, knowledge, surveys, outbox jobs, audit events, and configuration. Attachments and article images are stored as `bytea` in the database. There is no Redis in this checkout; the repository performance notes say Redis was deferred because inbox cost was dominated by returning unnecessary rows.

A dedicated `pg` client in `LiveService` listens on `desk_change` and `desk_presence`. The main pool defaults to 12 connections (`DB_POOL_SIZE`, allowed 2–100) plus that listener. Transactions set a five-second lock timeout. The pool has a five-second admission timeout.

On schema change, operators add a migration, update the version range in `Database.migrate()`, update table mappings, and review runtime grants in `apps/api/src/migrate.ts`. Current migrate range is `schema.sql` plus `002` through `016`.

## Workers in the API process

The API process hosts background work. There is no separate worker container.

| Worker | When it runs | Cadence | Work |
| --- | --- | --- | --- |
| SLA / maintenance | Always, on API bootstrap | Every 60 seconds | Due activity reminders, automatic close, escalation in batches of 250, up to 20 escalation batches |
| Outbox delivery | `OUTBOX_ENABLED=true` | Every 1 second | Claim due jobs, deliver, retry; Kavenegar receipt poll about once a minute when that key is set |
| IMAP poller | `IMAP_ENABLED=true` | Every 60 seconds | Unread INBOX messages for configured aliases |

Delivery jobs are inserted in the same transaction as the reply or notice. Workers lease with `SKIP LOCKED`. Documented delivery is at least once: a crash after provider acceptance can duplicate a send. Success records provider acceptance, not handset or inbox delivery.

## Live updates

```mermaid
sequenceDiagram
  participant DB as PostgreSQL
  participant Live as LiveService
  participant UI as Inbox page
  participant API as Ticket API

  DB->>Live: NOTIFY desk_change {owner, ticket}
  Live->>UI: SSE /api/live data = ticket id
  UI->>API: refresh queue, count, notices
  UI->>API: refresh current thread if that ticket changed
  DB->>Live: NOTIFY desk_presence ticket id
  Live->>UI: SSE data = view:ticket
```

Ticket insert or update fires `pg_notify('desk_change', ...)`. The SSE endpoint is `GET /live` (browser: `/api/live`). Customers receive events for their own tickets. Staff with `tickets` receive events they can view. Agents also receive `view:` presence events. The stream sends `ping` every 20 seconds and ends after 300 seconds; the client reconnects by opening a new `EventSource` while the inbox page is open.

The inbox also refreshes on a 60-second interval. Clients fetch messages through the normal access checks. Presence uses a private SSE event and a 45-second expiry recorded in coverage notes. The web chat widget polls every six seconds; coverage notes there is no typing indicator.

If the LISTEN connection drops, `LiveService` retries after three seconds.

## Related documents

- [How it works](how-it-works.md) for the flows that travel this path
- [Data and security](data-and-security.md) for grants, sessions, and visibility
- [Operations](operations.md) for Compose, migrations, and verification
- Repository [performance notes](../performance.md) for paging and concurrency
