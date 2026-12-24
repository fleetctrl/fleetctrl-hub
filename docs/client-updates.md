# Windows client updates

Apply migrations through `0011_client_wave_resume` before deploying Hub. This keeps the current stable release and starts no rollouts. Existing devices still use `X-Client-Version`, `X-Client-Update` and authenticated MSI downloads. Public version lookup and enrollment always use stable.

## Prepare a signed release

Use the client release workflow with its code signing secrets configured. Verify the publisher of the initial installer independently and establish machine-wide trust for the certificate on pilot computers. The new updater requires a valid Windows Authenticode signature on its own executable and the MSI, signed by the same certificate. An unsigned build or a change of signing certificate requires a separately verified installation. Older clients do not enforce this policy during the first upgrade.

Open **Client versions → Import from GitHub**, select a published release and choose **Import MSI**. Hub queries the 30 most recent public releases of `fleetctrl/fleetctrl-client` on demand. It checks the download size and GitHub digest when available, then stores a local copy. Manual upload also works offline. Use the exact embedded version, for example `2.6.0-rc.1`. A leading `v` is removed. Hub checks the MSI container and limits packages to 256 MiB. Windows checks the signature and staged client version. Importing never activates a release.

## Run a pilot

1. Select the candidate and a static or dynamic pilot group. Start with a small test group. Hub snapshots membership and the enrolled fleet. Only one rollout can run at a time.
2. Keep manual approval for the first deployment. Verify the expected version, fresh inventory, service restarts and device connectivity. **Advance now** bypasses the time and health gates.
3. Optional automatic expansion checks every five minutes. Each wave needs at least 24 hours and 98% of participating computers updated. The first expansion targets approximately a quarter of the snapshot including the pilot, adding at least one remaining PC if available. The final wave includes the rest. New enrollments stay on stable.
4. A reported candidate failure pauses new candidate offers immediately. Already started installations may finish. Review **Computers**, resolve the cause and resume to reset the observation period. An unresolved failure blocks automatic expansion. Older clients report inventory only, so missing installs can hold a wave.
5. Choose **End rollout** and then **Set as stable for all** when ready. That action offers the release fleet-wide immediately. Ending a rollout or selecting an older stable release does not downgrade installed devices. For a faulty build, stop offers and publish a corrected higher version.

Updated clients send authenticated `POST /api/client/status` messages with the advertised ID and status (`downloading`, `installing`, `installed`, `failed`). Failure reports include a short message and the earliest retry time in epoch milliseconds. The Hub derives device identity from the authenticated request. It stores the latest report per release and device. An installed report requires the matching version header after restart. A network outage alone does not trigger a local rollback.

## Automatic updates from GitHub

Automatic updates start disabled. In **Client versions → Automatic updates → Configure**, choose a non-empty pilot group and enable the policy. Verify that pilot devices already trust the release signing certificate. A group containing the entire fleet would offer the update to everyone at once.

The first check runs within five minutes. While there is no active rollout, Hub checks hourly for the highest stable version among the latest 30 published releases. It ignores GitHub pre-releases and version suffixes. It requires a matching GitHub SHA-256 digest even for a previously imported MSI. A mismatch leaves stable unchanged and shows an error on the page.

The same pilot and expansion gates apply to each new release. For automatic updates the final wave has another 24-hour observation period. The same 98% threshold applies to participants in the final wave. Unresolved failures in any wave block promotion to stable. Manual advance is disabled for these rollouts. Click any status count to inspect and filter computers. Offline is a connectivity filter and may overlap installation statuses.

**Pause** holds the rollout until you resume. **Turn off** or **End rollout** stops recurring checks and retires the managed rollout. Neither action uninstalls software. Re-enabling the policy may retry the same release.

## Offline computers

Hub counts a computer in its assigned wave once it sends a heartbeat, inventory or update report during that wave. A successful installation still counts after shutdown. A computer that checks in and then disappears without confirming the update stays in the denominator. Resuming a paused wave restarts the 24-hour observation period and retains participation.

One participant is enough. If no computer in the current wave checks in, automatic expansion waits. Computers that stayed offline remain eligible for the rollout when they reconnect. After promotion they receive the latest stable version on their next check-in. The progress bar shows the full targeted population. The wave summary shows the counts used to decide whether to advance.
