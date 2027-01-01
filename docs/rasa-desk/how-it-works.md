# How it works

**Purpose:** Walk through the main end-to-end flows as the current checkout implements them.

**Audience:** Operators, support leads, and implementers who need the sequence of a real request, not only a feature list.

Cross-links: [Architecture](architecture.md), [Features](features.md), [Data and security](data-and-security.md).

## Sign-in and session

```mermaid
flowchart TD
  Start[Open the desk] --> Me{GET /api/me}
  Me -->|session ok| Desk[Role-specific shell]
  Me -->|no session| Login[Login form]
  Login --> Password[Email and password]
  Password --> MFA{TOTP enabled?}
  MFA -->|yes| Code[Six-digit code]
  MFA -->|no| Cookie[Set sid cookie]
  Code --> Cookie
  Cookie --> Desk
  Login --> Register[Create customer account]
  Login --> Forgot[Password recovery]
  Login --> SSO[Optional organizational sign-in]
```

1. The browser loads branding from public `GET /branding`. The default greeting is «ورود به میز پشتیبانی».
2. `GET /me` succeeds only with a live `sid` cookie for an active user.
3. Local sign-in posts email and password, plus an optional TOTP code. Directory users authenticate against LDAP when directory login is enabled. Inactive accounts, current lockouts, staff IP allowlists, and expired local passwords fail closed.
4. On success the API stores a SHA-256 digest of a random session token and sets cookie `sid` for 12 hours.
5. Customers can register from the same form («ساخت حساب مشتری»). Registration creates a `customer`. Only an administrator can create an agent via `POST /agents`.
6. Password recovery posts to `/forgot`, always returns accepted, and emails a 15-minute link of the form `/#reset=…`. Using the link sets a new password, clears lockout, and revokes sessions. Directory accounts are excluded from this local recovery path. TOTP stays enabled after a reset.
7. Optional OIDC appears as «ورود سازمانی» when issuer, client, secret, and HTTPS `PUBLIC_URL` are set. Only linked **agent** accounts without local TOTP can finish SSO. Customers and administrators stay on local sign-in. The provider handles MFA.

Confirming an MFA change deletes that user’s sessions. The next login needs a fresh 30-second code. Details: [Data and security](data-and-security.md).

After sign-in, customers land on **خانه پشتیبانی**. Staff with `tickets` land on **صندوق تیکت‌ها**. Staff without `tickets` land on **دانشنامه**.

## Intake

```mermaid
flowchart TD
  Who{Who opens the ticket?}
  Who -->|Customer| Form[Portal form]
  Who -->|Staff| Behalf[Open on behalf of a customer]
  Who -->|Provider| Hook[Inbound channel]
  Form --> Checks[Form access, service, contract, fields]
  Behalf --> Checks
  Hook --> Dedup[Deduplicate channel + external id]
  Dedup --> ProviderUser[Provider identity as customer]
  Checks --> Insert[Insert ticket and first public message]
  ProviderUser --> Insert
  Insert --> Route[Simple flow, then advanced rules]
  Route --> Notify[Notices and live refresh]
```

A customer must exist before staff can open a ticket on their behalf. Customers may create with channel `portal` or `chat`. Staff may also mark `phone` or `email`. Provider intake can set `sms`, `whatsapp`, or `messenger`.

Portal and staff intake then:

1. Checks `form_allowed` for the author, owner, and service. Customization can restrict a form by role and company.
2. Loads the service and the owner, who must be a customer. A company service list, when set, is enforced by a database trigger.
3. If contract enforcement is on, consumes one quota unit from an in-date company contract that covers the service. Failure returns «قرارداد فعال یا سهمیه برای این خدمت ندارید». Complaint and purchase shortcuts must match portal settings.
4. Saves permitted custom answers. Staff-only fields are omitted from customer intake. Inbound providers do not fill portal-specific custom fields.
5. Inserts the ticket. Without a service rule, first-response hours default by priority: urgent 1, high 4, normal 24, low 48. Follow-up defaults to 8 hours and resolution to 72 hours when the service has no rule.
6. Applies the newest matching simple flow (service, optional priority, optional channel): optional assignee, approval flag, escalation supervisor.
7. If the service or its team has a shift, recalculates deadlines with that shift. Otherwise a service rule may use the default Tehran business calendar: Saturday–Wednesday, 09:00–17:00, skipping listed holidays. Thursday and Friday are the default weekend (`dow` 4 and 5).
8. Appends the first public message, then runs advanced rules for `created` (and `chat` when the channel is chat). Provider and widget intake skip the portal form path and custom-field save inside `Tickets.insert`. After that insert, the channel or widget repository still runs `created` rules. Later customer or provider replies run `reply` rules.

The intake form can request up to five ranked knowledge suggestions. Customers can mark a suggestion as solving the issue without opening a ticket; reports count those events.

Keyboard: Alt+N opens intake when the user can read tickets.

## Inbox

The inbox calls `GET /tickets/queue` with search, status, priority, view, take (1–100, default 50), and an opaque cursor. Staff views are همه / من / بدون مسئول / معوق. Customer views are همه / فعال / پایان‌یافته. Search accepts text and an exact ticket number with a leading `#`.

Staff with `tickets` can open **فیلترها** then **نمای پیشرفته** for date, organization, deadline, attachment, and custom-answer filters. A named view saves search, filters, order, and columns. It can stay private or be shared with a team the owner belongs to. A pinned view appears above the queue.

The queue is not a snapshot. After paging, return to the first page to see tickets that moved ahead of the cursor. `GET /tickets` still returns the complete list for older clients.

Selecting a row loads `GET /tickets/:id`. The web client requests `take=50` and can page older messages with `before`. Customers never receive internal notes. Staff see tags; customers do not.

Live updates refresh the bounded list, the active count, notices, and the open thread. See [Architecture](architecture.md).

Keyboard: Alt+S focuses inbox search, Alt+J advances the selection, Alt+R focuses the reply box.

## Replies, notes, and collaboration

A reply posts to `POST /tickets/:id/messages`. Body length is 1–12000 characters. An optional file is checked against the security policy and a 2 MiB cap.

- Customers always post public messages.
- Staff may post an internal note. Customers cannot.
- Staff may @mention up to 25 people. Mentions add watchers.
- A public staff reply is blocked while approval is `pending` or `rejected`.
- A customer reply sets status to `open` and can start a follow-up deadline after the first staff answer.
- A public staff reply sets status to `waiting`, records the first answer time if needed, and enqueues channel delivery when the ticket has an external destination (`email`, `sms`, `whatsapp`, `messenger`).
- Attachments stay in the desk. Coverage notes that public text replies go out on the delivery queue; files are not sent as provider attachments.

Staff with `assign` can change the assignee. Any staff member with ticket access can change status, priority, category, and tags. The UI sends the ticket `version`; a mismatch returns a conflict and the UI asks to refresh. Older clients may omit version and keep last-writer behavior.

The collaboration control beside status manages watchers and activities (`task`, `call`, `meeting`). The bell opens the latest notices, outstanding activities, and delivery preferences: in-app (default on), mail (default off), SMS (opt-in, requires a registered number).

**پاسخ‌های آماده** stores macros. The composer can insert a rendered macro or knowledge text. Macro tokens include customer name, ticket number, agent name, and subject.

Print view omits internal notes and staff-only fields.

## Assignment, SLA, approval, and escalation

```mermaid
flowchart TD
  New[New ticket] --> Simple[Newest matching simple flow]
  Simple --> Engine[Ordered advanced rules for the event]
  Engine --> Work[Agent works the ticket]
  Work --> Due{Deadline missed and supervisor set?}
  Due -->|yes| Esc[Assign supervisor, priority urgent]
  Work --> Approve{Approval pending?}
  Approve -->|yes| Decide[Eligible approver decides one step]
  Decide -->|reject| Stop[Approval rejected]
  Decide -->|all approved| Continue[Public staff replies allowed]
```

Simple flows are configured under **گردش کار**. They run at insert. The newest matching enabled flow wins.

Advanced rules also live under **گردش کار**, with **مهارت‌های کارشناسان** and **قوانین پیشرفته**. Conditions combine with AND. Lower position numbers run first, then older ids. A matching rule can stop later rules for the same event. Events include created, chat, reply, updated, assigned, and status. A rule write does not recursively dispatch the same event.

Assignment strategies: fixed assignee, round robin, least open, or skill (service skill or tag skill). Eligible staff must be active, able to see the customer’s company, marked available when an availability row exists, and either admin or an agent with `tickets`. If a team has no eligible member, deployment notes say the system falls back to an administrator.

A rule can also set priority, status, tags, field values, watchers, notices, a task, an initial reply, a webhook, escalation supervisor, or approval steps. Approvers can be a staff member, a team, or a base role. Sequential steps wait for the current stage. Parallel steps can be decided in any order. Rejection ends the process. Comments are stored as private timeline messages. Optional approval pause excludes the ticket from escalation and, on completion, shifts deadlines by elapsed approval time.

Staff availability (**وضعیت ارجاع**) affects engine routing. Viewing a ticket does not mark someone available.

The minute worker escalates open tickets that have a supervisor, are not paused, and whose earliest relevant deadline has passed: first response if unanswered, otherwise follow-up or resolution. Escalation assigns the supervisor, sets priority to urgent, and records `escalated`.

Automatic close is off until an administrator sets resolved and/or waiting timeouts in hours under **بستن خودکار**. The worker closes matching `resolved` or `waiting` tickets whose last update is older than the timeout, skips pending approvals, and writes an internal timeline entry «تیکت به‌صورت خودکار بسته شد».

Default business time without a custom shift is Saturday through Wednesday, 09:00–17:00 Asia/Tehran. Shift changes affect newly calculated deadlines, including future follow-ups. Previously recorded deadlines stay unchanged.

## Customer portal

Customers start on **خانه پشتیبانی**: knowledge search, recent tickets, announcements, downloads, and links to finished tickets for feedback. Home sections are knowledge, tickets, announcements, and surveys. An administrator can hide sections; coverage notes that a home toggle changes presentation, not record authorization.

Administrators use **مدیریت پرتال** for branding, home sections, date-limited announcements, a file library, an optional complaint tag, an optional purchase service, and support contracts. Contract enforcement starts off. Dates use Tehran calendar days. Overlapping plans are checked by expiry. Quota is not refunded on close. Existing conversations stay readable when a new ticket is refused.

Customers rate a resolved or closed ticket they own with a score from 1 to 5. A later reply clears the score.

## Channels

**گفتگو و تماس** lists chats and calls and, for administrators, connection settings.

| Path | What happens |
| --- | --- |
| Authenticated portal chat | Customer creates a ticket with channel `chat` |
| Web widget | Host page loads `/rasa.js`. Exact origins must be configured. Requests omit cookies. A visitor token lasts 30 days in `sessionStorage` and grants only that conversation. Visitor details are self-reported. |
| Inbound email relay | `POST /hooks/email` with bearer `INBOUND_EMAIL_TOKEN`. Subject `[#123]` continues that sender’s matching ticket. |
| IMAP | Optional TLS poller, no POP. Up to 25 unread messages per alias per minute. |
| Twilio SMS / WhatsApp | Signed form POST to `/hooks/messages`. Continues the latest active thread for that sender. |
| Twilio voice | Incoming call creates a ticket and returns TwiML to connect `DESK_PHONE`. Staff can request a callback. |
| PBX bridge | Signed `POST /hooks/bridge/pbx`. Repeat the same id to finish a call. |
| Messenger bridge | Signed `POST /hooks/bridge/messenger`. |

Each provider event is unique by channel and external id. Provider contacts are separate identities (`provider:channel:address`) from portal users. Conversations are tickets from the first message, even when nobody is online. Staff reply from the ticket thread. The chat console lists up to 200 recent chats or calls. Visitor history shows the latest 100 public messages.

**صف ارسال** shows the latest 100 outgoing jobs. Only administrators can list or retry failed customer deliveries. Local Compose enables the worker and sends mail to Mailpit. Production leaves the worker off until operators enable it.

Documented limits: local tests did not send paid messages, place calls, connect a real mailbox, or certify live vendors. Direct SIP provisioning, recording storage policy, and WhatsApp template management are outside this build. See repository [deployment notes](../deployment.md) and [coverage](../coverage.md).

## Knowledge

**دانشنامه** is the Markdown editor, search, audience, and publication review. Article states: draft, review, published, archived. Visibility: public, customers, staff, company, team.

Authors with `kb_edit` submit drafts. Publishers (`publish` or `kb_publish`) and administrators decide review. Administrators manage portals, nested sections, and collections.

Public, published articles on portals with no company restriction appear at `/help`. A collection is shared as `/help?collection=ID`. Publication to a company-restricted portal never makes an article anonymously readable. Public Markdown rendering disables raw HTML.

Customers see published public or customers articles, plus company-visible articles for their company, when the portal is unrestricted or matches their company. Staff see published articles allowed by company and team visibility. Editors can also see their own drafts.

The reply picker uses the customer’s article access for public messages and the agent’s access for internal notes. Article images have separate public and authenticated checks. One PNG, JPEG, or WebP up to 2 MiB is allowed per article, plus an HTTPS video URL.

## Surveys and reports

**نظرسنجی‌ها** supports rating, NPS, single choice, multiple choice, yes/no, and text. Customers submit each active survey once per resolved or closed ticket. Staff with both `surveys` and `tickets` can record a phone answer on a finished ticket. A phone response and a portal response compete for the same unique slot.

**گزارش‌ها** requires `reports`. Summaries group tickets **created** in the selected date range, using Tehran day bounds. Groups: day, agent, category, channel, priority, status, tag. Metrics use current status, response and resolution times, missed deadlines, and satisfaction. Tickets with multiple tags contribute once to each matching group. CSV uses the same filters.

The dashboard counts tickets by status and assignee in PostgreSQL; counts do not depend on the inbox page. Staff with `reports` can build boards, share a configuration, and open a wallboard. Escape leaves wallboard mode. Sharing a board does not grant resource permissions. Drill-down opens up to 200 recent matches.

Documented limits: no historical event warehouse and no scheduled report email. Date buckets use Tehran time. Same-name agents can group together. Line charts are designed for nonnegative measures. Knowledge reports include suggestion counts, self-reported resolutions, and article votes. The suggestion counter counts each returned article once per form session, not unique visitors.

## Related documents

- [Features](features.md) for the catalog by audience
- [Data and security](data-and-security.md) for who can see each record
- [Operations](operations.md) for running and verifying the stack
