# Runner supervisor — #3396 implementation boundary

Decision: use a persistent, least-privilege S4U Limited supervisor under the verified Boot Startup principal, rather than a new SCM service running as SYSTEM or a credential-bearing account. Existing S4U startup proves the required local environment. SCM would still require a suitable service identity and a wrapper for the Python venv process. No administrator rights should be added to Ops.

This draft now adds the native ownership and policy primitives, fixed Windows host adapter, independent Git-tree source verification, durable intent journal, bounded authenticated local transport, and protected deployment client/integration. It must not yet be deployed or used to stop the incumbent: host provisioning, activation fencing, isolated S4U acceptance and initial migration are outstanding.

## Integration gates

- Provision a fixed supervisor entry point, protected code and exact scheduled-task contract; use the existing authorized principal, no generic commands or remote credential entry. Preserve the existing task until cutover. The boot launcher, login fallback, watchdog and deployment must use the same supervisor route, not independently start Runner.
- Use the implemented local-only HTTP channel at 127.0.0.1:3351 with exclusive bind, a separate random credential under a restricted ACL, no proxy or redirects, no forwarding headers and no public route. Validate port availability and protect the credential for the approved Ops/task identity during provisioning. No arbitrary executable, path, PID, script, or command-line input. Do not expose lifecycle commands through the public tunnel. Serialize calls and bound request size and time.
- Launch exact fixed venv command with pinned port/environment and runtime directory. Assign launcher to private job before first instruction; check actual listener membership and retained handle, single listener, exact verified source manifest and local/public health including Supabase authority. Prove Windows task nesting and log behavior in an isolated S4U fixture before production.
- The adapter implements the existing authenticated /admin/workload/smv1-maintenance protocol and verifies active_jobs and all nine resource counters, not merely HTTP health. Host acceptance must demonstrate admission lease duration and release across actual restart/rollback. Hold fence through source backup, application, verification and rollback. Do not auto-restart after stopped deployment or uncertain state. The durable journal records pending deployment intent before mutations and prevents boot/recovery after interrupted deployment; it intentionally refuses live orphans. Automated safe orphan reconciliation remains outstanding; do not assume port ownership or kill by PID. Explicitly test lease loss, busy drain, crash recovery and source rollback.
- Protect initial migration of currently healthy unmanaged Session 0 process. It cannot be adopted into the private job. Use a coordinated, independently verified initial owner-authorized stop or planned reboot only after a valid workload fence and maintenance window; retain rollback. Do not create another generic stop task. Avoid reboot until other workstreams agree.
- Existing deployment receipt and source verification stay authoritative. Complete integration and prove a subsequent normal protected non-elevated deployment before watchdog and AME work.

## Outstanding acceptance

Unattended watchdog coordination and fault recovery, AME exact 1080x1920 H.264/AAC actual encode with full decode before login, coordinated reboot and duplicate-free post-login, runbook and acceptance evidence in #3396. CI alone cannot close the issue.

Unexpected supervisor death deliberately does not kill a healthy job. Durable orphan reconciliation is still an implementation requirement, not an accepted autonomous recovery path.

## Integrated deployment path (draft)

When the named supervisor task exists, Deploy-SMService refuses any legacy fallback, requires running S4U Limited status and exact prior receipt, acquires a serialized supervisor lease, delegates drain/stop/start, and releases the lease only after the exact new receipt and local/public authority are verified. Rollback must prove stop before restoring source. Lost responses leave durable intent pending; no blind retry. Before host activation, verify the registered task's full executable/arguments/identity/ACL contract and prevent old boot/login/watchdog launch paths from racing this flow. The currently installed source differs from its prior receipt; reconcile this through a genuine protected migration, not a synthetic success receipt.


## Public health and interrupted startup reconciliation

Read-only diagnostic #4514 (run 48952227325) reproduced Cloudflare error 1010
(browser_signature_banned) for default Python urllib on the Runner host.
The designated service client ChicagoShining-Runner-Health/1.0 returned HTTP 200
and passed the full Supabase authority/version/protocol predicate from that same
host. The supervisor sends this explicit User-Agent only on the canonical
public GET /health. No browser impersonation, policy exception, credential
forwarding, redirect, proxy or fallback is introduced.

The authenticated status response reports only sanitized failure stage,
exception class, optional numeric OS error and allowlisted health results.
Use these diagnostics rather than printing exception text, secrets or responses.

For the reviewed supervisor version that implements reconcile-startup, an
operator may use the protected PowerShell client after verifying the registered
task and approved immutable code:

    . ./Runner-SupervisorControl.ps1
    Invoke-RunnerSupervisorControl -Operation status
    Invoke-RunnerSupervisorControl -Operation reconcile-startup

This fixed RPC accepts no source, PID or lease argument. It is only valid in
the **same supervisor instance** that persisted a boot intent and retained
the native job/listener handles, with uncertain state and no deployment lease.
It checks the exact pending journal, retained ownership, strict local/public
health, source and receipt, and Session 0 evidence before committing the
existing boot intent. It does not stop/start/adopt a child, acquire/release
external maintenance or reset an interrupted deployment. A fresh supervisor
with pending intent or an orphan listener must refuse reconciliation.

The already-running pre-correction supervisor does not have this RPC.
Do not replace its code in memory or on disk, stop the task, restart the
host, alter the journal or release the maintenance lease just to install
this change. Coordinate a reviewed, protected upgrade and recovery procedure
for that incumbent separately; its existing process tree remains untouched.
The hosted S4U fixture proves regression behavior only, not production
acceptance. Live protected deploy, unattended startup, watchdog, companion,
AME and coordinated reboot still require end-to-end evidence.

## Exact original activation recovery

The Dec 12 installed pre-correction supervisor is immutable to Ops, is
uncertain and has a pending original startup intent. Its fixed control RPC
cannot begin a deployment. The owner-local Administrator recovery script
`Recover-RunnerSupervisorActivation.ps1` is scoped only to original
supervisor 0c61c2e6 and Runner ef1bf617 on JOE-GAMING. It is not another
deployment path or elevated remote service.

After the exact approved main revision and existing protected task/ACLs,
original receipt, pending intent, listener/launcher/supervisor identity,
legacy launcher fencing, and no active Ops job are verified, it acquires
only its own existing maintenance lease. It waits for all workload counters
and the independent renderer to drain, rechecks source and process identity,
and retains the exact process handles. It stops the drained listener, waits
for its launcher, then stops the original supervisor and disables its
scheduled task before replacing protected code and marker with backups.
No PID adoption, arbitrary stop, journal reset, gate deletion or
Cloudflare change is performed. An incomplete mutation must not be retried
automatically.

The replacement supervisor alone consumes a short-lived, protected
original-activation permit before a single owned boot. It proves exact
receipt and inventory digest, empty port, exact pending source, then runs
the normal owned boot and commits the intent only after strict local/public
health. The one-time consumption receipt prevents a replay after a failed
launch or later pending deployment. The local script removes the consumed
permit from the activation marker only after the live owned Session 0 tree,
source, receipt, journal and maintenance readback pass. It releases only its
own token. If the operation is uncertain after a stop, do not restart,
reset the journal or release another owner's token.

This is a one-time owner-local protected maintenance operation because
the existing Ops account cannot modify Administrator-owned supervisor
files. Subsequent ordinary Runner deployments use the existing non-elevated
protected Ops path. The isolated fixtures do not certify the live recovery,
AME, watchdog, reboot or downstream production acceptance.
