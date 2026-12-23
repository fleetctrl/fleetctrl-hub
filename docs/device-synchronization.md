# Device synchronization

Deploy the Hub before deploying the updated Windows client. No data backfill is needed: new inventory fields are optional. Old clients can continue using `PATCH /computer/rustdesk-sync`, which still refreshes presence.

When RustDesk is installed, the Windows client includes its numeric ID as the optional `rustdesk_id` string in hardware inventory. If the ID is unavailable, the client omits the field and the Hub retains the last valid value.

Administrators can view and copy the last reported RustDesk ID in **Fleet → computer details → Overview → Management**. The Hub omits it from fleet lists and ordinary user responses. The dashboard cannot change RustDesk passwords or network settings. `POST /api/admin/tasks` returns HTTP 410. Existing clients can still report inventory and finish previously queued tasks. Task history in the admin API omits command payloads.

Administrators can request an immediate synchronization with [**Sync now**](device-events.md). For restart and shutdown, see [power actions and the Windows client patch](power-actions.md). The optional `network` object is described in [Wake a Windows PC](wake-on-lan.md).

New clients send these requests on startup and then independently:

| Endpoint | Interval | Effect |
| --- | --- | --- |
| `POST /computer/heartbeat` | 1 minute | Updates only `last_connection` using server time; no request body required. |
| `PATCH /computer/hardware-sync` | 1 hour | Updates device inventory and `last_inventory_at`, leaving presence unchanged. |

Both routes use the existing bearer token + DPoP authentication. Device identity comes from the verified token, never from the request body. Manual client device/full synchronization also refreshes inventory. The UI marks devices offline after 75 seconds without a check-in and reevaluates presence every 10 seconds. One missed heartbeat therefore shows a running PC as offline until the next one arrives. A client with an [event stream](device-events.md) goes offline about 10 seconds after it stops.

Inventory includes the existing device fields and an optional `hardware` object:

```json
{
  "hardware": {
    "cpu_name": "Example CPU",
    "cpu_cores": 4,
    "cpu_logical_processors": 8,
    "ram_bytes": 17179869184,
    "system_drive": "C:",
    "system_drive_total_bytes": 549755813888,
    "system_drive_free_bytes": 137438953472
  }
}
```

Counts and capacities are nonnegative integers (CPU counts, RAM and drive capacity must be positive). Free space may be zero and cannot exceed capacity. Malformed inventory returns HTTP 400. Omitting hardware preserves previously collected values. The detail page displays capacities in GiB and the inventory timestamp separately from the last check-in.

Validation: `pnpm test:sync`, `pnpm exec tsc --noEmit`, and `pnpm lint`.
