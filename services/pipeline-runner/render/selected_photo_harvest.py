"""Exact local harvesting for canonical keyed selected-photo render claims.

Provider uncertainty must not trigger a different render, remote fallback, or
a terminal database failure. The renderer owns its durable outcome.
"""
from __future__ import annotations

import re
import time
import io

import requests

BASE = "http://127.0.0.1:3333"
JOB = r"job-\d{14}-[a-f0-9]{8}-[a-f0-9]{32}"
CLAIM = r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}"
MAX_BYTES = 1024 * 1024 * 1024


def exact_binding(current, identity, job_id, status_url):
    row = current.get("_selected_photo_output_snapshot")
    if not isinstance(row, dict):
        raise ValueError("Canonical keyed render snapshot missing")
    bag = row.get("error_messages")
    props = row.get("remotion_props")
    if not isinstance(bag, dict) or not isinstance(props, dict):
        raise ValueError("Canonical keyed render receipts missing")
    claim = bag.get("Studio_Selected_Photo_Render_Claim")
    marker = props.get("studio_selected_photo_admission_v1")
    if not isinstance(claim, dict) or not isinstance(marker, dict):
        raise ValueError("Pre-keyed render requires explicit reconciliation")
    claim_id = claim.get("claim_id")
    render_url = bag.get("Render_Server_URL")
    if (not isinstance(job_id, str) or not re.fullmatch(JOB, job_id)
            or row.get("airtable_record_id") != current.get("id")
            or row.get("remotion_job_id") != job_id
            or claim.get("schema") != "studio.selected-photo.render-claim.1"
            or claim.get("state") != "attached" or claim.get("identity") != identity
            or props.get("selected_photo_render_identity") != identity
            or not isinstance(claim_id, str) or not re.fullmatch(CLAIM, claim_id)
            or marker.get("claim_id") != claim_id
            or not isinstance(marker.get("snapshot_sha256"), str)
            or not re.fullmatch(r"[a-f0-9]{64}", marker["snapshot_sha256"])
            or claim.get("job_id") != job_id
            or claim.get("status_url") != status_url
            or bag.get("Remotion_Status_URL") != status_url
            or status_url != BASE + "/status/" + job_id
            or not isinstance(render_url, str)
            or not re.fullmatch(re.escape(BASE + "/out/managed-v1-" + job_id) + r"-[a-f0-9]{32}\.mp4", render_url)):
        raise ValueError("Canonical keyed render binding conflicts")
    return {"job_id": job_id, "status_url": status_url, "render_url": render_url,
            "filename": render_url.rsplit("/", 1)[-1]}


def validate_binding(binding):
    job_id = binding["job_id"]
    filename = binding["filename"]
    if (not isinstance(job_id, str) or not re.fullmatch(JOB, job_id)
            or not isinstance(filename, str)
            or not re.fullmatch(re.escape("managed-v1-" + job_id) + r"-[a-f0-9]{32}\.mp4", filename)
            or binding["status_url"] != BASE + "/status/" + job_id
            or binding["render_url"] != BASE + "/out/" + filename):
        raise ValueError("Unverified local render identity")


def read_status(binding):
    validate_binding(binding)
    with requests.Session() as session:
        session.trust_env = False
        response = session.get(BASE + "/status/" + binding["job_id"],
                               timeout=(5, 60), allow_redirects=False)
        if response.status_code != 200:
            raise RuntimeError("Keyed renderer outcome unavailable")
        data = response.json()
    if (not isinstance(data, dict) or data.get("found") is not True
            or data.get("accepted") is not True or data.get("artifactLifecycle") != 1
            or data.get("jobId") != binding["job_id"]
            or data.get("statusUrl") != binding["status_url"]
            or data.get("renderUrl") != binding["render_url"]
            or data.get("filename") != binding["filename"]
            or data.get("status") not in ("accepted", "preparing", "queued", "rendering", "completed", "failed")):
        raise RuntimeError("Keyed renderer outcome conflicts with canonical claim")
    return data


def read_media(binding):
    validate_binding(binding)
    with requests.Session() as session:
        session.trust_env = False
        with session.get(BASE + "/out/" + binding["filename"], stream=True,
                         headers={"Accept-Encoding": "identity"},
                         timeout=(5, 60), allow_redirects=False) as response:
            if response.status_code != 200:
                raise RuntimeError("Keyed render artifact unavailable")
            size = response.headers.get("Content-Length", "")
            if (not re.fullmatch(r"[1-9][0-9]{0,9}", size)
                    or not 1000 < int(size) <= MAX_BYTES
                    or response.headers.get("Content-Type", "").lower() != "video/mp4"
                    or response.headers.get("Content-Encoding", "identity").lower() != "identity"):
                raise RuntimeError("Keyed render artifact metadata conflicts")
            expected = int(size)
            deadline = time.monotonic() + 900
            data = io.BytesIO()
            for chunk in response.iter_content(chunk_size=1024 * 1024):
                if data.tell() + len(chunk) > expected or time.monotonic() > deadline:
                    raise RuntimeError("Keyed render artifact exceeds bound")
                data.write(chunk)
            if data.tell() != expected:
                raise RuntimeError("Keyed render artifact incomplete")
            return data.getvalue()
