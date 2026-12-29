# Scope and verification

This project implements workflows described on the public [DanaDesk overview](https://danapardaz.com/danadesk/). No authenticated DanaDesk installation was available for a parity audit. The RTL interface is independently designed.

## Test record

Local builds passed for NestJS and Next.js. The suite ran on disposable PostgreSQL 17 databases, using Node.js 24 and headless Chromium. Final verification passed 40 API/integration cases and 16 browser cases. The upgrade fixture migrated a populated schema from 004 through 016 with two concurrent migration attempts. The browser tests used the restricted Compose database role.

- Account and access tests cover login, logout, session revocation, agent rights, single-use reset links and TOTP replay rejection.
- Ticket tests cover tenant-local ownership, private attachments, deadlines, approval gates, business hours, holidays, escalation, rating, survey validation and reopening.
- Channel tests use synthetic, signed webhook bodies and a local SMTP listener. They cover event deduplication, mail reply threading, note exclusion, callback queuing and a failed SMTP attempt followed by successful retry.
- Browser scenarios cover desktop assignment, mobile intake, live cross-account chat without manual refresh, tablet registration, survey creation, automation setup, delivery history and report download.

## Local load sample

Run npm run load -w api with TEST_DATABASE_URL pointing at a disposable database ending in _test. The script makes a new synthetic user, checks response integrity, and fails on request errors or a p95 above LOAD_P95_MS (default 3000). This PostgreSQL 17 run used a single local API process. Latencies in milliseconds include HTTP and JSON processing.

| Workload | Requests | Parallel | Requests/s | p50 | p95 | p99 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Create ticket | 120 | 12 | 300 | 31 | 98 | 105 |
| Read paged queue | 250 | 12 | 518 | 22 | 37 | 46 |
| Read full 120-ticket queue | 250 | 12 | 309 | 35 | 68 | 93 |
| Read thread | 400 | 20 | 1296 | 15 | 23 | 28 |
| Reply to a shared ticket | 100 | 10 | 222 | 37 | 111 | 135 |

All 1,120 measured requests succeeded and the shared thread retained all 100 replies. This sample excludes setup, authentication, and final verification. It does not establish production capacity. See [query plans and concurrency controls](performance.md) for the 50,000-row sample and operating limits. Before large-scale rollout, test longer sustained traffic, many simultaneous live clients, large attachments, slow providers and database failover with representative data.

## Boundaries

- Chat supports authenticated portal users and a separate origin-restricted web widget.
- Simple workflows precede ordered rules and multi-stage approvals. Services and teams can use custom shifts and holidays.
- Agent permissions apply within one organization. Companies are an optional staff access boundary. Teams are flat and units are hierarchical.
- Reports group tickets by creation date and current state. A historical event warehouse and scheduled report email are outside this version.
- Local tests did not send paid messages, place calls, connect a real mailbox or deploy to a server. See [provider setup](deployment.md) for the required relay, accounts and operating constraints.

## Organization foundations

Migration 005 adds customer company membership, team rosters and leads, weekly shifts, service routing, tags, and per-service text, textarea, numeric and single-select fields. Customer intake omits staff-only definitions and answers. The ticket API rejects field IDs outside the permitted service. Inbound providers do not fill portal-specific custom fields. Existing single-field answers remain in the original message and matching first-line values are also backfilled.

Ticket ownership remains the customer boundary. Migration 014 adds opt-in limits for agents. Staff are unrestricted within their module permissions until scoped. Administrators remain global.

## Ticket operations

The API suite covers macro rendering and permissions, watcher and mention checks, private views, email enqueueing, concurrent reminder processing and automatic closing. Chromium covers template insertion, mentions, custom fields, tags and pinning a view. Notification email tests inspect the queue. No live messaging provider was used. Staff presence uses a private SSE event and a 45-second expiry. Staff can invite multiple people to activities. SMS notifications require opt-in and a registered number.

## Knowledge

Public pages render Markdown with raw HTML disabled. Article images have separate public and authenticated access checks. The integration suite verifies submission, publication permissions, ratings, company visibility, public search and suggestion events. The browser suite opens a suggestion during intake and follows its anonymous permalink. The suggestion counter counts each returned article once per form session, not unique visitors.

## Portal checks

The API tests cover company-specific announcements and downloads, complaint tagging, service eligibility and two simultaneous requests for the last quota unit. Browser coverage includes the customer home on a phone viewport and the disabled intake action without coverage. A home section toggle changes presentation, not record authorization.

## Advanced rules

Integration cases verify round robin, least-open assignment, ordering, stop processing, approval ordering, comment privacy and staff rights. Existing basic flows remain the first stage. Migration 014 adds webhook actions, explicit staff availability and tag-specific skills. Viewer presence records the last ticket viewed and does not indicate availability for assignment.

### Survey and analytics update
Multi-select, yes/no and NPS join existing answer formats. Scored choice weights sum across all selected options. Ratings and NPS are independent of weighted totals. An unscored survey has no points average. A phone response and a portal response compete for the same unique slot. Dashboard widgets group one or two dimensions by dataset, support date/service filters and CSV, and open up to 200 recent matches. Share a report as a single-widget board. Sharing does not grant resource permissions. Date buckets use Tehran time. Calls require call ingestion. Current limitations include grouping same-name agents together and line charts designed for nonnegative measures.

### Channels update
IMAP over TLS (no POP), signed messenger/PBX gateways, SMS provider choice and web chat are implemented. The browser console lists up to 200 recent chats/calls. Visitor history shows the latest 100 public messages. Visitor uploads and downloads require the matching conversation token after intake. Internal files are excluded. No typing indicator. Teams use existing service and chat rules. Call duration and recording updates require bridge events. No live vendor certification or delivery testing. The included fakes exercise protocol parsing and signatures.

### Identity, access and integrations
Local password controls, session caps, per-account lockouts, event history, company/team scopes, directory sync, REST reads, signed outbox subscriptions and work item links are implemented. The API is read-only. LDAP requires LDAPS and a manual sync. Optional OIDC uses an explicit issuer and agent mapping. No live Entra tenant was used. No claim of AFTA certification. External delivery tests use local fakes.

### Customization update
Shared fields, conditional intake, role restrictions, file authorization, custom records, menu settings, keyboard shortcuts, print preview and a team agenda are available. Activity invitations create an activity and reminder for each invited staff member. Agenda and custom record lists currently show up to 500 rows. Fields are reusable across services without conditions. The form editor creates new fields. Existing field definitions cannot be edited in place. File values use a dedicated download route.

## Release review

The GitHub baseline was f0693f082a40a68f9e4464a60a144ca4d35c42b4. The service rename operation previously changed dependent workflow rows before their parent, which could violate the foreign key. Migration 005 and the service repository now use a cascading update. The tests cover this case and simultaneous service creation. The existing RTL theme and Jalali components remain in place.

Before production, stage the upgrade on a backup, test the actual provider accounts and review staff scopes. This suite is a regression sample, not proof of complete feature parity or certification. The public API supports reads, dashboard drill-downs are bounded, the chat console opens the ticket composer for replies, availability is explicit and the original workflow stage remains in place. Custom records use text fields. Branding and home-section selection apply across the installation, with portal-specific knowledge categories and colors.
