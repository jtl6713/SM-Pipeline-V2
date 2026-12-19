"""#4874 fixed-scope replacement through existing local governor and Supabase RPC.
No caller-supplied identities, proof or URLs; no background loop or retries.
Each invocation performs one phase. Ambiguous results require exact readback,
not replay. Existing ordinary producer continuation remains separately governed.
"""
import hashlib
import io
from PIL import Image
from studio_produce import workload_governor as governor
from supabase_pipeline import _rest
from airtable.client import AirtableClient
from airtable.constants import MEDIA_TRANSFER_QUEUE_TABLE
from integrations.google_drive import GoogleDriveClient
from integrations.r2_upload import R2UploadClient
from item4.settings import pipeline_settings

REQUEST = "recaiCRhEnpQKD04a"
ALIAS = "rec4874Bryant0001"
KEY = "ITEM4-VARIANT-fill-crop-v2-recaiCRhEnpQKD04a-394d44116a4f4e16a3-4x5-r4874-bryant-geometry-v1"
REVISION = "r4874-bryant-geometry-v1"
OUTPUT_IDS = frozenset(("06c449ec-c9e2-4054-a3ca-6d15f2aa81ae", "5b44564f-ff7e-4532-b607-3e8f18f0c391"))
INSPECT_PHASES = frozenset(("unreserved", "reserved_pending", "ready_uncommitted", "committed"))
SOURCE = "17fPK4X0lpHLGsA3C8IhczJbOVGBl39-x"
OLD = "1Kuq_1p37KtUJ8dBwZOoS7LMCZhM7tywt"
SHA = "a51f719f7e4a7041d544269ae66fc1934a3d15fe96fe01cdf0cd9f9379518b0f"
MAX_BYTES = 16 * 1024 * 1024
PHASES = frozenset({"reserve", "crop", "preview", "rebind", "inspect"})


def _image(data):
    if not data or len(data) > MAX_BYTES:
        raise ValueError("replacement_bytes_out_of_budget")
    with Image.open(io.BytesIO(data)) as image:
        if image.format != "JPEG" or image.getexif().get(274, 1) != 1:
            raise ValueError("replacement_jpeg_required")
        w, h = image.size
        if w * h > 24_000_000:
            raise ValueError("replacement_pixels_out_of_budget")
        image.load()
    return w, h, hashlib.sha256(data).hexdigest()


def _drive_bytes(drive, ident):
    meta = drive.get_file(ident, fields="id,size,mimeType,trashed")
    if (meta.get("id") != ident or meta.get("trashed") is not False
            or meta.get("mimeType") != "image/jpeg"
            or not 0 < int(meta.get("size") or 0) <= MAX_BYTES):
        raise ValueError("replacement_drive_metadata_unverified")
    data, _ = drive.download_file(ident, timeout=30)
    if len(data) != int(meta["size"]):
        raise ValueError("replacement_drive_size_changed")
    return data


def _preview_bytes(url):
    import requests
    # URL is derived by R2UploadClient and checked against the exact receipt.
    with requests.get(url, stream=True, timeout=(5, 20), allow_redirects=False) as response:
        if response.status_code != 200 or response.headers.get("Content-Type","").split(";")[0] != "image/jpeg":
            raise ValueError("replacement_preview_unverified")
        data = bytearray()
        for part in response.iter_content(65536):
            data.extend(part)
            if len(data) > MAX_BYTES:
                raise ValueError("replacement_preview_out_of_budget")
        return bytes(data)


def _rpc(client, phase, proof=None):
    # Every RPC uses existing DB request governor, timeout, circuit and telemetry.
    result = _rest(client._settings, "rpc/studio_4874_bryant_replacement", "POST",
                   {"p_phase": phase, "p_proof": proof or {}}, prefer="return=representation")
    if (not isinstance(result, dict) or result.get("alias") != ALIAS
            or result.get("transfer_id") != KEY or result.get("revision") != REVISION):
        raise RuntimeError("replacement_transaction_receipt_unverified")
    outputs = result.get("outputs")
    if (not isinstance(outputs, list) or len(outputs) != 2
            or any(not isinstance(x, str) for x in outputs) or set(outputs) != OUTPUT_IDS):
        raise RuntimeError("replacement_transaction_receipt_unverified")
    if phase == "inspect":
        state = result.get("phase")
        if state not in INSPECT_PHASES or result.get("eligible") is not (state != "committed"):
            raise RuntimeError("replacement_inspection_unverified")
    elif result.get("phase") != phase or result.get("applied") is not True:
        raise RuntimeError("replacement_transaction_receipt_unverified")
    return result


def run(phase):
    if phase not in PHASES or not governor.enabled():
        raise governor.AdmissionDeferred("replacement_phase_or_governor_unavailable")
    # Both the ordinary producer/Worker heavy owner and SMV1 drain must be
    # excluded. Fail immediately rather than adding a second production queue.
    with governor.exact_preparation_slot(wait_seconds=0) as owned:
        with governor.resource_slot("smv1_drain", limit=1, wait_seconds=0):
            owned()
            client = AirtableClient()
            if phase == "inspect":
                return _rpc(client, "inspect")
            state = _rpc(client, "inspect")
            if state.get("phase") == "committed":
                # Lost acknowledgment: the two-output readback is terminal,
                # not permission to repeat any media reads or mutation.
                return state
            if state.get("eligible") is not True:
                raise ValueError("replacement_eligibility_unverified")
            if phase == "reserve":
                if state.get("phase") != "unreserved":
                    raise ValueError("replacement_already_reserved_or_unknown")
                drive = GoogleDriveClient()
                w, h, sha = _image(_drive_bytes(drive, SOURCE))
                ow, oh, osh = _image(_drive_bytes(drive, OLD))
                if (w,h,sha,ow,oh,osh) != (720,900,SHA,720,900,SHA):
                    raise ValueError("replacement_original_bytes_changed")
                owned()
                return _rpc(client, "reserve", {"source_drive_id": SOURCE,"old_drive_id": OLD,
                    "source_sha256":sha,"old_sha256":osh,"width":ow,"height":oh,"format":"JPEG","full_decode":True})
            if state.get("alias") != ALIAS or state.get("transfer_id") != KEY:
                raise ValueError("replacement_reservation_required")
            if phase in {"crop","preview"}:
                if state.get("phase") != "reserved_pending":
                    raise ValueError("replacement_not_pending")
                if phase == "crop" and state.get("status") != "Pending":
                    raise ValueError("replacement_crop_not_pending")
                if phase == "preview" and (state.get("status"),state.get("preview_status")) != ("Ready","Pending"):
                    raise ValueError("replacement_preview_not_pending")
                row = client.get_record(MEDIA_TRANSFER_QUEUE_TABLE, ALIAS)
                f = row.get("fields") or {}
                if (row.get("id") != ALIAS or f.get("Transfer_ID") != KEY
                        or f.get("Production_Request_Record_ID") != REQUEST
                        or f.get("Source_Drive_File_ID") != SOURCE or f.get("Aspect_Ratio") != "4:5"
                        or f.get("Transfer_Status") != state.get("status")
                        or (phase == "preview" and f.get("Preview_Status") != "Pending")):
                    raise ValueError("replacement_queue_identity_changed")
                owned()
                from item4.processor import process_queue_row
                return process_queue_row(client,row,bryant_phase=phase)
            if state.get("phase") != "ready_uncommitted" or (state.get("status"),state.get("preview_status")) != ("Ready","Ready"):
                raise ValueError("replacement_not_ready")
            ident = state.get("drive_id")
            if not isinstance(ident,str) or not ident or ident in (SOURCE,OLD):
                raise ValueError("replacement_new_drive_required")
            r2 = R2UploadClient(pipeline_settings(client))
            key = r2.preview_key(REQUEST,KEY,f"-{ident}.jpg")
            url = r2.preview_url(key)
            if state.get("preview_key") != key or state.get("preview_url") != url:
                raise ValueError("replacement_preview_identity_changed")
            drive = GoogleDriveClient()
            w,h,sha = _image(_drive_bytes(drive,ident))
            pw,ph,psha = _image(_preview_bytes(url))
            sw,sh,ssha = _image(_drive_bytes(drive,SOURCE))
            if (sw,sh,ssha)!=(720,900,SHA) or w<1080 or h<1350 or w*5!=h*4 or (w,h,sha)!=(pw,ph,psha) or sha==SHA:
                raise ValueError("replacement_new_geometry_or_lineage_invalid")
            owned()
            receipt = _rpc(client,"rebind",{"source_sha256":ssha,"drive_id":ident,"preview_url":url,
                "width":w,"height":h,"format":"JPEG","full_decode":True,"output_sha256":sha,"preview_sha256":psha})

            committed = _rpc(client, "inspect")
            if committed.get("phase") != "committed":
                raise RuntimeError("replacement_committed_readback_unverified")
            return {"receipt": receipt, "readback": committed}


def admit_media(client, row, phase):
    """Called only inside exact transfer governor slot, before media I/O."""
    from datetime import datetime, timezone
    from item4 import restart_recovery
    f=row.get("fields") or {}
    if (phase not in {"crop","preview"} or row.get("id")!=ALIAS or f.get("Transfer_ID")!=KEY or
        f.get("Production_Request_Record_ID")!=REQUEST or f.get("Source_Drive_File_ID")!=SOURCE or
        f.get("Aspect_Ratio")!="4:5" or f.get("Asset_Kind")!="Platform Variant" or
        (f.get("Transfer_Status"),f.get("Preview_Status"))!= (("Pending","Pending") if phase=="crop" else ("Ready","Pending"))):
        raise governor.AdmissionDeferred("replacement_phase_drift")
    stamp=datetime.now(timezone.utc).isoformat()
    if phase=="crop":
        restart_recovery.register_claim(ALIAS,KEY,stamp)
    receipt=_rpc(client,"admit_"+phase,{"claim_at":stamp,"drive_id":f.get("Drive_File_ID")})
    if receipt.get("claim_at")!=stamp:
        raise governor.AdmissionDeferred("replacement_admission_unverified")
    return stamp
