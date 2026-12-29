# Preparing a deployment

The production Compose file is separate from local development. Use a new project name and a private environment file outside this checkout. Set POSTGRES_PASSWORD to a random URL-safe value, APP_DB_PASSWORD to a separate random 48-character hexadecimal value, ADMIN_EMAIL to the initial operator, ADMIN_PASSWORD to a unique 10–72 byte password and PUBLIC_URL to the external HTTPS origin with no trailing slash. Admin bootstrapping only inserts new accounts. Editing the password variable does not rotate an existing account.

## Build and start

```bash
docker compose --env-file /secure/desk.env -p rasa -f compose.production.yaml config --quiet
docker compose --env-file /secure/desk.env -p rasa -f compose.production.yaml build
docker compose --env-file /secure/desk.env -p rasa -f compose.production.yaml up -d --wait
```

Both Compose files wait for PostgreSQL over TCP before migration. The API starts after migration succeeds and the frontend waits for API health. The Node containers drop Linux capabilities, prevent privilege escalation and rotate logs. The migration job reapplies table permissions for desk_runtime on each run. The runtime can insert messages and survey answers and read them, but cannot edit or delete those records.

The API and database have no published host ports. Web binds to localhost port 3000. Before enabling access, configure HTTPS at a reverse proxy, disable buffering for /api/live and allow long-lived HTTP responses. Configure forwarding headers at a trusted edge and set TRUST_PROXY_HOPS to the verified hop count. The default of zero groups requests from the same proxy under one IP limit. Check /api/health for database availability.

Keep the test and production databases separate. Back up the database and verify restoration before upgrading. The Compose migration job applies schema.sql and migrations 002 through 016 under an advisory lock. The API connects as desk_runtime with table and sequence permissions. Use a dedicated PostgreSQL cluster for each deployment because the runtime role is cluster-wide. Schedule upgrades in a maintenance window because index creation can block writes. Protect database storage and backups because they contain attachments, authenticator keys and pending mail content.

The verification pipeline runs builds, PostgreSQL tests, a local workload and Chromium tests. It builds both Docker targets. A manually started workflow also packages the images as a short-lived artifact. There is no automatic rollout, registry publication or live provider setup.

## Provider configuration

Keep credentials out of source control. Production OUTBOX_ENABLED defaults to false. Local Compose turns it on with Mailpit as its SMTP destination. Inspect existing jobs before enabling the worker because it will process previously queued messages. Use isolated accounts for staging.

| Setting | Use |
| --- | --- |
| SMTP_URL, MAIL_FROM | Authenticated SMTP transport URL and sender address. Use an encrypted transport and URL-encode credentials. |
| INBOUND_EMAIL_TOKEN | Random value of at least 32 characters shared only with a trusted inbound-mail adapter. |
| TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN | Twilio account and signature verification. |
| TWILIO_NUMBER | Provisioned E.164 sender for SMS and voice. |
| TWILIO_WHATSAPP | Approved WhatsApp sender including the whatsapp: prefix. |
| DESK_PHONE | E.164 number for forwarding incoming calls and connecting callbacks. |

Point a mail relay that validates incoming senders to POST /api/hooks/email. Use an Authorization bearer header with INBOUND_EMAIL_TOKEN and JSON containing id, from, subject and body. The id must be a stable message identifier. Replies with [#123] in the subject continue that sender's matching ticket. SMTP is outbound only. The separate IMAP poller below can ingest MIME messages directly.

Configure Twilio messaging and incoming call webhooks as form POSTs to /api/hooks/messages and /api/hooks/voice on PUBLIC_URL. The SDK checks the provider signature against the exact public URL. Signed SMS and WhatsApp messages continue the latest active thread for that sender. Incoming calls create a ticket and return TwiML to connect DESK_PHONE. A callback calls the original caller first, then bridges to the desk. These are Twilio voice features. Direct SIP/PBX provisioning, call recording and WhatsApp template management are outside this build.

Provider contacts have separate identities from portal users. Public text replies to email, SMS, messenger and WhatsApp conversations use the delivery queue. Attachments remain in the desk. Manually marked phone and email tickets are records without an external destination. Each provider event has a unique channel and external ID. Delivery jobs are inserted in the same transaction as the reply, leased with SKIP LOCKED and retried up to six attempts. Delivery is at least once, so a crash after acceptance may result in a duplicate. Success records provider acceptance, not delivery to the recipient.

Password reset links expire in 15 minutes, invalidate prior links and revoke existing sessions on use. Configure SMTP, PUBLIC_URL and the worker before relying on recovery. TOTP remains enabled after a password reset. Prepare a separate administrative process for lost authenticator devices.

## Migration 005

Run the migration job before restarting the API to update desk_runtime grants. Existing accounts join the default company. Schedule downtime for the legacy answer backfill and workflow foreign key change. No additional credentials are required.

Shift zones use PostgreSQL time zone names, defaulting to Asia/Tehran. Configure a daytime interval for each working day with at least one hour on one day of the week. Existing holidays also apply to shifts. Shift changes affect newly calculated deadlines, including future follow-ups. Previously recorded deadlines remain unchanged.

## Ticket operations

Apply migrations 006 through 008 through the migration job. The existing minute worker claims due reminders, overdue tickets and automatic closures in batches of 250. Closing is disabled until the administrator sets the resolved or waiting timeout in hours. It uses the last ticket update, skips pending approvals and writes an internal timeline entry. Clearing both timeouts disables the policy. The manual automation check also runs maintenance.

In-app notices default on and optional notification mail defaults off. SMTP_URL, MAIL_FROM and OUTBOX_ENABLED control delivery through the existing outbox. Configure SMTP before enabling mail. Existing channel replies remain separate. The notice panel shows the latest 100 notices and up to 100 outstanding activities.

## Knowledge publishing

Migration 009 preserves existing articles as published for signed-in customers. The public help pages use INTERNAL_API for server-side requests. Expose /help and /api/help on the same origin. Publication to a company-restricted portal never makes an article anonymously readable. The editor accepts one PNG, JPEG or WebP up to 2 MiB per article and an HTTPS video URL. Use a media host with appropriate access controls, since external video URLs are independently hosted.

## Portal configuration

Migration 010 leaves contract enforcement off. Before enabling it, assign customers to the correct company and configure service coverage and dates in Tehran time. Enforcement applies to all ticket creation including provider identities. Existing conversations remain accessible. A successful creation consumes one quota unit in the ticket transaction. Overlapping plans are checked in order of expiry. Quota is not refunded on closure.

Set the public hostname's DNS A or AAAA records to your proxy, provision TLS, forward / and /api to the web service and set PUBLIC_URL to that HTTPS origin. Update provider callback URLs and keep COOKIE_SECURE enabled. Use absolute HTTPS logo and favicon URLs. Mail branding is captured at enqueue time. Portal library downloads are restricted by company and capped at 2 MiB.

## Automation

Migration 011 preserves existing simple flows as the initial routing stage. Advanced rules execute in the originating transaction. A rule write does not recursively dispatch the same event. Round robin serializes the cursor on the matching rule row. If a team has no eligible member the system falls back to an administrator. Verify the roster, permissions and approvers before enabling a rule. The optional approval pause excludes pending tickets from escalation and shifts their deadlines by elapsed approval time on completion.
The inbound JSON email relay should forward Auto-Submitted and Precedence as autoSubmitted and precedence. Automated replies, lists, bulk senders and the configured sending address are ignored.

Migration 012 adds survey metadata, boards and call storage. No new credentials. Wallboards refresh every 15–300 seconds while visible. Plan for up to 16 queries per board per interval. Editors can change chart configuration but only owners can delete or re-share. Exports contain business data and should be handled accordingly.

### Migration 013 and external channels

Use Compose 2.24+ for the optional ignored `.env.integrations` API env file. Run migration 013 first. Enable OUTBOX_ENABLED for deliveries. Keep production credentials outside tracked files.

* Configure alias SUPPORT, service and optional team in گفتگو و تماس. Set IMAP_ENABLED=true and IMAP_SUPPORT to JSON with host, user, pass, optional port (implicit TLS, default 993). Repeat IMAP_ALIAS per mailbox. Every minute process up to 25 unread INBOX messages under 4 MB per alias, up to 8 files at 2 MiB each. Successful or deliberately ignored messages are marked seen. Check the last check indicator for errors. Use a dedicated mailbox and review oversized or repeatedly failing mail manually.
* Choose Twilio or Kavenegar. For the latter set KAVENEGAR_KEY and KAVENEGAR_SENDER. Status polling checks up to 100 pending receipts per minute for 48 hours. Notification SMS requires an admin-recorded E.164 number and recipient opt-in. The mail template wraps plain text with {{message}} before HTML escaping. Recovery messages bypass the wrapper.
* For an Asterisk or other PBX bridge, enable PBX and set PBX_URL to an HTTPS endpoint, PBX_SECRET to a unique random secret of at least 32 characters. POST /api/hooks/bridge/pbx with compact JSON containing id, from and to (E.164), optional direction (inbound by default or outbound), agent ID, ticket ID for outbound, duration in seconds and HTTPS recording URL. Repeat the same ID to finish a call. Outbound dial requests post id, to, agent and optional ticket to the configured URL. Restrict recordings at the provider.
* For a messenger gateway enable messenger and set MESSENGER_URL and MESSENGER_SECRET separately. POST /api/hooks/bridge/messenger with string id, from (stable conversation identifier), body. Replies post id, to, text, subject and ticket to the gateway. Deduplicate outbound requests on id. Both bridge directions use x-time as Unix seconds and x-signature as lowercase hex HMAC-SHA256 over x-time, a dot and UTF-8 JSON.stringify(payload) in received property order. Clocks must agree within five minutes. Do not send customer content to untrusted bridges.
* Add exact HTTPS embedding origins without trailing slash. Localhost is for testing. Serve /rasa.js from the web host and permit the host in the embedding site's script-src and connect-src. Requests omit cookies. A visitor token expires in 30 days, lives in the embedding page's sessionStorage and grants access only to that conversation. Visitor details are self-reported, never proof of account ownership. The chat is polled every six seconds. Blocked sessions cannot read or send. Anonymous visitors may start over.

### Migration 014 and account controls

A company restriction is a hard boundary for an agent. Inside it, selected teams, personal assignment, watching and direct unit management grant access by union. Without team, personal or managed restrictions the whole permitted company is visible. Admins remain global. Set service names exactly when limiting a company. Migration 016 propagates service renames to those lists. Company domains are metadata, never automatic enrollment. Custom role permissions are copied to members on save. Manual permission changes detach a role. Deactivating an account removes sessions. A staff availability flag affects engine routing independently of ticket viewing.

* Configure exact staff IPs only after verifying proxy hop settings and retaining a recovery session. Defaults are ten characters, eight failures, a 15-minute lock and no expiry or concurrent cap. Complex passwords require a letter, digit and punctuation or symbol. Expired users need password recovery and working SMTP. Audit retention is enforced on reads, and old rows are removed when saving policy and by the minute worker. Attachment allowlists accept lowercase extensions without dots and MIME strings. Lightweight signature checks recognize PNG, JPEG, GIF, PDF, ZIP, UTF-8 text and fallback application/octet-stream. This is not a malware scanner.
* For LDAP/AD, set LDAP_URL to ldaps://..., LDAP_BASE, LDAP_BIND_DN, LDAP_BIND_PASSWORD. LDAP_FILTER, LDAP_MAIL and LDAP_NAME override the search filter and mail/displayName attributes. Run sync manually from security settings. Existing local identities are not merged. New users have no agent flags. Grant the appropriate roles before enabling directory login. Sync does not deactivate absent accounts. Disable departed users in the console.
* Use GET /api/v1/{tickets,messages,customers,companies,articles,reports} with Authorization Bearer and an admin-issued token. Pagination uses ?after=ID, maximum 100 records per request. Keys are shown once and stored as SHA-256 digests. Revoke compromised keys. Read scopes are organization-wide, so give keys only to trusted internal services. Limit 100 requests per minute per IP.
* Set HOOK_ORIGINS to comma-separated trusted HTTPS origins without a trailing slash. Supply HOOK_ALIAS for each configured alias using an independent random secret at least 32 characters long. Webhooks use the channel bridge signing convention. Requests include a stable outbox id, event, ticket number, endpoint and timestamp. A public first message can generate both create and reply events. Deduplicate deliveries by id. Retries and status appear in صف ارسال. To create external work items, allowlist ISSUE_URL's origin, set ISSUE_URL and HOOK_ISSUE. Return JSON with an HTTPS url. Existing work item links require no bridge.

### Migration 015

Empty role and company lists mean unrestricted within the existing module permissions. Intake validates each visible editable field at submission. Conditions compare against previous values. Multi-select presets use a JSON array of option strings. A field file is limited to 2 MiB and the entire JSON request to 3 MB. Print views omit internal notes and staff-only fields. Custom records use text values and can reference a visible ticket or company. No extra credentials. Run migrations before enabling new web assets.


### Migration 016 and optional single sign-on

Use an HTTPS PUBLIC_URL. Configure OIDC_ISSUER (for Entra use a tenant-specific issuer), OIDC_CLIENT_ID and OIDC_CLIENT_SECRET in the API environment. Register PUBLIC_URL followed by /api/sso/callback as the redirect URI. In security settings link the issuer’s exact subject identifier to an existing agent. A blank subject removes a link. Accounts are never linked by an unverified email. The provider handles authentication through authorization code flow with PKCE, state and nonce. The browser challenge expires after five minutes and is single-use. Rasa applies activation, staff IP, lockout and concurrent session controls. Local TOTP users continue with local sign-in. Single sign-on is disabled for those accounts, customers and admins. Enforce provider MFA in your identity tenant. Changing the issuer requires re-linking.

Test against a new, empty disposable database whose name ends in _test. With TEST_DATABASE_URL set, run node apps/api/test/upgrade.mjs after building the API. The fixture starts at 004, populates sample records, runs two migration attempts concurrently and checks preservation. It leaves the test schema in place.
