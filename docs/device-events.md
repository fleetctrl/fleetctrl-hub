# Immediate tasks and Sync now

The Windows client keeps an event stream to the Hub open. New tasks start within a second or two instead of at
the next 30-second poll, and the Hub notices when a PC shuts down.

**Fleet → computer → Sync now** makes an online PC report its inventory and apply its assigned apps, which
otherwise happens every hour and every 15 minutes. The status shows when the client has finished or what failed.
If a synchronization is already running on the PC, the client lets it finish and starts a new one, because the
running one may have missed the latest change. The result can take a while when apps are being installed.

Deploy the Hub with migration `0005_device_events` before the updated client. Older clients keep polling and the
Hub refuses **Sync now** for them.

## Proxy requirements

`/api/events` needs the same unbuffered event streams and long timeouts as the dashboard. The Hub sends a comment
every 25 seconds, so an idle timeout of 60 seconds or more is enough. If a proxy breaks the stream, the client
continues with polling and heartbeats.

## Protocol

`GET /events` uses the bearer token and DPoP authentication of the other device routes. The only event is `tasks`.
It carries no data and tells the client to call `GET /tasks`. The Hub sends it when the stream opens and whenever a
task is queued. A lost event delays a task until the next poll, but never loses or repeats it.

```text
event: tasks
data: {}
```

A `SYNC` task has no `task_data`. The client claims it with `IN_PROGRESS` like a
[power action](power-actions.md#device-protocol), runs it in the background and reports `SUCCESS` or `ERROR`. An
unclaimed task expires after five minutes. The Hub reports a missing result after an hour.

Opening the stream counts as a check-in. When it ends, the Hub waits 10 seconds and marks the PC as offline unless
the client opened a new stream or sent a heartbeat. A client that loses the stream while it keeps running sends a
heartbeat within three seconds. After a power or network failure the connection doesn't end properly, so the
75-second limit applies.

The dashboard uses `POST /api/admin/tasks/sync` with `{"computerId":"…"}` and reads the latest request with
`GET /api/admin/tasks/sync/{computerId}`.
