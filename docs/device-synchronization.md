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

## Detailed inventory

Inventory also accepts an optional `details` object. Administrators see it in the **Inventory** and **Software**
tabs of a computer and through `GET /api/admin/computers/{id}/details`. Other users can't, because it contains
serial numbers and installed software. It is stored in `computer_details` (migration `0007_computer_details`).

| Section | Content | Source in the client |
| --- | --- | --- |
| `device` | Manufacturer, model, serial number, chassis, BIOS | SMBIOS (`GetSystemFirmwareTable`) |
| `memory_modules` | Slot, size, type, speed, part number | SMBIOS |
| `windows` | Version, build, installation, last start, domain, pending restart | Registry, Windows APIs |
| `security` | Secure Boot, TPM version | Registry, `Tbsi_GetDeviceInfo` |
| `graphics` | Name, driver version, memory | SetupAPI, registry |
| `disks` | Name, SSD or HDD, bus, size, health | WMI `MSFT_PhysicalDisk` |
| `volumes` | Fixed drives, file system, free space, BitLocker | Windows APIs, WMI `Win32_EncryptableVolume` |
| `adapters` | Physical and connected virtual adapters, addresses, gateways, DNS, speed | `GetAdaptersAddresses` |
| `applications` | Name, version, publisher, installation date, scope | Uninstall registry keys |

Every section is optional. A reported section replaces the stored one, an omitted section keeps it and an empty
list clears it. The Hub ignores unknown fields. A Hub without this feature ignores `details`. The zod schema in
`src/features/computers/contract.ts` defines the fields.

**Software** in the main menu lists the applications of all computers with the versions in use and who has them
(`GET /api/admin/software` and `GET /api/admin/software/installations?key=…`, administrators only). It shows the
last inventory of every computer, including offline ones. Many applications put their version in the name, so the
Hub removes dotted version numbers from names before grouping: `7-Zip 24.09 (x64)` and `7-Zip 25.01 (x64)` are one item.

Applications installed by one user are visible only while that user is signed in. Microsoft Store apps are not included.

Validation: `pnpm test:sync`, `pnpm exec tsc --noEmit`, and `pnpm lint`.
