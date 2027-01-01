# Features

**Purpose:** Catalog implemented features by audience and by module, using the Persian UI names from this checkout.

**Audience:** Product readers, trainers, and implementers mapping screens to capabilities.

Menu labels can be renamed or hidden per role under **سفارشی‌سازی**. The names below are the built-in defaults from `apps/web/app/page.tsx`. Administrators can also hide a section; this catalog describes the default product, not a customized menu.

Navigation groups: **کار روزانه**, **عملیات**, **مدیریت**.

## By audience

### Customer (مشتری)

| Area | What the customer can do |
| --- | --- |
| Sign-in | Register, sign in, recover a local password, optional TOTP |
| خانه پشتیبانی | Search knowledge, see recent tickets, announcements, downloads, and finished tickets waiting for feedback |
| صندوق تیکت‌ها | List own tickets with views همه / فعال / پایان‌یافته, search, open a thread, reply, attach a file |
| Intake | Open a ticket, optionally as complaint or purchase when those portal shortcuts are configured; see up to five knowledge suggestions |
| دانشنامه | Read published articles allowed for customers; vote and mark solved |
| نظرسنجی‌ها | Submit each active survey once on a resolved or closed ticket they own |
| امنیت و دسترسی | Set up or disable their own TOTP |
| Public help | Anyone can read `/help` for public articles on unrestricted portals |

Customers do not see internal notes, staff-only fields, tags, assignment controls, or other customers’ tickets.

### Agent (کارشناس)

Agents see only the sections their permissions allow. Default agent permissions on new accounts are `tickets`, `assign`, `publish`, and `reports`.

| Permission (Persian UI) | Default screens and actions |
| --- | --- |
| رسیدگی به تیکت‌ها (`tickets`) | Inbox, ticket updates, public replies, internal notes, tags, views, calendar, notices |
| ارجاع (`assign`) | Change the assignee |
| گزارش‌ها (`reports`) | Reports, CSV, boards, knowledge metrics |
| انتشار مقاله (`publish`) | Publish knowledge (legacy flag; `kb_publish` is the review flag) |
| تأیید درخواست (`approve`) | Decide approval steps |
| مدیریت نظرسنجی (`surveys`) | Design surveys; phone answers also need `tickets` |
| مدیریت پاسخ‌های آماده (`macros`) | Create and edit macros |
| نگارش دانشنامه (`kb_edit`) | Draft and submit articles |
| تأیید انتشار دانشنامه (`kb_publish`) | Review publication |
| نظارت گفتگو (`chat`) | **گفتگو و تماس** console (also needs `tickets`) |
| گزارش امنیتی (`audit`) | Security event list |
| ماژول‌ها (`modules`) | Read and write custom module records they are allowed to use |

Agents also get **مخاطبان**, **امنیت و دسترسی** (own MFA, login history, availability), and knowledge reading. Company and team scopes can hide tickets even when the module permission is present. See [Data and security](data-and-security.md).

### Administrator (مدیر سیستم)

Administrators bypass agent permission checks and company scopes. Extra default screens:

| Screen | Purpose |
| --- | --- |
| ارجاع خودکار | Per-service assignee and first-response, follow-up, and resolution targets |
| خدمات | Service catalog and descriptions |
| گردش کار | Simple flows, holidays, advanced rules, skills |
| صف ارسال | Latest 100 delivery jobs and retry |
| ساختار و فرم‌ها | Tags, fields, companies, teams, shifts, service routing |
| مدیریت پرتال | Branding, home sections, contracts, announcements, file library |
| سفارشی‌سازی | Form access, print, menu labels, custom modules |
| امنیت و دسترسی | Policy, org chart, roles, scopes, API keys, webhooks, directory sync, SSO links |

## By module

### Accounts and security — امنیت و دسترسی

- Local registration and login, session cookie, logout
- TOTP enroll and confirm; confirming signs out all sessions
- Password policy: minimum length (default 10), optional complexity, optional expiry
- Lockout after repeated failures (default 8 failures, 15 minutes)
- Optional concurrent session cap
- Optional staff IP allowlist
- Login history for staff; security events for administrators or agents with `audit`
- Custom roles copied onto members when saved; a manual permission change detaches the role
- Organization units (hierarchical) and managers
- Agent scopes: companies, teams, personal assignment, managed units
- Explicit assignment availability
- LDAP/AD sync over LDAPS, started manually from security settings
- Optional OIDC for linked agents
- Read-only API keys and signed webhook subscriptions
- Attachment extension and MIME allowlists

The access DTO also accepts `automation`, `settings`, `api_keys`, `companies`, and `contracts`. The security screen’s permission checklist does not list those five names, and this checkout’s service methods do not call `permit()` with them. Treat them as stored flags without a documented runtime effect unless a later change adds checks.

### Tickets — صندوق تیکت‌ها

Statuses: باز (`open`), در حال بررسی (`working`), منتظر مشتری (`waiting`), حل‌شده (`resolved`), بسته (`closed`).

Priorities: کم, عادی, زیاد, فوری.

Channels shown in the inbox map: پرتال, گفتگو, تلفن, ایمیل. Provider tickets can also be SMS, WhatsApp, or messenger.

Features: paged queue, advanced filters, saved views, tags, custom fields, attachments, internal notes, mentions, watchers, activities, macros, knowledge insert, print, versioned updates, 1–5 rating, live refresh.

### Organization — ساختار و فرم‌ها

- Colored tags; staff can add or remove a tag on a ticket and filter by tag
- Customer companies with optional domains (metadata only; domains do not enroll users) and optional service lists
- Flat teams with members, optional lead, optional shift
- Weekly shifts with a time zone (default Asia/Tehran)
- Service routing: team and shift; an explicit service shift wins over the team shift
- Intake fields: text, textarea, number, select, multi, checkbox, date, file
- Field conditions on previous answers; staff-only fields; reuse across services
- Existing field definitions cannot be edited in place; the editor creates new fields

Seeded services: مالی, فنی, حساب کاربری, سفارش, سایر.

### Workspace SLA — ارجاع خودکار and خدمات

Administrators define services and per-service rules: default agent, first-response hours, follow-up hours, resolution hours, and whether to use the business calendar.

### Automation — گردش کار

- Simple flows: service plus optional channel and priority, assignee, approval, escalation supervisor
- Holidays
- Advanced rules and skills
- Manual automation check (administrators)
- Automatic close policy on the macros screen (**بستن خودکار**)

### Knowledge — دانشنامه

Editor, search, audience, review, portals, sections, collections, public help, intake suggestions, reply picker, article image, HTTPS video URL, votes, suggestion and deflection metrics.

### Portal — خانه پشتیبانی and مدیریت پرتال

Customer home, branding (name, greeting, color, logo, icon), home section selection, announcements with start and end dates, company-scoped downloads capped at 2 MiB, contracts and quotas, complaint tag, purchase service.

### Channels — گفتگو و تماس and صف ارسال

Authenticated chat, origin-restricted widget, IMAP, inbound email relay, Twilio SMS/WhatsApp/voice, Kavenegar SMS option, PBX and messenger bridges, phone book, call log, delivery queue.

### Surveys — نظرسنجی‌ها

Question types: rating, choice, multi, yes/no, NPS, text. Optional numeric weights on choice options. Preview, order, required flags, result filters, CSV. Unscored surveys have no points average. Ratings and NPS stay independent of weighted totals.

### Reports — گزارش‌ها

Creation-date grouping, current-state metrics, CSV, dashboard counts, custom boards, wallboard, knowledge metrics, custom-field answer counts.

### Ticket operations — پاسخ‌های آماده, تقویم تیم, notices

Macros, saved views, watchers, activities, reminders, notification preferences, team calendar of activities, shifts, and upcoming deadlines. Agenda lists show up to 500 rows.

### Customization — سفارشی‌سازی

Form restrictions by company and role, printed public conversation, menu rename/reorder/hide, lightweight custom records with text fields, optional ticket or company reference. Custom record lists show up to 500 rows.

### Read API

`GET /api/openapi.json` describes `GET /api/v1/{tickets,messages,customers,companies,articles,reports}`. Pagination uses `after`, at most 100 records. Keys are shown once and stored as SHA-256 digests. Scopes are organization-wide. Limit 100 requests per minute per IP.

## Documented limits (from coverage)

These are recorded in [docs/coverage.md](../coverage.md), not inferred:

- Chat supports authenticated portal users and a separate origin-restricted widget
- Reports group by creation date and current state; no event warehouse or scheduled report email
- Local tests did not send paid messages, place calls, connect a real mailbox, or deploy to a server
- No live vendor certification; included fakes exercise protocol parsing and signatures
- No typing indicator in chat
- Public API is read-only
- Custom records use text fields
- Branding and home-section selection apply across the installation; knowledge categories and colors can be portal-specific
- No claim of AFTA certification
- LDAP sync does not deactivate absent accounts
- Directory login requires a prior manual sync and granted roles

## Related documents

- [How it works](how-it-works.md) for sequences
- [Data and security](data-and-security.md) for access rules behind these screens
- [Architecture](architecture.md) for modules and runtime
