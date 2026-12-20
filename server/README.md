# Multi-tenant Messaging API

A REST API for a simplified multi-tenant messaging platform. Clients create messages, and an external provider reports delivery status through an idempotent webhook.

Stack: Node.js, Express 5, Sequelize 6 and MySQL.

## Setup

Requirements: Node.js 18 or later and a running MySQL 8 server.

```bash
cd server
npm install
# edit .env: set DB_PASSWORD (and DB_USER / DB_HOST / DB_NAME if different)
npm run dev          # creates the database and tables, then starts on http://localhost:5000
```

Then, with the server still running, open a second terminal and simulate the provider:

```bash
cd server
npm run simulate
```

There is no real WhatsApp/Meta provider, so this script plays the provider's role. It creates a message and then calls the webhook the way a provider would. It sends, in order:

1. `SENT`
2. `READ` before `DELIVERED` (out of order)
3. The late `DELIVERED`: the status stays `READ`, and `deliveredAt` is filled in
4. A retry of the `READ` event (duplicate)
5. The same `eventId` with different content (409)
6. An event for an unknown `messageId` (404)
7. An invalid payload (400)

It then reads the message back as its own tenant and as another tenant (404), lists the conversation, and calls `/health`. Each response is printed to the terminal.

`.env` settings:

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `5000` | HTTP port |
| `DB_HOST` / `DB_PORT` | `localhost` / `3306` | MySQL address |
| `DB_NAME` | `workdesk` | Database name |
| `DB_USER` / `DB_PASSWORD` | `root` / empty | MySQL credentials |

### Schema setup

Schema setup happens automatically each time the server starts (`npm run dev` or `npm start`). On startup, the server:

1. Creates the database named in `DB_NAME` if it does not exist.
2. Creates any missing tables from the Sequelize models in `models/` (`Message.js`, `WebhookEvent.js`) with `sequelize.sync()`.

Restarting is safe, because existing tables and data are left as they are. To start from an empty schema, drop the database (`DROP DATABASE workdesk;`) and start the server again. The MySQL user in `.env` needs permission to create databases.

The two tables are:

- `messages`: one row per message. `seq` is an auto-increment primary key used for ordering and pagination. `messageId` is the public, unique ID. The row also holds the current status and a timestamp for each status. It has an index on `(tenantId, conversationId, seq)`.
- `webhook_events`: one row per provider event, with `eventId` as the primary key. The row records the outcome (`APPLIED` or `IGNORED`) and the reason.

## Assumptions

- **The `x-tenant-id` header identifies the tenant.** In this exercise the header stands in for the authenticated tenant. In production the tenant would come from a verified API key or token, never from a header the client controls. The header is required on every `/messages` and `/conversations` endpoint:
  - On `POST /messages`, the body's `tenantId` must match the header. Otherwise the response is `403 TENANT_MISMATCH`.
  - Reads only return the tenant's own data. Another tenant's message returns `404`, not `403`, so the response does not reveal that the message exists.
- **The webhook has no tenant header.** It comes from the provider, which is trusted, and it finds the message by its globally unique `messageId`. A real deployment would verify a provider signature, such as an HMAC header.
- **`to` must be an E.164 phone number**, such as `+919876543210`.

## Response format

Every successful response has the form `{ "data": ... }`. List responses add a `pagination` field.

Every error has this form:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Request validation failed",
             "details": [{ "field": "to", "message": "to must be an E.164 phone number, e.g. +919876543210" }] } }
```

`details` is only present on validation errors.

| Status | Codes |
|---|---|
| 400 | `VALIDATION_ERROR`, `INVALID_JSON` |
| 401 | `TENANT_REQUIRED` |
| 403 | `TENANT_MISMATCH` |
| 404 | `MESSAGE_NOT_FOUND`, `ROUTE_NOT_FOUND` |
| 409 | `EVENT_ID_CONFLICT` |
| 413 | `PAYLOAD_TOO_LARGE` (the body limit is 16 KB) |
| 500 | `INTERNAL_ERROR` |

### Message object

```json
{
  "id": "msg_6f1c2d3e-...",
  "tenantId": "tenant-a",
  "conversationId": "conv-100",
  "to": "+919876543210",
  "text": "Your order has shipped",
  "status": "DELIVERED",
  "createdAt": "2026-10-16T08:28:00.000Z",
  "updatedAt": "2026-10-16T08:30:01.000Z",
  "statusUpdatedAt": "2026-10-16T08:30:00.000Z",
  "sentAt": "2026-10-16T08:29:00.000Z",
  "deliveredAt": "2026-10-16T08:30:00.000Z",
  "readAt": null,
  "failedAt": null
}
```

`statusUpdatedAt` is the provider's `occurredAt` for the event that set the current status. `createdAt` and `updatedAt` are server times.

## Endpoints

### `POST /api/v1/messages`

Requires the `x-tenant-id` header.

```json
{ "tenantId": "tenant-a", "conversationId": "conv-100", "to": "+919876543210", "text": "Your order has shipped" }
```

Validation rules:

- `tenantId` and `conversationId`: 1 to 64 characters, using only `[A-Za-z0-9_-]`.
- `to`: an E.164 phone number.
- `text`: 1 to 4096 characters, and not only whitespace.

On success the response is **201** with `{ "data": <message> }` and the status is `QUEUED`.

### `GET /api/v1/messages/:messageId`

Requires the `x-tenant-id` header. The response is **200** with `{ "data": <message> }`, or **404** if the message does not exist or belongs to another tenant.

### `GET /api/v1/conversations/:conversationId/messages?limit=20&cursor=...`

Requires the `x-tenant-id` header. `limit` must be between 1 and 100 and defaults to 20. The response is **200**:

```json
{ "data": [<message>, ...], "pagination": { "limit": 20, "hasMore": true, "nextCursor": "MTI" } }
```

Messages are returned oldest first, ordered by `seq`. `seq` is the auto-increment insertion order, so the order is stable and has no ties, even when two messages share a timestamp. The cursor is an opaque token that holds the last `seq` returned. To get the next page, pass `nextCursor` back as `cursor`. When there are no more pages, `nextCursor` is `null`. Messages inserted after a page was read show up on later pages, and none are skipped or repeated. An unknown conversation returns an empty list.

### `POST /api/v1/webhooks/provider`

```json
{ "eventId": "evt-001", "messageId": "msg-123", "status": "DELIVERED", "occurredAt": "2026-10-16T08:30:00.000Z" }
```

Validation rules:

- `eventId`: 1 to 100 characters, using only `[A-Za-z0-9_-]`.
- `messageId`: 1 to 64 characters, using only `[A-Za-z0-9_-]`.
- `status`: one of `SENT`, `DELIVERED`, `READ` or `FAILED`.
- `occurredAt`: an ISO-8601 timestamp with a timezone.

An event that was accepted returns **200**. This includes duplicates and events that were ignored:

```json
{ "data": { "eventId": "evt-001", "messageId": "msg-123", "duplicate": false,
            "outcome": "APPLIED", "reason": "SENT -> DELIVERED", "messageStatus": "DELIVERED" } }
```

`outcome` is `APPLIED` when the event changed the status and `IGNORED` when it did not. `reason` explains which.

## Webhook rules

### Idempotency

- `eventId` is the primary key of `webhook_events`. The handler runs in one database transaction that does three things: it checks for the event, locks the message row with `SELECT ... FOR UPDATE`, and inserts the event and updates the message together.
- When an event is retried with the same payload, the response is **200** with `duplicate: true` and the stored outcome. Nothing is written a second time.
- If two copies of the same event arrive at the same moment, the second insert fails on the primary key. That transaction is rolled back, and the request gets the normal duplicate response.
- When an `eventId` is reused with a *different* payload, the response is **409 `EVENT_ID_CONFLICT`**, because this points to a bug at the provider.

### Status transitions

```
QUEUED -> SENT -> DELIVERED -> READ      forward only; steps may be skipped (QUEUED -> READ is allowed)
QUEUED | SENT  -> FAILED                 FAILED is terminal
```

- An event is **applied** only if it moves the message forward. The order is QUEUED, then SENT, then DELIVERED, then READ.
- An event with the same or a lower rank is **ignored**. For example, SENT after READ does not change the status. This is how out-of-order delivery is handled.
- A late event that is ignored still **fills its timestamp if it is empty**. For example, if DELIVERED arrives after READ, the status stays READ but `deliveredAt` is set. A message's history stays complete without its status moving backwards.
- `FAILED` is accepted only from `QUEUED` or `SENT`. After `DELIVERED`, a failure report is contradictory and is ignored. After `FAILED`, every event is ignored.
- Order is decided by status rank, **not by `occurredAt`**. Provider clocks and the order of retries are not reliable. `occurredAt` is stored on the event and on the matching message timestamp.
- Every event is recorded with its outcome and reason, including ignored ones, so it can be audited.

### Unknown message IDs

If `messageId` does not exist, the response is **404 `MESSAGE_NOT_FOUND`** and nothing is stored. The provider is expected to retry. This covers the case where a webhook arrives before the message has been committed. Events that never match are not kept.

### Durability

The event is processed synchronously. The event row and the message update are committed in one transaction **before** the response is sent. A 200 therefore means the effect is durable. There is no broker and no in-process background work, so a crash cannot lose an event that was acknowledged.

## Health

`GET /health` returns **200** `{ "status": "ok", "checks": { "database": "up" }, "uptimeSeconds": 42, "timestamp": "..." }`. If the database cannot be reached, it returns **503** with `"status": "degraded"` and `"database": "down"`. Connection details and error messages are never included.

## Limitations

- The schema is set up with `sequelize.sync()`, not versioned migrations. That is enough to recreate the schema from scratch. Changing an existing schema would need migrations, for example with `sequelize-cli` or Umzug.
- Tenant identity comes from a trusted header, and webhook signatures are not verified. See [Assumptions](#assumptions).
- The server exits at startup if it cannot reach MySQL or create the schema.
- Unmatched webhook events are rejected rather than parked for later reconciliation.
- There are no automated tests. `npm run simulate` exercises the main scenarios against a running server.
