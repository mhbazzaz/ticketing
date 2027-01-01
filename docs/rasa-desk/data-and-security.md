# Data and security

**Purpose:** Describe the main records, who can see them, how sessions and roles work, what is audited, and how files are authorized.

**Audience:** Administrators, security reviewers, and implementers changing access or storage.

One deployment holds one support organization. Isolation is by role, ticket ownership, and optional staff scopes, not by tenant id.

## Main records

| Record | What it holds |
| --- | --- |
| `users` | Name, email, password hash, role, permissions, MFA secret, company, unit, custom role, directory DN, active flag, lockout |
| `sessions` | SHA-256 of the session token, user id, expiry (default 12 hours) |
| `tickets` | Subject, owner, assignee, service, priority, status, channel, SLA timestamps, approval, version, score |
| `messages` | Body, author, internal flag, optional filename and `bytea` attachment |
| `field_values` / `field_files` | Custom answers and file bytes |
| `articles` and related tables | Knowledge content, state, visibility, portal, image bytes, votes, events |
| `companies`, `teams`, `members`, `shifts`, `units` | Organization structure |
| `access_rules` | Optional agent scopes |
| `surveys` / `answers` | Survey definitions and one answer row per survey and ticket |
| `outbox` | Delivery and webhook jobs |
| `audit_events` | Security and settings events |
| `api_keys` | Name, digest, scopes, revoked flag |
| `visitors` | Widget conversation token hash, origin, expiry |
| `branding`, `contracts`, `bulletins`, `resources` | Portal configuration and customer-facing content |

Runtime mappings are in `apps/api/src/database/schema.ts`. DDL lives in `schema.sql` and migrations `002`–`016`.

Ticket ownership is the customer boundary. Provider senders are stored as customer rows with email `provider:{channel}:{address}` and password `!`, so they cannot use local password login.

## Access model

```mermaid
flowchart TD
  Req[Authenticated request] --> Role{Role}
  Role -->|customer| Own[Own tickets and allowed portal content]
  Role -->|admin| All[Global within the organization]
  Role -->|agent| Perm{Module permission}
  Perm -->|missing| Deny[Forbidden]
  Perm -->|present| Scope{access_rules row?}
  Scope -->|no| Open[Unrestricted within that permission]
  Scope -->|yes| Union[Company hard boundary, then union of team / personal / watch / managed]
```

Helpers in `apps/api/src/core.ts`:

- `staff(user)` — reject customers; with `admin=true`, require administrator
- `permit(user, right)` — administrators pass; agents need the named permission; customers fail

PostgreSQL `visible_ticket(uid, tid)` is the ticket predicate:

- Inactive users see nothing
- Administrators see every ticket
- Customers see tickets they own
- Agents must pass `visible_company` for the owner’s company
- If the agent has no `access_rules` row, or the row has empty teams and neither personal nor managed, the agent sees every ticket in the permitted companies
- Otherwise the agent sees a ticket when they are the assignee, a watcher, the ticket’s team is in their team list, or `managed` is set and they manage the customer’s unit

A company restriction is a hard boundary. Inside it, teams, personal assignment, watching, and unit management grant access by union. Administrators remain global. Staff stay unrestricted within module permissions until an administrator scopes them.

`visible_company` is true unless the user has a non-empty company list that excludes the company.

Customers never receive internal messages. Attachment download for a customer requires ownership and a public message. Staff download requires `visible_ticket`. Custom field files also require `field_allowed` (staff-only fields hidden from customers; viewer and editor role lists).

Knowledge visibility is separate: see [How it works](how-it-works.md#knowledge). Public help is only published articles with visibility `public` on portals whose company is null.

Custom records require the module reader list (`has_role`), optional company visibility, and ticket visibility when a ticket is linked.

Notices are skipped when the recipient cannot see the ticket, when an agent lacks `tickets`, or when a customer is not the owner.

## Sessions and sign-in

| Control | Behavior in this checkout |
| --- | --- |
| Cookie | `sid`, HttpOnly, SameSite=Strict, path `/`, 12 hours |
| Storage | Only the SHA-256 digest is stored |
| CSRF header | Non-GET requests need `x-desk: 1`, except provider routes |
| Password hash | bcrypt cost 12 |
| Password length | At least 10 characters and at most 72 bytes; policy can raise the minimum to 64 |
| Complexity | Optional: a letter, a digit, and punctuation or symbol |
| Lockout | Default 8 failures, then 15 minutes |
| Session cap | Default 0 (unlimited); when set, older sessions are removed at login |
| Staff IP list | Applies to non-customers when the list is non-empty |
| Password expiry | Default 0 (off); expired local users need recovery |
| TOTP | 30-second step, window 1; replay of the same or older step is rejected |
| MFA change | Deletes all sessions for that user |
| Recovery | 15-minute single-use token; invalidates prior links; revokes sessions; TOTP remains |
| Directory login | Bind as the stored DN when directory login is enabled |
| OIDC | Agents only, linked by issuer + subject, no local TOTP, HTTPS required |
| Deactivation | Inactive users fail session lookup; deactivation is an administrator action |

Login, register, MFA, forgot, reset, and SSO start are throttled to 12 requests per minute. Failed logins write `login.failure` and possibly `lockout`. Successful local login writes `login.success`. SSO writes `login.sso` or `login.sso.failure`.

The web client reloads the page on 401 except for `login` and `me`.

## Roles and permissions

Base roles: `customer`, `agent`, `admin`.

New agents receive `{tickets, assign, publish, reports}` unless a later administrator change or custom role replaces that list. Custom role permissions are copied to members when the role is saved. Changing permissions by hand clears the profile link.

Administrators ignore the permission array. They are the only role that can create agents, change agent permissions, edit services and SLA rules, manage organization structure, configure the portal, list deliveries, and change security policy.

Approval decisions require `approve` (administrators pass). Engine configuration is administrator-only. Pending approval steps are visible to users with `approve`.

The security UI lists twelve permission labels. Five extra DTO values are discussed in [Features](features.md#accounts-and-security--امنیت-و-دسترسی).

## Audit

An interceptor records selected successful writes and some integration auth failures:

| Event | When |
| --- | --- |
| `logout` | Logout |
| `mfa.enable` / `mfa.disable` | MFA confirm |
| `ticket.export` | Reports CSV |
| `permission.change` | Agent access update |
| `settings.{kind}` | Security control save |
| `article.{state}` | Article save |
| `article.published` / `article.rejected` | Knowledge decision |
| `settings.change` | Integrations, mailboxes, SSO, layout, portal settings, organization, engine, closing, services |
| `integration.auth_failure` | Unauthorized hook or `/v1` call |
| `login.*`, `reset.*`, `lockout` | Account repository |

Administrators, and agents with `audit`, can read the security event list with filters. Other staff see their own login history. Retention defaults to 365 days. Old rows are removed when policy is saved and by the minute worker. Reads enforce retention.

This is an application audit trail, not a claim of external certification.

## File visibility

| File | Who can download | Limits |
| --- | --- | --- |
| Ticket message attachment | Anyone who can see the ticket; customers only if they own it and the message is public | 2 MiB; optional extension and MIME allowlists; signature sniff for PNG, JPEG, GIF, PDF, ZIP, UTF-8 text, else `application/octet-stream` |
| Custom field file | Ticket visibility plus field view permission | 2 MiB; dedicated `GET /field-file/:ticket/:field` |
| Knowledge image | Authenticated article access, or public help image check | PNG, JPEG, or WebP, 2 MiB |
| Portal library file | Signed-in user; company-scoped when the file has a company | 2 MiB |
| Widget attachment | Matching conversation token; internal files excluded | Coverage notes |

The signature check is not a malware scanner. JSON requests are capped at 3 MB. Whole-request field uploads share that cap.

Print views omit internal notes and staff-only fields. Channel attachments stay in the desk; outbound provider jobs send text.

Runtime database grants prevent the API role from updating or deleting `messages` and `answers`. Attachments in those rows therefore persist unless a privileged migration or operator action changes them.

## Integration credentials

Provider routes skip the session cookie:

- Inbound email: bearer token, at least 32 characters
- Twilio: provider signature against the public URL
- PBX and messenger bridges: HMAC-SHA256 over timestamp and JSON, five-minute clock skew
- Widget: exact origin allowlist plus conversation token
- Read API: `Authorization: Bearer` plus a 64-hex token

API keys are shown once. Revoke a compromised key. Give keys only to trusted internal services because scopes are organization-wide.

Webhook deliveries use the same signing convention as the bridges. Deduplicate by outbox id.

Do not put secrets in source control. This documentation does not list environment values.

## Runtime hardening

- Production cookies require HTTPS (`COOKIE_SECURE=true`)
- API sets no-store, nosniff, no-referrer, and deny framing
- Next.js sets a restrictive permissions policy and `frame-ancestors 'none'`
- Compose drops capabilities and blocks privilege escalation
- Rate limits are per API process; replicas need a shared limiter if that matters
- `TRUST_PROXY_HOPS` must match the real proxy chain before IP allowlists or per-IP limits are meaningful
- Database storage and backups contain attachments, authenticator keys, and pending mail content

## Related documents

- [How it works](how-it-works.md) for sign-in and ticket flows
- [Architecture](architecture.md) for the request path and grants job
- [Operations](operations.md) for deployment constraints
- Repository [deployment notes](../deployment.md) for provider secrets and proxy setup
