from __future__ import annotations

from typing import Any
import os
import logging

logger = logging.getLogger(__name__)

import requests


class SelectedPhotoRecoveryBlocked(RuntimeError):
    pass


def available_slots_from_health(health: dict[str, Any]) -> int:
    """Strict shared admission observation; never grants launch authority."""
    try:
        if not isinstance(health, dict) or health.get("ok") is not True:
            return 0
        fence = health.get("admissionFence") or {}
        if not isinstance(fence, dict) or fence.get("admissionClosed") is True:
            return 0
        trial = health.get("remotionExecutionCapacity")
        if trial is not None and (not isinstance(trial, dict) or trial.get("enabled") is not False):
            if not isinstance(trial, dict) or trial.get("enabled") is not True or trial.get("version") != 1:
                return 0
            cap, reserved, available = (trial.get(k) for k in ("configured", "reserved", "available"))
            if any(type(v) is not int for v in (cap, reserved, available)):
                return 0
            if not (1 <= cap <= 3 and reserved >= 0 and 0 <= available <= max(0, cap-reserved)):
                return 0
            return available
        # Legacy renderer does not provide end-to-end execution capacity.
        # Keep its old maximum at one; preparing jobs are also occupied.
        counts = [health.get(k, 0) for k in ("remotionActiveRenders", "remotionInFlightJobs", "remotionPreparingJobs", "remotionQueuedRenders")]
        if any(type(v) is not int or v < 0 for v in counts) or "remotionActiveRenders" not in health:
            return 0
        active, in_flight, preparing, queued = counts
        accepted = fence.get("activeAcceptedOperations", 0)
        if type(accepted) is not int or accepted < 0:
            return 0
        return max(0, 1-max(active,in_flight,preparing,queued,accepted))
    except Exception:
        return 0


class RemotionClient:
    def __init__(self, base_url: str) -> None:
        self._base_url = base_url.rstrip("/")

    def get_health(self) -> dict[str, Any]:
        response = requests.get(f"{self._base_url}/health", timeout=10)
        data = response.json() if response.content else {}
        if not response.ok:
            raise RuntimeError(f"Remotion /health failed ({response.status_code}): {data}")
        return data

    def available_slots(self) -> int:
        try:
            return available_slots_from_health(self.get_health())
        except Exception:
            return 0

    def slot_busy(self) -> bool:
        return self.available_slots() == 0

    def post_render(self, payload: dict[str, Any]) -> dict[str, Any]:
        response = requests.post(
            f"{self._base_url}/render",
            json={**payload, "artifactLifecycle": 1},
            headers={"Content-Type": "application/json"},
            timeout=300,
        )
        data = response.json() if response.content else {}
        if not response.ok:
            raise RuntimeError(f"Remotion /render failed ({response.status_code}): {data}")
        if not data.get("statusUrl") or not data.get("jobId"):
            raise RuntimeError(f"Remotion /render did not return jobId/statusUrl: {data}")
        return data

    def selected_photo_admission_ready(self, *, require_recovery: bool = False) -> bool:
        # The canonical production setting names the public tunnel. Only this
        # exact known hostname or the explicit loopback renderer may resolve
        # to the fixed local admission endpoint; never send credentials to it
        # over the public tunnel or to arbitrary configured renderers.
        if self._base_url not in {"http://127.0.0.1:3333", "https://render.chicagoshining.com"}:
            return False
        from quality_agent.housekeeping_config import selected_photo_admission_token
        if not selected_photo_admission_token():
            return False
        try:
            with requests.Session() as session:
                session.trust_env = False
                response = session.get("http://127.0.0.1:3333/health", timeout=10, allow_redirects=False)
                if response.status_code != 200:
                    return False
                health = response.json()
            return (health.get("ok") is True and health.get("selectedPhotoAdmissionV1") is True
                    and (not require_recovery or health.get("selectedPhotoInterruptedRecoveryV1") is True))
        except Exception:
            return False

    def post_selected_photo_render(self, payload: dict[str, Any], claim_id: str, *, expected_job_id: str | None = None) -> dict[str, Any]:
        ready = (self.selected_photo_admission_ready(require_recovery=True)
                 if expected_job_id is not None else self.selected_photo_admission_ready())
        if not ready:
            raise RuntimeError("selected-photo durable renderer admission unavailable")
        import re
        from render.selected_photo_harvest import CLAIM
        if not isinstance(claim_id, str) or not re.fullmatch(CLAIM, claim_id):
            raise RuntimeError("invalid selected-photo renderer claim")
        if expected_job_id is not None and not re.fullmatch(r"job-\d{14}-[a-f0-9]{8}-[a-f0-9]{32}", expected_job_id):
            raise RuntimeError("Invalid expected keyed render job")
        from quality_agent.housekeeping_config import selected_photo_admission_token
        token = selected_photo_admission_token()
        if not token:
            raise RuntimeError("selected-photo renderer admission credential unavailable")
        # Disable environment proxy discovery as well as redirects: the
        # admission credential is valid only at the local renderer.
        with requests.Session() as session:
            session.trust_env = False
            response = session.post(
                "http://127.0.0.1:3333/render",
                json={**payload, "artifactLifecycle": 1},
                headers={"Content-Type": "application/json",
                         "Authorization": "Bearer " + token,
                         "X-Studio-Render-Claim": claim_id,
                         **({"X-Studio-Expected-Job": expected_job_id} if expected_job_id is not None else {})},
                timeout=300, allow_redirects=False,
            )
        if response.status_code != 200:
            if response.status_code == 409:
                try:
                    error = response.json().get("error")
                except (ValueError, AttributeError):
                    error = None
                if error in {"render_recovery_legacy_claim", "render_recovery_subprocess_unverified",
                             "render_recovery_exhausted", "render_recovery_owner_unverified",
                             "render_recovery_cooldown", "render_recovery_expected_job_conflict"}:
                    raise SelectedPhotoRecoveryBlocked(error)
            raise RuntimeError("selected-photo renderer reconciliation unverified")
        data = response.json()
        job_id = data.get("jobId") if isinstance(data, dict) else None
        if (not isinstance(job_id, str)
                or not re.fullmatch(r"job-\d{14}-[a-f0-9]{8}-[a-f0-9]{32}", job_id)
                or (expected_job_id is not None and job_id != expected_job_id)
                or data.get("accepted") is not True
                or data.get("statusUrl") != "http://127.0.0.1:3333/status/" + job_id
                or not re.fullmatch(r"http://127\.0\.0\.1:3333/out/managed-v1-" + re.escape(job_id) + r"-[a-f0-9]{32}\.mp4", str(data.get("renderUrl") or ""))):
            raise RuntimeError("selected-photo renderer receipt unverified")
        return data

    def get_status(self, status_url: str) -> dict[str, Any]:
        response = requests.get(status_url, timeout=300)
        data = response.json() if response.content else {}
        if not response.ok:
            raise RuntimeError(f"Remotion status failed ({response.status_code}): {data}")
        return data

    def download_render(self, render_url: str) -> bytes:
        response = requests.get(render_url, timeout=600)
        if response.status_code == 404 and "render.chicagoshining.com" in render_url:
            local = render_url.replace("https://render.chicagoshining.com", "http://127.0.0.1:3333")
            response = requests.get(local, timeout=600)
        response.raise_for_status()
        return response.content

    def cleanup_job(self, job_id: str, *, filename: str | None = None, release: dict | None = None) -> bool:
        # Ordinary retry/cancel cleanup is never physical deletion authority.
        if not release:
            return False
        def report(reason: str) -> None:
            logger.info("QA_REMOTION_RELEASE_3498 reason=%s deletion_authority=false", reason)
        # The persistent credential is host-local, not a public renderer API key.
        if self._base_url.rstrip("/") != "http://127.0.0.1:3333":
            report("release_nonlocal_renderer")
            return False
        url = f"{self._base_url}/cleanup/{job_id}"
        body = {"filename": filename} if filename else {}
        try:
            health = self.get_health()
            if not (health.get("cleanup") or {}).get("artifactLifecycleV1"):
                report("renderer_capability_missing")
                return False
            token = os.getenv("REMOTION_CLEANUP_TOKEN", "").strip()
            if len(token) < 32:
                report("runner_cleanup_token_missing")
                return False
            body["release"] = release
            response = requests.post(url, json=body, headers={"Authorization": "Bearer " + token},
                                     timeout=120, allow_redirects=False)
            if not response.ok or response.status_code != 200:
                report("release_http_unverified")
                return False
            receipt = response.json()
            if (isinstance(receipt, dict) and receipt.get("ok") is True
                    and receipt.get("jobId") == job_id and receipt.get("retained") is True
                    and receipt.get("reason") == "release_recorded_artifacts_retained"
                    and receipt.get("removed") == []):
                report("durable_release_recorded_retained")
                return True
            else:
                # Only fixed reason categories. Never print raw response,
                # provider ID, URL, credential or render payload.
                reason = receipt.get("reason") if isinstance(receipt, dict) else None
                report("renderer_cleanup_token_unverified" if reason == "cleanup_authorization_unavailable"
                       else "release_not_verified")
        except (requests.RequestException, RuntimeError, ValueError):
            report("release_transport_unavailable")

        return False
