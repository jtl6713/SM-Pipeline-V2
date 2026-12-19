"""Exact #4891 replacement renderer/harvester. No job discovery or polling.

The normal output stays held and untouched until signed independent QA.
This candidate can only consume a staged revision with a committed protected
audio receipt and pinned full render props. One invocation performs one phase;
transport ambiguity is reconciled by the same durable revision and Drive ID.
"""
from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from typing import Callable

from render.isolated_narration_audio_4891 import uuid_ok
from render.selected_photo_harvest import validate_binding

MAX_BYTES = 32 * 1024 * 1024
RECORDS = frozenset(("recnRiEibzoPjGorD", "reclzyAJvjBppnBeQ", "recHsXbr3d6Hf9XBH",
    "recCVgxxVgphRfGED", "recd8QxtBZwt8BI6F", "recyvYL3VEw8h7BIT", "recAmnTDNQLWrGXIQ",
    "recvrFCBp7mEiwP6k", "recjgrQMUF6hq7vQU"))

@dataclass
class RenderOps:
    rpc: Callable
    owned: Callable
    render_ready: Callable
    launch: Callable
    status: Callable
    terminal: Callable
    media: Callable
    probe: Callable
    allocate_drive: Callable
    ensure_drive: Callable
    ensure_preview: Callable


def _result(state, revision, **more):
    return {"status":state, "revision_id":revision, "publishing_authorized":False, **more}


def advance_exact(*, revision, record_id, claim_id, phase, folder_id, ops):
    """One exact launch or harvest. No arbitrary URL, provider fallback or retry loop."""
    if (not uuid_ok(revision) or not uuid_ok(claim_id) or record_id not in RECORDS
            or phase not in ("launch","harvest") or not re.fullmatch(r"[A-Za-z0-9_-]{10,200}",folder_id or "")):
        return _result("deferred",revision,reason="invalid_exact_scope")
    def rpc(name, **body):
        ops.owned()
        return ops.rpc(name,body)
    def receipt():
        row=rpc("studio_4891_render_receipt",p_revision=revision)
        if (not isinstance(row,dict) or row.get("verified") is not True or row.get("revision_id")!=revision
                or row.get("output_record_id")!=record_id or row.get("audio_claim_id")!=claim_id):
            raise RuntimeError("exact_render_receipt_unverified")
        return row
    def advance(state,evidence):
        result=rpc("studio_4891_advance_render",p_revision=revision,p_phase=state,p_evidence=evidence)
        if not isinstance(result,dict) or result.get("accepted") is not True:
            raise RuntimeError("exact_render_transition_unverified")
        row=receipt()
        key={"attached":"binding","artifact_reserved":"reservation","awaiting_qa":"artifact"}[state]
        if row.get(key)!=evidence:
            raise RuntimeError("exact_render_transition_readback_unverified")
        return row
    try:
        if phase=="launch":
            # The first bind requires a verified committed audio receipt. It
            # returns only the immutable body needed for this exact launch.
            bound=rpc("studio_4891_bind_render",p_revision=revision,p_claim=claim_id,p_record=record_id)
            if not isinstance(bound,dict) or bound.get("accepted") is not True or bound.get("revision_id")!=revision:
                return _result("deferred",revision,reason="render_binding_unverified")
            row=receipt()
            if row["state"]!="bound":
                return _result(row["state"],revision,job_id=(row.get("binding") or {}).get("job_id"))
            payload=bound.get("payload")
            if (not isinstance(payload,dict) or payload.get("filename")!=row["filename"]
                    or payload.get("durationInFrames")!=row["frames"] or payload.get("fps")!=row["fps"]):
                raise RuntimeError("immutable_render_payload_unverified")
            ops.owned()
            if not ops.render_ready():
                return _result("deferred",revision,reason="keyed_render_capacity_unavailable")
            ops.owned()
            response=ops.launch(payload,revision)
            binding={"claim_id":revision,"job_id":response["jobId"],"status_url":response["statusUrl"],
                     "render_url":response["renderUrl"],"filename":response["renderUrl"].rsplit("/",1)[-1]}
            validate_binding(binding)
            row=advance("attached",binding)
            return _result(row["state"],revision,job_id=binding["job_id"])
        row=receipt()
        if row["state"] in ("awaiting_qa","technical_verified","creative_verified","completed"):
            return _result(row["state"],revision,job_id=row["binding"]["job_id"])
        if row["state"] not in ("attached","artifact_reserved"):
            return _result("deferred",revision,reason="exact_render_not_attached")
        binding=row["binding"]
        validate_binding(binding)
        ops.owned()
        status=ops.status(binding)
        if status.get("status")!="completed":
            return _result("render_pending" if status.get("status")!="failed" else "render_failed_held",revision,job_id=binding["job_id"])
        ops.owned()
        terminal=ops.terminal(binding,"completed")
        size=terminal["artifact"]["size_bytes"]
        if type(size) is not int or not 1000<size<=MAX_BYTES:
            return _result("deferred",revision,reason="independent_qa_byte_budget_exceeded")
        ops.owned()
        content=ops.media(binding,terminal)
        digest=hashlib.sha256(content).hexdigest()
        if len(content)!=size or digest!=terminal["artifact"]["sha256"]:
            raise RuntimeError("terminal_bytes_conflict")
        ops.owned()
        media_proof=ops.probe(row["media_contract"],content,binding["job_id"])
        if (media_proof.get("contract")!=row["media_contract"] or media_proof.get("sha256")!=digest
                or media_proof.get("size_bytes")!=size or media_proof.get("job_id")!=binding["job_id"]):
            raise RuntimeError("encoded_media_probe_conflict")
        expected={"folder_id":folder_id,"filename":row["filename"],"sha256":digest,"size_bytes":size}
        prior=row.get("reservation")
        if prior is None:
            ops.owned()
            candidate=ops.allocate_drive()
            if not re.fullmatch(r"[A-Za-z0-9_-]{10,200}",candidate or ""):
                raise RuntimeError("reserved_drive_invalid")
            row=advance("artifact_reserved",{**expected,"drive_id":candidate})
        reservation=row["reservation"]
        if any(reservation.get(k)!=v for k,v in expected.items()) or (prior is not None and prior!=reservation):
            raise RuntimeError("immutable_artifact_reservation_conflict")
        ops.owned()
        drive=ops.ensure_drive(folder_id,expected["filename"],content,reserved_id=reservation["drive_id"])
        if drive.get("id")!=reservation["drive_id"]:
            raise RuntimeError("drive_readback_conflict")
        ops.owned()
        key="studio/previews/"+record_id+"/jobs/"+binding["job_id"]+".mp4"
        proof=ops.ensure_preview(key,content)
        if (proof.get("schema")!="studio.r2-render-preview.1" or proof.get("key")!=key
                or proof.get("sha256")!=digest or proof.get("size_bytes")!=size):
            raise RuntimeError("preview_readback_conflict")
        row=advance("awaiting_qa",{"drive_id":reservation["drive_id"],"drive_verified":True,"terminal":terminal,"r2":proof,"media_proof":media_proof})
        return _result(row["state"],revision,job_id=binding["job_id"])
    except Exception:
        # Never leak payloads, provider bodies or secret values. Resumption is
        # explicit and keyed; no new job/Drive ID after ambiguous writes.
        return _result("deferred",revision,reason="exact_render_operation_unconfirmed")


def probe_media(contract, content, job_id):
    """Reuse ordinary R5's exact encoded media probe, with the already-pinned
    compact contract instead of fetching the complete platform row."""
    import tempfile
    from pathlib import Path
    from render.media_quality import _media_probe_slot, _probe_file, validate_probe
    with _media_probe_slot() as bounded:
        with tempfile.TemporaryDirectory(prefix="studio-4891-media-") as td:
            path=Path(td)/"render.mp4"
            path.write_bytes(content)
            meta,peak,mean=_probe_file(path,True,bounded=bounded)
            encoded=validate_probe(contract,meta,peak_db=peak,mean_db=mean)
    return {"version":1,"job_id":job_id,"sha256":hashlib.sha256(content).hexdigest(),"size_bytes":len(content),
            "contract":contract,"encoded":encoded,"proof":"render_input_source_identity_plus_encoded_mix_probe",
            "individual_stems_verified":False}


def governed_exact_render(*, client, settings, revision, record_id, claim_id, phase):
    """Protected host-local adapter, using the same canonical/renderer/Drive/R2 primitives as R4/R5."""
    from supabase_pipeline import _rest, supabase_configured, studio_write_source
    from studio_produce import workload_governor as governor
    from render.remotion_client import RemotionClient
    from render.selected_photo_harvest import read_status, read_terminal_proof, read_media
    from render.settings import get_render_server_url, get_google_drive_folder_id
    from r5.processor import _preview_settings
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    if not supabase_configured(settings) or studio_write_source(settings)!="supabase":
        return _result("deferred",revision,reason="canonical_write_source_unverified")
    if not uuid_ok(revision) or not uuid_ok(claim_id) or record_id not in RECORDS or phase not in ("launch","harvest"):
        return _result("deferred",revision,reason="invalid_exact_scope")
    try:
        with governor.exact_preparation_slot(wait_seconds=0) as owned:
            owned()
            # Resolve trusted existing settings; no provider URL comes from an
            # output, caller, or request body. No fallback to retired archive.
            folder=get_google_drive_folder_id(client)
            renderer=RemotionClient(get_render_server_url(client))
            upload_url,secret,prefix,base=_preview_settings(client)
            if prefix!="studio/previews" or base!="https://media.chicagoshining.com" or not upload_url or not secret:
                return _result("deferred",revision,reason="versioned_preview_settings_unverified")
            drive=GoogleDriveClient()
            storage=R2UploadClient(upload_url=upload_url,upload_secret=secret)
            def rpc(name,body):
                if name not in {"studio_4891_bind_render","studio_4891_render_receipt","studio_4891_advance_render"}:
                    raise RuntimeError("unexpected exact render RPC")
                return _rest(settings,"rpc/"+name,"POST",body,prefer="return=representation")
            def ready():
                return renderer.selected_photo_admission_ready() and renderer.available_slots()>0
            return advance_exact(revision=revision,record_id=record_id,claim_id=claim_id,phase=phase,folder_id=folder,
                ops=RenderOps(rpc,owned,ready,renderer.post_selected_photo_render,read_status,read_terminal_proof,read_media,probe_media,
                    drive.generate_file_id,drive.ensure_reserved_video,storage.ensure_render_preview))
    except Exception:
        return _result("deferred",revision,reason="protected_render_governor_unavailable")


def governed_audio_and_launch(*,client,settings,claim_id,outputs,profile_id,content_item_id,voice_id,narration):
    """Explicit compatible cohort. The one audio reservation feeds each exact
    staged revision; already accepted jobs are never recreated. A later host
    invocation harvests only a named revision, not a broad R5 discovery scan."""
    from render.isolated_narration_runtime_4891 import governed_shared_audio
    if (not isinstance(outputs,list) or not 1<=len(outputs)<=4
            or any(not isinstance(x,dict) or set(x)!={"record_id","revision_id"}
                or x["record_id"] not in RECORDS or not uuid_ok(x["revision_id"]) for x in outputs)
            or len({x["record_id"] for x in outputs})!=len(outputs) or len({x["revision_id"] for x in outputs})!=len(outputs)):
        return {"status":"deferred","reason":"invalid_exact_audio_render_scope","publishing_authorized":False}
    a=governed_shared_audio(settings=settings,claim_id=claim_id,revisions=[x["revision_id"] for x in outputs],
        profile_id=profile_id,content_item_id=content_item_id,voice_id=voice_id,narration=narration)
    if a.get("status")!="audio_committed":
        return {"status":"deferred","audio":a,"publishing_authorized":False}
    return {"status":"audio_committed","claim_id":a["claim_id"],"outputs":[governed_exact_render(client=client,settings=settings,
        revision=x["revision_id"],record_id=x["record_id"],claim_id=a["claim_id"],phase="launch") for x in outputs],"publishing_authorized":False}
