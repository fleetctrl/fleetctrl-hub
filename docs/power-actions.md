# Restart or shut down a Windows PC

Open **Fleet**, select an online computer, and choose **Restart** or **Shut down**. Only administrators see these controls. Check the computer name before confirming and ask anyone using the PC to save their work.

The client checks for requests every 30 seconds, or right away when its [event stream](device-events.md) is open. **Cancel** is available while the request is waiting. The Hub rejects a cancellation if the PC has already claimed the request. Unclaimed requests expire after five minutes. The Hub allows one active power request per PC.

**Accepted by Windows** means the local Windows command succeeded. Check the last check-in to verify the result. A PC can stop its service before sending a final status. After five minutes without a result the Hub shows that the outcome is unknown. Check the PC before submitting another request.

## Rollout

1. Deploy the Hub with migration `0003_power_tasks`. The Docker deployment migrates on startup. For a manual deployment run `pnpm db:migrate` with the Hub database configured before starting the new API.
2. In the sibling `fleetctrl-client` checkout, choose one patch. For a clean checkout of `ab7fa97`, use the [full client patch](fleetctrl-client-power.patch). If you already applied the earlier power patch that removed RustDesk ID collection, substitute [fleetctrl-client-restore-rustdesk-id.patch](fleetctrl-client-restore-rustdesk-id.patch) in both Git commands below.

   ```sh
   git apply --check ../fleetctrl-hub/docs/fleetctrl-client-power.patch
   git apply ../fleetctrl-hub/docs/fleetctrl-client-power.patch
   go test ./internal/power
   go test internal/utils/rustdesk.go internal/utils/rustdesk_test.go
   ```

3. Use the client's **Build and Release** workflow with a new version, or follow its README to build and package the MSI. For a service-only test build, run `make build-client`. The Windows service account needs the **Shut down the system** right.
4. Install the updated client on a test PC and verify its version and heartbeat in Fleet. Test during a maintenance window before distributing the MSI more widely. Old clients can appear online but ignore both actions. Wait for old RustDesk tasks to finish before upgrading if you still need them.

No changes to the desktop UI, enrollment, server URL, or credentials are required. The patch replaces the RustDesk task loop in `internal/service/service.go` and updates its startup in `cmd/main/main.go`. It keeps RustDesk ID collection in hardware inventory. The client looks for `RustDesk/rustdesk.exe` under `ProgramFiles` and `ProgramFiles(x86)` and runs it with `--get-id`. If RustDesk is missing or the lookup fails, inventory continues without `rustdesk_id`. The Hub retains the last valid ID. Administrators can copy the ID from **Overview → Management** in the computer details. The client no longer accepts password or network configuration tasks.

## Device protocol

The service uses the existing authenticated HTTP client and API base URL. The new `internal/power` package handles requests as follows.

1. Poll `GET /tasks`. Ignore unknown task names and all statuses except `PENDING`. Power actions have no `task_data`.

   ```json
   {"tasks":[{"id":"example","created_at":1780000000000,"status":"PENDING","task":"RESTART"}]}
   ```

2. Claim the task with `PATCH /task/{id}` and `{"status":"IN_PROGRESS"}`. Proceed only after HTTP 200 with `{"status":"ok"}`. A 409 indicates an expired, cancelled or previously claimed task. On failure or an ambiguous response, skip execution.
3. Run only the matching fixed command from the Windows system directory. `RESTART` maps to `shutdown.exe /r /t 0` and `SHUTDOWN` maps to `shutdown.exe /s /t 0`. The patch omits `/f` and uses a zero timeout because [Windows implicitly forces applications to close with a positive timeout](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/shutdown). An application can block shutdown.
4. Report `{"status":"SUCCESS"}` or `{"status":"ERROR","error":"reason"}` to the same PATCH endpoint. Never repeat a power command to recover a missing status report.

The dashboard queues requests with `POST /api/admin/tasks/power` and `{"computerId":"…","taskType":"RESTART"}` or `SHUTDOWN`. It reads the latest request with `GET /api/admin/tasks/power/{computerId}` and cancels a waiting request with `DELETE /api/admin/tasks/power/{taskId}`. The former RustDesk submission endpoint still returns HTTP 410.
