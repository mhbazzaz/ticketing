# Performance, consistency and operational controls

## Inbox and reports

The web app calls GET /api/tickets/queue. It takes q, status, priority, view, take (1–100, default 50) and cursor. Use the returned next string as an opaque, URL-encoded cursor until it is null. Keep the filters unchanged while paging. The cursor retains PostgreSQL microseconds and uses the ticket ID to break ties. A moving queue is not a database snapshot. Return to the first page to see updated tickets that move ahead of the cursor. GET /api/tickets still returns the complete list for older clients.

A disposable PostgreSQL 17 test with 50,000 synthetic tickets measured a full result of 23,114,793 serialized bytes on schema 016. The equivalent post-migration SQL page with a lookahead row produced 23,278 bytes. The query selected the ticket_updated index. The agent-specific sample used ticket_agent_updated and took 0.106 ms of SQL execution. These are individual warm local measurements, excluding network and rendering. They are not production latency estimates.

Run `node apps/api/test/plans.mjs` from the root after building the API with TEST_DATABASE_URL pointing to a disposable _test database. It applies migrations and rolls back generated rows. Database sequences can still advance. The benchmark prints EXPLAIN ANALYZE timing, index names and serialized sizes.

The dashboard groups all tickets by status and assignee in PostgreSQL. Counts do not depend on the inbox page. Only the current thread refreshes when its own change notification arrives. Other events refresh the bounded list and active count. Staff contacts load separately from the complete customer directory. The browser caches data with SWR. Redis was deferred because the measured inbox cost was dominated by returning unnecessary rows. Permissions, sessions and ticket state remain authoritative in PostgreSQL.

## Message history and suggestions

The web client requests `GET /api/tickets/:id?take=50`. Each response lists visible messages in chronological order. Pass the returned `before` value as an exclusive message ID to fetch the preceding page. A null value means the first visible message is on this page. The API accepts page sizes from 1 to 100. Omitting both parameters preserves the original full history. New replies refresh the latest page while an older page stays anchored to its cursor.

On PostgreSQL 17.12, the sample in `plans.mjs` serialized 5,000 synthetic message rows to 2,988,897 bytes. The bounded query returned 51 rows including the lookahead in 30,499 bytes. This comparison measures selected SQL columns before API formatting. It excludes attachments and HTTP overhead.

The ticket creation form requests up to five ranked articles from the knowledge suggestion endpoint. The public reply picker uses the customer’s publication scope. Migration 004 indexes category and descending article ID, staff names excluding customer rows, and the delivery queue's availability and ID ordering.

## Concurrent writes

- Ticket creation reads the customer and service in a single query. A shared row lock keeps the service field stable through message insertion while allowing other ticket creators to read the same service.
- Ticket changes and replies use a row lock and commit their history atomically. PATCH clients should send the ticket version. The UI refreshes after a conflict. Older clients may omit version and retain last-writer behavior.
- Approval decisions accept only a pending request. Survey insertion holds share locks while checking ticket status and survey availability. Duplicate submissions are constrained by the database.
- SLA workers claim up to 250 rows at a time with SKIP LOCKED. One sweep processes up to 20 batches. Occupied rows remain eligible for a later sweep. Delivery workers use separate UUID leases to prevent a stale worker from finalizing a newer attempt. Provider acceptance followed by process failure can still cause duplicate delivery.
- DB_POOL_SIZE defaults to 12 connections per API process plus the live notification listener. Transactions use a five-second lock wait and the pool has a five-second admission timeout. Reserve connections for migrations and administration.

## Defensive settings and limits

Compose separates privileged schema changes from normal runtime operations. Keep the runtime password separate from the bootstrap password. HTTP responses set frame, content-type and referrer protections. Cookies require HTTPS in the production file. Restrict access to the host, backups, pending messages and TOTP material. Configure trusted proxy hops for the actual network. Rate limits are per API process. Use a shared limiter if deploying replicas.

The legacy full list, full message history, directory view, survey results, article bodies, substring searches and large date ranges can still be expensive. Monitor these against production data before adding more indexes or shared caches. The local workload is a repeatable regression sample. It does not simulate long-lived peak traffic, failover or real external services.


Schema 016 adds indexes for ticket service and update ordering, resolution dates, open activity deadlines, watcher membership, session expiry by user, blocked visitor lookups, OIDC challenges and knowledge events. Scoped staff queries perform additional access checks. The local queue benchmark measures a customer workload. It does not measure large restricted-agent reports. Profile those reports with production-like team sizes before rollout.
