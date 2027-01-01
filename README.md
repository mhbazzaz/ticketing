# رسا | Rasa Desk

A Persian, right-to-left support desk built with NestJS, Drizzle ORM, PostgreSQL and Next.js in an npm / Turborepo monorepo. One deployment serves one support organization. The interface uses Vazirmatn and Lucide.

![Agent inbox](docs/desktop.png)

[Mobile ticket](docs/mobile.png) · [Reference and feature coverage](docs/coverage.md) · [Documentation](docs/rasa-desk/README.md)

## Start the complete local stack

From the repository root with Docker Compose 2.24+ and OpenSSL installed, run

```sh
sh scripts/start.sh
```

Open [Rasa Desk](http://127.0.0.1:3000) using ADMIN_EMAIL and ADMIN_PASSWORD in the generated private .env file. The default email is admin@desk.test. Register a customer to start a conversation. [Mailpit](http://127.0.0.1:8025) catches outgoing mail on this computer. The local worker has no live SMS or phone credentials.

The script creates credentials only when .env is absent, then runs `docker compose up -d --build --wait`. If you already have an installation, preserve POSTGRES_PASSWORD and your admin credentials and add APP_DB_PASSWORD using a fresh `openssl rand -hex 24` value. Keep the database volume and .env together. Use `docker compose ps -a` to inspect status. The one-shot migrate container should exit successfully. Stop with `docker compose down` to retain PostgreSQL data.

The API runs the delivery and SLA workers in the same NestJS process. Next.js proxies /api to the internal API. PostgreSQL is published only on loopback for local development. Change LOCAL_DB_PORT if 5432 is occupied. Use [production configuration](docs/deployment.md) for a separate HTTPS deployment.

## Run without containerizing Node

Use Node.js 24, npm 11 and Docker Compose. Run these commands from the repository root in the same Bash session. Save the printed local passwords for the session. The database volume keeps the initial passwords across restarts.

```bash
npm ci
export POSTGRES_PASSWORD=$(openssl rand -hex 20)
export APP_DB_PASSWORD=$(openssl rand -hex 24)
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
npm run load -w api
npx playwright install chromium
npm run e2e
```

Set CHROMIUM_PATH to use an existing Chromium executable. The API suite exercises sessions, authorization, assignment, deadlines, attachment visibility, replies, satisfaction and publishing. Browser tests use synthetic accounts and capture screenshots under test-results.

## Architecture

Nest runs as a single modular application. The API uses Drizzle ORM with the node-postgres driver. [Database](apps/api/src/database/database.ts) owns the pool and provides transactions with a five-second lock timeout. A dedicated PostgreSQL client listens for live updates.

Feature repositories extend [AbstractRepository](apps/api/src/database/abstract.repository.ts). Use its typed query builder and `required()` for a single row that must exist. Keep access predicates in the feature query. When several repositories participate in one operation, pass the transaction connection through every step. PostgreSQL functions, reporting queries and worker claims use parameterized Drizzle SQL. Only compose query fragments from repository-defined expressions.

[The Drizzle schema](apps/api/src/database/schema.ts) maps the runtime tables. [schema.sql](apps/api/schema.sql) and [numbered migrations](apps/api/migrations) own DDL, indexes, triggers and database functions. On schema changes, add a migration, update the version range in `Database.migrate()`, update the table mappings and review the runtime grants in [migrate.ts](apps/api/src/migrate.ts). Run `node apps/api/test/upgrade.mjs` after building with `TEST_DATABASE_URL` pointing to an empty disposable database ending in `_test`. This checks concurrent upgrades, column mappings, lock timeout and rollback.

| Module | Responsibility |
| --- | --- |
| accounts | Registration, session cookies, scoped agent permissions, TOTP and password recovery |
| tickets | Intake, assignment, attachments, protected notes, ratings and live conversations |
| workspace | Service catalog, knowledge base and routing policies |
| automation | Conditional routing, approval, working days, holidays and escalation |
| channels | Inbound event deduplication, transactional outbox and delivery strategies |
| surveys | Survey design, validation and per-ticket answers |
| reports | Historical grouping by creation date, aggregated KPIs and CSV downloads |

The Next.js app under [apps/web](apps/web) uses the same origin for requests and server-sent events. A committed PostgreSQL change triggers an inbox refresh. Clients fetch messages through the normal access checks. The web app falls back to periodic refresh. Shared response types live under [packages/contracts](packages/contracts).

## Operating the desk

- **امنیت و دسترسی** handles authenticator setup and agent permissions. Confirming an MFA change signs out all sessions. Wait for the next 30-second code before logging in again.
- **ارجاع خودکار** sets first response, follow-up and resolution targets. **گردش کار** adds channel and priority conditions, approval requirements, escalation and holidays. The newest simple match runs before ordered advanced rules. A rule applies to new tickets. Default business time is Saturday through Wednesday, 09:00–17:00 in Tehran. The escalation worker checks every minute.
- **نظرسنجی‌ها** supports ratings, NPS, single and multiple choices, yes/no and text answers. Customers can submit each active survey once per resolved or closed ticket.
- **گزارش‌ها** groups tickets created in the selected date range. The results show current status, response and resolution times, missed deadlines and satisfaction. CSV uses the selected report filters.
- **صف ارسال** shows the latest 100 outgoing jobs and allows retry of failed customer deliveries. Local Compose enables the worker and routes mail to Mailpit.

See [deployment and provider setup](docs/deployment.md) and [tested scope and limits](docs/coverage.md).

## Organization and intake

Admins can open **ساختار و فرم‌ها** to define colored tags, service fields, customer companies, teams, shifts and service routing. Staff can add or remove a tag in a ticket, filter the queue by tag and group reports by tag. Tickets with multiple tags contribute once to each matching group.

Use **شیفت‌های کاری** for weekly local hours. Assign a shift to a team or service under **تیم و شیفت خدمات**. An explicit service shift takes precedence over a team shift. Unconfigured services retain the existing SLA policy. Saving an existing team or shift name replaces that configuration.

## Ticket operations

Use **پاسخ‌های آماده** to manage templates with the macros permission. The composer can insert templates and knowledge text separately. Select a staff member after typing @ to notify them without embedding staff details in the public text. Open the collaboration button beside the ticket status to manage watchers and activities. The bell opens reminders, notices and delivery preferences.

Choose **فیلترها** then **نمای پیشرفته** for date, organization, deadline, attachment and custom answer filters. A named view saves the current search, filters, order and displayed columns. Share it with a team you belong to or keep it private. A pinned view appears above the queue. An exact ticket number can be searched with a leading #.

## Knowledge publishing

Open **دانشنامه** for the Markdown editor, article search, audience selection and publication review. Existing publishers retain publishing access. Grant kb_edit to authors who submit drafts and kb_publish to reviewers. Administrators can create portals, nested sections and public collections. Public, published articles on unrestricted portals appear under /help. Share a collection using /help?collection=ID.

The intake form ranks up to five suggestions. The reply picker uses the customer's article access for public messages and the agent's access for internal notes. The reports page includes suggestion counts, self-reported resolutions without a ticket and article votes.

## Customer home

Customers start on **خانه پشتیبانی** with knowledge search, recent tickets, announcements, downloads and links to completed tickets for feedback. The inbox remains in navigation. Administrators can use **مدیریت پرتال** to select home sections, configure branding, publish date-limited announcements, share files, choose a complaint tag or purchase service, and register support contracts.

## Advanced rules

Under **گردش کار**, use **مهارت‌های کارشناسان** and **قوانین پیشرفته**. Service skills help prioritize qualified team members. Conditions combine with AND. Lower rule numbers run first, then older IDs. A matching rule can stop later rules for the same event. A fixed assignee, round robin, least open or skill-based assignment can be combined with priority, status, tags, field changes, notifications, watchers, a task, an initial reply, escalation or approval steps.

An approval selector can name a staff member, team or base role. A matching approver decides one step at a time. Parallel steps can be decided in any order. Rejection ends the process. Comments are stored as private timeline messages.

### Survey and report designer
Use نظرسنجی‌ها to preview and order optional or required questions, add numeric weights in option order, and filter or download responses. Staff with both survey and ticket permissions can record phone answers on finished tickets. In گزارش‌ها, add a preset or build a chart, save it privately or share its configuration, and open the wallboard. Escape leaves wallboard mode.

### Channels
گفتگو و تماس lists chats, calls, and administrator connection settings. Configure exact origins and copy the provided script tag into the host page. Conversations are tickets from the first message, even when nobody is online. Use the thread for macros, tags, assignment and replies. Admins maintain phone numbers from contacts. See deployment notes for mailbox credentials and signed bridge contracts.

### Organization and access
In امنیت و دسترسی, configure roles, organization units, agent company/team restrictions, assignment availability, security policy, service keys and webhook subscriptions. Customer access stays owner-only. Read the deployment guide before enabling an IP allowlist or directory login. The read API is described at /api/openapi.json. Operator keys are organization-wide within the selected resource scopes.

### Customization
ساختار و فرم‌ها supports conditions on previous fields, reuse across services and staff-only inputs. Use سفارشی‌سازی to restrict a form by company and role, configure the printed public conversation, rename or reorder menu items, and define lightweight records. تقویم تیم shows activities, shifts and upcoming deadlines. Alt+N opens intake, Alt+S focuses inbox search, Alt+J advances and Alt+R focuses reply.


### Release checks
Run the integration suite against a disposable database. See [migration verification](docs/deployment.md) for the populated upgrade fixture, provider environment variables and optional OIDC sign-in. See [measured limits](docs/performance.md) for query plans and [coverage](docs/coverage.md) for local results and remaining limitations.
