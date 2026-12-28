# Product comparison

The reference is the public [DanaDesk overview](https://danapardaz.com/danadesk/) and its ticket management feature descriptions. No access to an authenticated DanaDesk tenant was used. This is an independent implementation. Private workflows and exact parity have not been verified.

| Area | Working here | Remaining scope |
| --- | --- | --- |
| Ticketing | Customer and staff intake, filters, priorities, assignment, status, internal history, public replies and protected attachments up to 2 MiB per message | Bulk operations, advanced team permissions and escalations |
| Customer portal | Registration, login, service selection, service-specific required text field, article suggestions, follow-up, reopening and a 1–5 rating | Branded portals, account recovery and survey designer |
| Knowledge | Search, publish, replace by title, delete and insert as a prepared reply | Rich editing, article revisions and semantic recommendations |
| Workflow | Routing by service with initial, follow-up and resolution targets, overdue queue | Business calendars, general workflow designer and approvals |
| Channels | Web conversations refreshed by polling, manually recorded phone and email requests | External chat widget, inbound email processing, WhatsApp, SMS and VoIP connectors |
| Reporting | Current queue, status distribution, agent workload, SLA delays and satisfaction | Historical report builder, scheduled exports and custom dashboards |

## Interface decisions

Agents keep the current thread alongside the queue. Customers on small screens see a single task and an explicit return action. Internal notes use a lock, a separate composer mode and a different background. The API independently filters notes and their attachments. The visual review used the design direction from [taste-skill](https://github.com/Leonxlnx/taste-skill) and the spacing, typography and detail checks from [unslop](https://github.com/heydamir/unslop).

## Test record

Local production builds passed for both applications. Six API integration cases ran against a temporary PostgreSQL 19 instance. Four Playwright cases ran in Chromium across desktop, tablet and phone viewport sizes. The Compose example targets PostgreSQL 17 and was not run in Docker. No external channel, load, accessibility certification or production deployment test was performed.
