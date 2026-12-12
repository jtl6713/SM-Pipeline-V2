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

# This permit is specific to the interrupted original activation, not an
# authorization to recover arbitrary pending deployments.
ORIGINAL_SUPERVISOR = "0c61c2e64e9dbdc25b75928491341f3c210d5d28"
ORIGINAL_RUNNER = "ef1bf617643a3063d4c8b05988714cfdbe0586be"

def initial_activation_permit(marker, state):
    permit = marker.get("initial_activation_recovery")
    if permit is None:
        return None
    if (not isinstance(permit, dict) or set(permit) != {"prior_supervisor", "source", "nonce", "expires_utc"}
            or permit["prior_supervisor"] != ORIGINAL_SUPERVISOR
            or permit["source"] != ORIGINAL_RUNNER
            or marker.get("initial_runner_commit") != ORIGINAL_RUNNER
            or marker.get("supervisor_commit") == ORIGINAL_SUPERVISOR
            or not re.fullmatch("[0-9a-f]{40}", marker.get("supervisor_commit", ""))
            or not re.fullmatch("[0-9a-f]{64}", marker.get("inventory_digest", ""))
            or type(permit.get("expires_utc")) is not int
            or not re.fullmatch("[0-9a-f]{32}", permit.get("nonce", ""))):
        raise ValueError("invalid original activation recovery permit")
    receipt = Path(state) / "initial-activation-recovery.used"
    def consume():
        # Exclusive creation: an ambiguous/failed launch never retries this
        # permit, including after supervisor restart or power failure.
        remaining = permit["expires_utc"] - time.time()
        if not 0 < remaining <= 600:
            raise ValueError("activation recovery permit expired or invalid")
        with receipt.open("x", encoding="ascii") as out:
            out.write(permit["nonce"] + "\n")
            out.flush()
            os.fsync(out.fileno())
        return True
    used = receipt.exists()
    if used and receipt.read_text(encoding="ascii") != permit["nonce"] + "\n":
        raise ValueError("activation recovery consumption unverified")
    return (used, permit["source"], marker["inventory_digest"], consume)

def main():
    # Provisioner must restrict the state and secret directories to the
    # approved account and admins; no secret is accepted via CLI or environment.
    if not (CONTROL / "active.json").is_file():
        raise RuntimeError("supervisor not activated")
    marker = json.loads((CONTROL / "active.json").read_text(encoding="ascii"))
    secret = (CONTROL / "private" / "control.key").read_text(encoding="ascii").strip()
    if not re.fullmatch("[0-9a-f]{64}", secret):
        raise RuntimeError("invalid supervisor credential")
    adapter = WindowsRunner(BASE)
    state = CONTROL / "private" / "state"
    lifecycle = Lifecycle(adapter, secret, journal=Journal(state / "intent.json"))
    permit = initial_activation_permit(marker, state)
    # Bind the single-instance socket BEFORE any boot or launch mutation.
    with ControlServer(lifecycle) as server:
        if permit is not None and not permit[0]:
            try:
                lifecycle.recover_initial_activation(*permit[1:])
            except Exception as exc:
                lifecycle.state = "uncertain"
                lifecycle.record_failure(exc)
                print("RUNNER_SUPERVISOR_ACTIVATION_RECOVERY=UNCONFIRMED " + json.dumps(lifecycle.last_failure, separators=(",", ":")), flush=True)
        elif lifecycle.state == "stopped" and lifecycle.source:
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
