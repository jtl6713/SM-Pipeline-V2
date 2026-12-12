"""Fixed local supervisor entry point; not yet provisioned on the production host.

No command-line parameters. Task registration must run this reviewed copy
under the existing limited principal, not SYSTEM or a generic shell.
"""
import json
import os
from pathlib import Path
import re
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))

from control_server import ControlServer
from journal import Journal
from lifecycle import Lifecycle, Refused
from windows_runner import WindowsRunner

BASE = Path(r"D:\Content Creation\ChicagoShining Pipeline")
CONTROL = Path(os.environ["ProgramData"]) / "SM-Pipeline-V2-Runner-Supervisor"

def main():
    # Provisioner must restrict the state and secret directories to the
    # approved account and admins; no secret is accepted via CLI or environment.
    if not (CONTROL / "active.json").is_file():
        raise RuntimeError("supervisor not activated")
    secret = (CONTROL / "private" / "control.key").read_text(encoding="ascii").strip()
    if not re.fullmatch("[0-9a-f]{64}", secret):
        raise RuntimeError("invalid supervisor credential")
    adapter = WindowsRunner(BASE)
    lifecycle = Lifecycle(adapter, secret, journal=Journal(CONTROL / "private" / "state" / "intent.json"))
    # Bind the single-instance socket BEFORE any boot or launch mutation.
    with ControlServer(lifecycle) as server:
        if lifecycle.state == "stopped" and lifecycle.source:
            try:
                lifecycle.boot()
            except Exception:
                lifecycle.state = "uncertain"
                print("RUNNER_SUPERVISOR_BOOT=UNCONFIRMED " + json.dumps(lifecycle.last_failure, separators=(",", ":")), flush=True)
        print("RUNNER_SUPERVISOR_READY=1", flush=True)
        while True:
            server.handle_request()
            prior_failure = lifecycle.last_failure
            try:
                lifecycle.recover()
            except Exception as exc:
                lifecycle.state = "uncertain"
                lifecycle.record_failure(exc)
            if lifecycle.last_failure is not None and lifecycle.last_failure is not prior_failure:
                print("RUNNER_SUPERVISOR_RECOVERY=UNCONFIRMED " + json.dumps(lifecycle.last_failure, separators=(",", ":")), flush=True)
            time.sleep(.05)

if __name__ == "__main__":
    if len(sys.argv) != 1:
        sys.exit("No parameters accepted")
    try:
        main()
    except Exception as exc:
        # No exception messages/tracebacks, which can contain protected paths.
        sys.exit("Supervisor initialization failed; exception=" + type(exc).__name__ + "; no automatic retry")
