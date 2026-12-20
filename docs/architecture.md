# FleetCtrl Hub architecture

In production one Node.js process serves the dashboard and API on port 3000. The entry point
[`src/server/index.ts`](../src/server/index.ts) dispatches requests before reading the body.
This lets Hono stream uploads, downloads and server-sent events directly.

| Public path | Handler |
| --- | --- |
| `/api/admin/*` | Hono admin routes with a Better Auth session |
| Other `/api/*` | Hono device routes, including public health and enrollment |
| `/auth/*` | Better Auth with the original path |
| Remaining paths | Next.js dashboard and static assets |

During development Next.js forwards API and authentication requests to the local Hono server.
See the [development guide](../README.md#running-development) and [deployment guide](../docker/README.md).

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
and streams changes at `/api/admin/computers/presence`. The dashboard refreshes its queries after a
reconnect and derives offline status from elapsed time.

The application runs Drizzle migrations before startup and ensures the RustFS bucket exists.
The files feature stores metadata in PostgreSQL and objects in RustFS. The API streams downloads
because clients send authorization headers that S3 would reject on a redirect. Foreign keys protect
referenced file metadata from the daily garbage collector. Back up the database and bucket together.
