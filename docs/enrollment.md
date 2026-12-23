# Enrolling Windows computers

Hub supports two ways to register a computer. Existing installers can keep using enrollment keys.
Browser approval and the following CLI commands require changes in **fleetctrl-client**.
Deploy Hub with the `0001_browser_enrollment` migration before rolling out the updated client.

## Enroll from the dashboard

As an administrator, open **Fleet → Enroll**. The guide offers the active Windows MSI
from **Client versions**, or links to the client releases on GitHub if no MSI is active.

- **Desktop app** opens first. Copy the Hub URL into FleetCtrl on the Windows computer,
  choose **Continue in browser** and approve the computer using its code.
- **CLI with key** lets you generate a single-use key valid for 24 hours. Copy the completed
  command and run it in a new PowerShell window as administrator on the target computer.
  Closing the guide clears the displayed key. You can revoke it from **Enrollment keys**.

## Windows commands

```powershell
# First connection to a self-hosted Hub, with administrator approval
fleetctrl enroll --url "https://fleet.example.com/api"

# With the endpoint already configured
fleetctrl enroll
fleetctrl enroll --key "<enrollment-key>"

# Unattended first connection
fleetctrl enroll --url "https://fleet.example.com/api" --key "<enrollment-key>"
```

With a key, the service can enroll on startup without a user present. Without a key, the CLI
or desktop app opens the Hub enrollment page and shows a code. The administrator can also
open the link on another trusted device. They verify their email and password on the Hub,
plus an authenticator code if their account uses two-factor authentication,
check the PC name and enter the code from the computer.

Verification applies only to that request. It leaves existing dashboard sessions unchanged
and creates no new dashboard session or cookie. Reloading the page requires verification again.
Only device credentials reach the service. Clients that already open `verification_uri`
and poll for approval need no changes for this behavior.

Use HTTPS in production. Keep the existing public `API_URL`, including its `/api` suffix, and
`JWT_SECRET`. The verification link points to `SITE_URL`. The browser must use this origin to
submit a decision. Only accounts with the `administrator` role can review and approve enrollment
or manage enrollment keys. See [Dashboard access](../README.md#dashboard-access) for setup.

## Device HTTP contract

### Enrollment key

Send the existing `POST /api/enroll` with the `enrollment-token` header and JSON
`{"name":"PRAGUE-DESK-01","jkt":"<public-key-thumbprint>"}`. Keep using the existing
`device_id` and DPoP proof for intentional re-enrollment of a known device. Normal restarts
use refresh or recovery. Keys retain their use limits, expiration and revocation behavior.

### Browser approval

1. Prepare one persistent device key. Send `POST /api/enroll/requests` with
   `Content-Type: application/json`, a fresh `DPoP` header and `{"name":"PRAGUE-DESK-01"}`.
   Use the existing ES256 proof helper with HTTP method `POST`, the full public request URL as
   `htu` and an empty access token. Hub derives the thumbprint from the proof.
2. On HTTP 201, save the request ID for retries, show the code and link, and open the link
   in the interactive user's browser. A response looks like this.

   ```json
   {
     "request_id": "1754a68d-ebc3-4f23-a0db-d02641eb813e",
     "verification_uri": "https://fleet.example.com/sign-in/enroll/1754a68d-ebc3-4f23-a0db-d02641eb813e",
     "user_code": "WDJB-MJHT",
     "expires_at": 1800000000000,
     "interval": 5
   }
   ```

3. Every `interval` seconds, send `POST /api/enroll/requests/{request_id}` with an empty body
   and a **new proof** for that exact URL, signed with the same device key. The request expires
   after ten minutes. `expires_at` is a Unix timestamp in milliseconds. Stop polling on cancellation
   or expiry. Back off on network failures and 5xx responses while keeping the same request ID.

| Poll status | Client action |
| --- | --- |
| 202 | Still pending. Wait for the next interval. |
| 201 | Save the enrollment result below and start normal device synchronization. |
| 200 | The first 201 was already issued. Read `device_id` from `{"status":"completed","device_id":"…"}` and call `POST /api/token/recover` with a fresh proof from the same key if credentials were lost. |
| 400 | Invalid request or key already enrolled. Check existing identity before trying again. |
| 401 | Proof missing, invalid or replayed. Check URL, clock and proof generation. |
| 403 | Denied by an administrator or closed after five incorrect code attempts. Stop. |
| 410 | Expired, unknown or bound to another key. Stop and let the user restart enrollment. |

Both key enrollment and the first successful approval poll return HTTP 201 with the same body.

```json
{
  "device_id": "<opaque-id>",
  "tokens": { "access_token": "...", "refresh_token": "...", "expires_in": 900 }
}
```

Hub creates the computer and device session together when the approved device polls. The dashboard
cannot retrieve device tokens. Approval consumes no enrollment key. Expired requests are
ineligible immediately and a job removes them every ten minutes.

## Changes needed in fleetctrl-client

| Location | Work |
| --- | --- |
| `installer/installer.wxs` | Allow interactive and silent installation without a key or endpoint. Remove the mandatory token dialog and launch condition. Keep `SERVER_URL` and `ENROLL_TOKEN` for existing deployments. Install a `fleetctrl.exe` CLI on PATH while keeping the service executable compatible with updates. |
| `internal/manager/manager.go` | Remove the install-time ping and mandatory token checks. Store optional configuration without overwriting an existing identity. Call `SavePendingEnrollToken` only for a supplied key. |
| `cmd/main/main.go` | Add `enroll`, `--url` and `--key`. Relax `install` validation. With no DeviceID, keep the service running, expose enrollment state and accept a local enrollment command. Start IPC before the enrollment loop. Start heartbeat, updater and synchronization only after registration. |
| `internal/auth/auth.go` and `helpers.go` | Split key preparation from sending requests. Reuse the same protected private key across retries. Implement start and poll using `CreateDPoPWithMethod`. Persist DeviceID and refresh token before clearing pending state. Handle missing refresh tokens via recovery. |
| `internal/ipc` and `cmd/ui` | Let the service own enrollment and serialize startup, CLI and UI attempts. The existing pipe allows interactive users. Restrict changes to the endpoint and machine identity to elevated administrators. Let the signed-in desktop app show first-run setup, the computer code, link and outcome. Open the browser from the interactive process. |

Resolve the endpoint from `--url` or the saved `server_url`. Prompt for it if both are missing.
Accept the public Hub origin as shorthand for its `/api` endpoint. Preserve an existing `/api`
suffix. Reject unexpected URL schemes, credentials and redirects. A configured device must never
silently switch Hubs or replace its key. Keep secrets out of logs and offer a hidden prompt or
standard input for keys, since a command-line key can appear in process listings and shell history.

Test offline installation, startup with a saved key, login with and without a local browser,
cancellation, denial, expiry, retry after a lost 201, concurrent CLI and service startup, and
an upgrade preserving the original ID. The Hub side is exercised by
[the HTTP tests](../tests/contract/browser-enrollment.test.ts) and
[the PostgreSQL concurrency tests](../tests/concurrency/races.test.ts).
