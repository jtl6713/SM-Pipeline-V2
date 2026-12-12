# Runner supervisor — #3396 implementation boundary

Decision: use a persistent, least-privilege S4U Limited supervisor under the verified Boot Startup principal, rather than a new SCM service running as SYSTEM or a credential-bearing account. Existing S4U startup proves the required local environment. SCM would still require a suitable service identity and a wrapper for the Python venv process. No administrator rights should be added to Ops.

This draft adds isolated native ownership and lifecycle-policy primitives only. It must not be deployed or used to stop the incumbent. In particular, this is not yet a production-ready supervisor.

## Integration gates

- Provision a fixed supervisor entry point, protected code and exact scheduled-task contract; use the existing authorized principal, no generic commands or remote credential entry. Preserve the existing task until cutover. The boot launcher, login fallback, watchdog and deployment must use the same supervisor route, not independently start Runner.
- Use a local-only authenticated command channel (prefer ACL-protected local named pipe; reject remote clients). Bind command authentication to the approved Ops identity, with a separate secret if needed. No arbitrary executable, path, PID, script, or command-line input. Do not expose lifecycle commands through the public tunnel. Serialize calls and bound request size and time.
- Launch exact fixed venv command with pinned port/environment and runtime directory. Assign launcher to private job before first instruction; check actual listener membership and retained handle, single listener, exact verified source manifest and local/public health including Supabase authority. Prove Windows task nesting and log behavior in an isolated S4U fixture before production.
- Implement adapter admission lease using the existing authenticated /admin/workload/smv1-maintenance protocol; verify all six drain counts, not merely HTTP health. Hold fence through source backup, application, verification and rollback. Do not auto-restart after stopped deployment or uncertain state. Persist safe deployment intent/lease across supervisor failure; reconcile orphan without assuming port ownership or killing by PID. Explicitly test lease loss, busy drain, crash recovery and source rollback.
- Protect initial migration of currently healthy unmanaged Session 0 process. It cannot be adopted into the private job. Use a coordinated, independently verified initial owner-authorized stop or planned reboot only after a valid workload fence and maintenance window; retain rollback. Do not create another generic stop task. Avoid reboot until other workstreams agree.
- Existing deployment receipt and source verification stay authoritative. Complete integration and prove a subsequent normal protected non-elevated deployment before watchdog and AME work.

## Outstanding acceptance

Unattended watchdog coordination and fault recovery, AME exact 1080x1920 H.264/AAC actual encode with full decode before login, coordinated reboot and duplicate-free post-login, runbook and acceptance evidence in #3396. CI alone cannot close the issue.

Unexpected supervisor death deliberately does not kill a healthy job. Durable orphan reconciliation is still an implementation requirement, not an accepted autonomous recovery path.
