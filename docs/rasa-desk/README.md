# Rasa Desk documentation

**Purpose:** Orient readers to Rasa Desk (رسا | میز پشتیبانی) and point them at the rest of this set.

**Audience:** Product owners, operators, implementers, and anyone who needs a current picture of the app without reading the source first.

Rasa Desk is a Persian, right-to-left support desk. One deployment serves one support organization. Customers open and follow tickets. Staff work a shared inbox. Administrators configure services, routing, security, channels, and the customer portal.

The interface uses Vazirmatn (and Estedad in the root layout), Lucide icons, Jalali dates, and Persian labels. The product name in the UI is **رسا**.

This documentation describes the local checkout of the NestJS + Drizzle + PostgreSQL API and the Next.js web app. It records implemented behavior from that code. Limits that the project itself records live in the repository coverage notes and are called out where they matter.

## How to read this set

| Document | Read it when you need |
| --- | --- |
| [Architecture](architecture.md) | System context, monorepo layout, containers, request path, data stores, workers, live updates |
| [How it works](how-it-works.md) | End-to-end flows: sign-in, intake, inbox, replies, assignment and SLA, portal, channels, knowledge, reports |
| [Features](features.md) | Catalog by audience and module, using the Persian UI names |
| [Data and security](data-and-security.md) | Records, access model, sessions, roles, audit, file visibility |
| [Operations](operations.md) | Local run, Compose, migrations, verification, and pointers to the repository runbooks |

Start with this page, then architecture, then the flow you care about. Use the feature catalog as a map. Use data and security before changing access or files. Use operations to run or verify an installation.

## Who the app is for

| Audience | Persian role | What they do |
| --- | --- | --- |
| Customer | مشتری | Register, open tickets, reply, search knowledge, use the customer home, rate finished tickets, submit surveys |
| Agent | کارشناس | Work the inbox within granted permissions and optional company/team scopes |
| Administrator | مدیر سیستم | Global access to configuration, deliveries, organization, portal, and security |
| Anonymous visitor | — | Public help at `/help`; optional origin-restricted web chat widget |
| Channel sender | — | Email, SMS, WhatsApp, messenger, or phone contacts that become provider identities |

Staff permissions apply inside one organization. Companies are an optional staff access boundary. Customer access stays owner-only: a customer sees their own tickets.

## What this set does not replace

The repository already holds operator runbooks. This set summarizes them and links them. It does not copy them wholesale.

| Repository file | Contents |
| --- | --- |
| [README.md](../../README.md) | Product overview, local start, architecture notes, operating hints |
| [docs/coverage.md](../coverage.md) | Tested scope, local results, remaining limitations |
| [docs/deployment.md](../deployment.md) | Production Compose, providers, migration notes |
| [docs/performance.md](../performance.md) | Queue paging, query plans, concurrency, operational limits |

Do not treat this documentation as a DanaDesk parity claim. The repository coverage notes state that no authenticated DanaDesk installation was available for a parity audit, and that the RTL interface is independently designed.

## Conventions used here

- Persian UI names appear where the product uses them.
- English identifiers appear for code, routes, roles, and statuses.
- “Implemented” means the current checkout contains the behavior.
- “Documented limit” means the repository coverage or performance notes record a bound, an untested path, or an out-of-scope item.
- Secrets and environment values are omitted. Local start instructions tell operators where credentials are generated, without repeating them.
