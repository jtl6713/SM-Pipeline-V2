# Windows unattended startup — #3396

## Verified as of December 2, 2026 (America/Chicago)

- Windows boot 20:03:49; boot verification 20:09:10. Diagnostic session 0. All 14 listed TCP listeners were in session 0 and returned HTTP 200: 3334, 3333, 3011, 3012, 3340, 3341, 3342, 3343, 3350, 3335, 3336, 3360, 3344, 3361. Owner also reported remote Remotion health before signing in. This is boot/HTTP health evidence, not proof of every authenticated provider or production operation.
- Adobe Media Encoder 2027 on-demand launch: PID 38304, session 0. Synthetic four-second watch-folder encoding yielded H.264/AAC, 3,038,669 bytes, duration 4.000000, and full FFmpeg decode success. Filename AME-BOOT-TEST-cbded5314b2d485dbf836fcc91485b70.mp4. Actual 776x1368 versus intended 1080x1920: preset defect still open. No production record or publishing created by this test. This was performed after sign-in with an S4U task, not after a second unattended reboot.
- The existing two paused Runner jobs and half-open database circuit were not manually reset. Cloudflare cron schedules, BIOS settings and auto-login were not changed.

## Installed local configuration (owner evidence)

These are host-local Task Scheduler registrations, not files committed to Git. Existing Windows user, S4U (do not store password), Limited privileges. Never put Windows credentials in Git. Cloudflared remains an automatic system service.

| Task | Trigger | Verified state |
| --- | --- | --- |
| SM-Pipeline Boot Startup | AtStartup; launcher waits for cloudflared (bounded three minutes), then 30 seconds | Ready before successful boot |
| SM-Pipeline Boot Verification | AtStartup delayed five minutes | Successful output as above |
| SM-Pipeline AME Unattended Test | On-demand, existing Adobe executable, IgnoreNew, no execution time limit | Session 0 launch and encode verified |
| SM-Pipeline Local Service Watchdog | Existing interactive task | Unattended expansion not verified |

Boot Startup runs the existing main-branch `deploy/local-services/Start-ChicagoShiningHiddenAll.ps1` from the local source checkout, using explicit paths and no interactive prompts. The existing launcher checks occupied ports; this is not an ownership/health fence. Do not run it simultaneously with another launcher. Keep the original login startup shortcut for rollback until duplicate-free acceptance. Do not overwrite unrelated local checkout modifications.

AME executable: `C:\Program Files\Adobe\Adobe Media Encoder 2027\Adobe Media Encoder.exe`. The proposed permanent trigger is AtStartup delayed two minutes, added to the *existing* AME test task to avoid a second process. Trigger registration/readback and next boot are still unverified. This does not change AME preferences or presets.

## Read-only local operator checks (PowerShell 5.1)

Paste each command separately as one line.

```powershell
Get-ScheduledTask -TaskName 'SM-Pipeline Boot*','SM-Pipeline AME Unattended Test' | Format-Table TaskName,State
```

```powershell
Get-Content 'D:\Content Creation\ChicagoShining Pipeline\boot-verification.txt'
```

```powershell
Get-Process -Name 'Adobe Media Encoder' -ErrorAction SilentlyContinue | Format-Table ProcessName,Id,SessionId
```

```powershell
(Get-ScheduledTask -TaskName 'SM-Pipeline AME Unattended Test').Triggers | Format-List Enabled,Delay,CimClass
```

```powershell
Invoke-RestMethod 'http://127.0.0.1:3344/health' | Format-List
```

The AME Bridge health is not a test of the desktop encoder. Watch-folder layout and intended presets are in `services/ame-bridge/README.md`; its older logged-on-only assumption must not be treated as a prohibition on the specific observed Session 0 launch. Never change active production watch folders while an encode is in progress. For testing, use a unique synthetic source, retain the original outside inbox, verify fresh matching output, dimensions, codecs, duration and full decode. A process or HTTP 200 alone is insufficient.

## Remaining acceptance and rollback

- Confirm the proposed AME startup trigger exists and is enabled; test actual encoding following a controlled reboot before interactive sign-in.
- Correct the Social Standard portrait preset to the documented 1080x1920 configuration and repeat the canary. Keep actual encoding and preset conformity distinct.
- Expand watchdog coverage with least-privilege noninteractive identity, bounded cooldown and restart, per-service health and identity checks, single-instance fencing and regression tests. Prove safe recovery using an isolated test, not forced termination of a live worker.
- Verify authenticated storage and a nonpublishing production/render canary before login; verify no duplicate services after normal login. Keep #3159 outage/anti-surge controls intact.
- During a planned reboot, verify in-flight production/render/encode/publish activity and coordinate concurrent deployments. A prior idle snapshot is not a live admission fence. Cron changes are not part of this runbook.
- Rollback: after checking active work, disable the relevant new boot trigger/task locally rather than deleting credentials or killing active processes. Preserve the original interactive startup shortcut; restore normal desktop AME only after the Session 0 instance is safely idle and stopped. Do not disable cloudflared or alter unrelated tasks. Reverify health and publishing safeguards. No automatic sign-in.

Issue #3396 remains the acceptance ledger; do not declare final completion on health checks alone.

## Fixed least-privilege Runner start migration (reviewed implementation, not host acceptance)

The owner elevated readback established a venv launcher in Session 1 spawning C:\Python314\python.exe. Ops could not read its image/command line or terminate it (Access is denied), even in the same session. Do not treat authenticated drain as executable identity. Do not create elevated PID-only tasks or elevate a script in a writable temporary directory.

The new `deploy/local-services/Runner-LimitedControl.ps1` provisions one **on-demand**, S4U Limited task under the already verified Boot Startup principal. It copies the reviewed fixed launcher into an Administrators/SYSTEM-writable, current-user-read/execute ProgramData folder. The only action is fixed Runner start; no stop, arbitrary command, highest privilege, stored password, recurring trigger or reboot. Existing startup/AME/watchdog tasks remain untouched. Installation is owner-local Administrator only; `-Mode Plan` is read-only. Verify exact approved Git checkout before using `-Mode Install`. Do not start the task independently during deployment.

Once installed, the ordinary authenticated drain/backup/source/health deployment uses this fixed task for restart, even when the initial migration is run elevated by the owner. The stop path requires exact runtime identity and a retained process handle; any missing identity/permissions defers. It does not kill a parent tree or change compatibility registry settings. The task result, newly created Session 0 listener, exact venv ancestry, current user SID and local health must all agree before existing exact version/public health receipt checks. No retry on uncertain launch. If forced elevation compatibility settings are present, stop for explicit owner review.

This is the first migration step. No automatic provisioning or deployment is authorized by this change. After protected CI, coordinate the one owner-local installation and controlled deploy with other active jobs. Verify non-elevated Ops can inspect/control the new instance; prove a subsequent ordinary deploy. Noninteractive watchdog coordination (including deployment lock), exact AME preset and controlled reboot remain separate acceptance steps within #3396. Preserve existing boot/login fallback until duplicate-free acceptance.


## Permanent owned Runner supervisor (#4511) — staged release, not host acceptance

The existing Session 0 Runner is unmanaged by the new supervisor. Do not try another non-elevated cross-session process API, grant broad privileges, adopt the incumbent by PID, or mark the earlier interrupted deployment receipt successful without evidence.

The new supervisor uses the existing limited S4U identity; it directly owns a private Windows Job Object, retains exact child handles, and controls a fixed loopback-only endpoint on 127.0.0.1:3351. A separate random credential and code/activation files are protected by administrator-owned ACLs. The endpoint must never be added to the tunnel or an external proxy. The existing workload governor, exact Git inventory, qualification markers, source receipt, local/public version and Supabase authority are required. Old generic stop/start and watchdog paths refuse to compete after activation.

### Staging and cutover gates

1. Verify the exact reviewed supervisor release commit is on approved origin/main. From that reviewed checkout, run Runner-SupervisorProvision.ps1 with Mode Plan and then Install using the approved commit. These are one-time owner-local Administrator operations; they do not start or stop anything or install a boot trigger. Readback with Mode Check is non-mutating.
2. Coordinate the maintenance window with all current production/deployment workstreams. Prove isolated S4U behavior, local dependency access, port 3351 availability, source identity and workload drain. If the incumbent receipt is stale, use the existing owner-local Confirm-PipelineRunnerLocalReceipt.ps1 interrupted-deployment reconciliation with exact current/prior commits and independently verified inventory digest. It writes a local reconciliation receipt only after full owner identity, source, health and original backup verification; it does not authorize a protected deployment status.
3. Retire the external legacy login START shortcut and disable the legacy interactive watchdog during the window; retain them for rollback. Confirm the Boot Startup task uses the updated guarded repository launcher; inspect the external stock launchers and any other startup entries before proceeding. Never stop the incumbent based on an occupied port or a PID alone. Only the existing approved owner-local exact-identity/retained-handle stop, after positive authenticated workload drain, or an explicitly coordinated maintenance procedure may leave the port empty. The new provisioner deliberately does not perform a stop.
4. Only after those gates, run Runner-SupervisorProvision.ps1 with Mode Activate, Commit equal to the exact approved supervisor release, Source equal to the reconciled installed Runner commit, and both ConfirmMaintenanceWindow and ConfirmLegacyLaunchersFenced. The activation checks both ports empty, disabled interactive watchdog, absence of the legacy startup shortcut, exact source/receipt and staged code/task ACLs. It disables the old fixed start task, adds the supervisor's delayed startup trigger, seeds the verified source journal, writes the protected activation marker, and requests a start. An activation request is not acceptance.
5. From ordinary non-elevated Ops, verify the complete scheduled-task contract and protected code hashes, authenticated supervisor status including retained-child Session 0 evidence, local/public health, exact source identity and Supabase authority. Prove a subsequent normal protected Runner deployment including real drain, owned stop, exact new source receipt and release of the deployment fence.
6. Convert the unattended watchdog and prove bounded recovery without competing with deployments; finish exact portrait AME encode and coordinated reboot acceptance before closing #3396.

### Failure handling

If activation or a deployment becomes uncertain, preserve the current source, active marker, journal, receipts and backups; do not blindly retry a lifecycle mutation or invoke the old launcher. Supervisor death deliberately does not kill a healthy job, and a restarted supervisor refuses to adopt an orphan. Recovery of that exceptional condition still requires a verified reconciliation procedure. For rollback of the one-time migration, coordinate a fresh maintenance window and prove the owned workload is drained and stopped before changing the marker, tasks or legacy startup registrations. Never remove the activation fence while a supervisor-owned or uncertain child is running. Normal deployment rollback remains inside the supervisor lease and verifies restored source and health before completion.

No production activation, watchdog conversion, AME preset acceptance or new reboot result is implied by merging these inert staged changes. Record actual host evidence under #3396.
