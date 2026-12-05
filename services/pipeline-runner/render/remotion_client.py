from __future__ import annotations

from typing import Any
import os
import logging

logger = logging.getLogger(__name__)

import requests


class RemotionClient:
    def __init__(self, base_url: str) -> None:
        self._base_url = base_url.rstrip("/")

    def get_health(self) -> dict[str, Any]:
        response = requests.get(f"{self._base_url}/health", timeout=10)
        data = response.json() if response.content else {}
        if not response.ok:
            raise RuntimeError(f"Remotion /health failed ({response.status_code}): {data}")
        return data

    def slot_busy(self) -> bool:
        try:
            health = self.get_health()
        except Exception:
            return False
        active = int(health.get("remotionActiveRenders") or 0)
        max_concurrent = max(1, int(health.get("remotionMaxConcurrent") or 1))
        return active >= max_concurrent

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
