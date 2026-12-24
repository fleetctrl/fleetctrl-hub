# FleetCtrl Hub architecture

In production one Node.js process serves the dashboard and API on port 3000. The entry point
[`src/server/index.ts`](../src/server/index.ts) dispatches requests before reading the body.
This lets Hono stream uploads, downloads and server-sent events directly.

| Public path | Handler |
| --- | --- |
| `/api/admin/*` | Hono dashboard routes with a Better Auth session and role check |
| `/api/access/*` | First administrator setup, invitation redemption and scoped enrollment approval |
| Other `/api/*` | Hono device routes, including public health and enrollment |
| `/auth/*` | Better Auth with the original path |
| Remaining paths | Next.js dashboard and static assets |

During development Next.js forwards API and authentication requests to the local Hono server.
See the [development guide](../README.md#running-development) and [deployment guide](../docker/README.md).

## Dashboard authorization

The auth feature owns account provisioning, invitations and role changes. The dashboard checks
`GET /api/access/setup` before showing the sign-in form. On an empty Hub, `POST /api/access/setup`
checks that no user exists and creates the first administrator under a PostgreSQL advisory lock.
The browser then signs in through Better Auth. Public signup is disabled. Later accounts come from
administrators or invitation redemption.

A user can read computer data and manage their own Better Auth profile.
All other dashboard API operations require an administrator. The UI mirrors this policy.

Invitation links carry a random token in a URL fragment. The browser sends the token in a POST
body. Only its hash is stored. Redeeming a link deletes the invitation and creates a credential
in one transaction using the email and role selected by the administrator.

Two-factor authentication and passkeys use the Better Auth plugins under `/auth/two-factor/*` and
`/auth/passkey/*`. A password sign-in with two-factor enabled returns `twoFactorRedirect` and a
short-lived cookie instead of a session. Passkeys skip the code, so
[`passkey-user-verification.ts`](../src/features/auth/server/passkey-user-verification.ts) rejects
assertions without user verification. An administrator can reset another account's second factor
and passkeys, which also ends its sessions.

The enrollment page uses `POST /auth/enrollment/verify` to verify administrator credentials
without opening a dashboard session. Accounts with two-factor enabled first get
`{"twoFactorRequired":true}` and must repeat the request with a `code`. Better Auth applies rate limiting. The page keeps the
resulting grant in memory and sends it only to `/api/access/enrollment-requests/{id}`.
The server checks the request ID, the ten-minute grant expiry and the current administrator
role on every review and decision. The request's own expiry and one-decision limit still apply.
The browser omits cookies for all three calls.

## Device compatibility

The HTTP server strips exactly one `/api` prefix before dispatching to Hono. The external reverse proxy
must preserve it. For DPoP, the API reconstructs the public URL from `API_URL` and the request path.
Changing the public URL or `JWT_SECRET` breaks authentication for enrolled devices.

[`src/server/app.ts`](../src/server/app.ts) mounts public device routes before applying device
authentication and the client update header. Authentication checks the access token, the device key
and the proof. A shared PostgreSQL table records proof IDs to reject replay across processes.
A database outage must return a server error because a 401 causes devices to discard their tokens.

Feature response mappers preserve text IDs, epoch-millisecond timestamps, optional fields and the
JSON names used by Windows clients. The [contract tests](../tests/contract) cover the wire format.
See [device synchronization](device-synchronization.md) for heartbeat and inventory behavior.

## Ownership and transactions

Each feature owns its tables, contracts, HTTP routes, services and dashboard hooks. See
[AGENTS.md](../AGENTS.md) for the import boundaries. The composition root registers jobs and
domain event handlers. Handlers run in the originating transaction so changes commit together.

- Enrollment consumes a limited-use token with a conditional update. Refresh token rotation locks
  the token row so concurrent requests cannot both use the same grace period.
- Installation reports serialize updates for each computer and app. A reinstall request clears only
  when the client echoes its precise timestamp.
- Changing the active client update runs in a transaction. A partial unique index enforces one active row.
- Dynamic groups refresh when rule fields change and on an hourly schedule for time-based rules.
  Scheduled jobs use transaction-scoped PostgreSQL advisory locks to prevent overlapping runs.

Run the concurrency tests with `TEST_DATABASE_URL` set to a disposable PostgreSQL instance.

## Presence and storage

Heartbeats update `last_connection` and notify PostgreSQL subscribers in the same transaction.
PostgreSQL delivers notifications after commit. The server shares a listener across browser connections
and streams changes at `/api/admin/computers/presence`. Clients hold a similar stream at `/api/events` that
[announces new tasks](device-events.md) and reveals when a PC shuts down. The dashboard refreshes its queries after a
reconnect and derives offline status from elapsed time.

## Live updates

The dashboard shows changes within a second or two, whoever made them. Triggers from migration
`0008_dashboard_changes` announce committed changes on the `dashboard_changes` channel, so jobs, Better Auth
and FK cascades are covered too. Heartbeats and repeated reports with the same state are not announced.
The payload is only a topic, such as `groups` or `computer:<id>`. The presence stream forwards
topics as a `changes` event at most once per second. Users who are not administrators receive only topics about computers.

[`live-updates.ts`](../src/lib/api/live-updates.ts) maps topics to the queries they affect and refetches the visible ones.
Hidden tabs refetch when the user returns. After a reconnect the dashboard refetches everything.

To show a new table in the dashboard, add its triggers in a custom migration
(`pnpm exec drizzle-kit generate --custom`). A new column needs a migration only for `computers`, `computer_details`
and `computer_apps_installs`, whose triggers list columns. [`changes.test.ts`](../src/server/changes.test.ts) fails when a table has no triggers.

The application runs Drizzle migrations before startup and ensures the RustFS bucket exists.
The files feature stores metadata in PostgreSQL and objects in RustFS. The API streams downloads
because clients send authorization headers that S3 would reject on a redirect. Foreign keys protect
referenced file metadata from the daily garbage collector. Back up the database and bucket together.
