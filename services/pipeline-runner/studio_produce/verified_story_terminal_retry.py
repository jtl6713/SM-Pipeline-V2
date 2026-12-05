"""Becky: bounded, same-creative retry of a verified Story renderer failure.

This runs only under the existing durable producer lease. It neither pays for
new narration nor starts a second producer. An exact terminal failure, current
creative and source bytes, canonical voice receipt and full-row CAS are
mandatory. A generic exit code, missing job, approved or published output, or
ambiguous provider history must stay unresolved.
"""
from __future__ import annotations

import hashlib
import io
import json
import re
from datetime import datetime, timezone
from urllib.parse import quote, urlsplit, parse_qs

import requests

from airtable.constants import PLATFORM_OUTPUTS_TABLE
from render.fields import field, field_str, first_linked_id, parse_json_field
from render.studio_revision import render_job_revision_error
from studio_produce import workload_governor as governor

SIGNATURE = "QA-RENDER-TERMINAL-RETRY-v1"
MARKER = "Studio_QA_Terminal_Render_Retry_v1"
JOB = re.compile(r"job-[A-Za-z0-9-]{8,150}")
REC = re.compile(r"rec[A-Za-z0-9]{14}")
SHA = re.compile(r"[a-f0-9]{64}")
ASSET = re.compile(r"https://media\.chicagoshining\.com/studio/previews/[A-Za-z0-9_./-]+\.jpe?g", re.I)
MAX_IMAGE = 8 * 1024 * 1024

class RetryNotProven(RuntimeError):
    pass

def require(condition, reason):
    if not condition:
        raise RetryNotProven(reason)

def classify_terminal_failure(payload, expected_job):
    """Only explicit transient evidence, never a generic render exit code."""
    if not isinstance(payload,dict) or payload.get("jobId") != expected_job:
        return None
    if (payload.get("status") != "failed" or payload.get("childPid")
            or payload.get("holdsRemotionSlot") is True):
        return None
    err=str(payload.get("error") or "")
    logs=payload.get("logs")
    logs=logs if isinstance(logs,list) else []
    # Inspect bounded terminal lines. Do not let command-line flags or normal
    # media preparation warnings certify a transient failure.
    lines=[line for chunk in logs[-40:] if isinstance(chunk,str)
           for line in chunk[-12000:].splitlines()]
    failure_lines=[line for line in lines if re.search(
        r"error|failed|exception|delayrender|timed out|timeout",line,re.I)]
    text=(err+"\n"+"\n".join(failure_lines[-16:])).lower()
    if re.search(r"(?<!\d)(?:403|404)(?!\d)|forbidden|access denied|not found|"
                 r"invalid (?:props|input|data)|unsupported codec|rights|copyright|"
                 r"enospc|out of memory|enomem|disk full|err_blocked_by_orb",text):
        return None
    if re.search(r"econnreset|connection reset by peer|read connection reset",text):
        return "connection_reset"
    if re.search(r"delayrender|delay-render",text) and re.search(
            r"not cleared|never cleared|not been cleared|timed out|timeout",text):
        return "delay_render_timeout"
    # Remotion CLI reports an explicit TimeoutError and elapsed timeout for
    # browser/protocol setup. This is not the generic process exit code.
    if re.search(r"timeouterror",text) and re.search(r"timed out after\s+\d{3,7}\s*ms",text):
        return "browser_timeout"
    return None

def read_json(url):
    with requests.get(url,timeout=(5,15),allow_redirects=False,stream=True) as res:
        require(res.status_code==200,"renderer_evidence_unavailable")
        data=bytearray()
        for chunk in res.iter_content(65536):
            data.extend(chunk)
            require(len(data)<=2*1024*1024,"renderer_evidence_too_large")
    return json.loads(data)

def source_bytes(url):
    require(isinstance(url,str) and ASSET.fullmatch(url) and ".." not in url,"unverified_source_url")
    with requests.get(url,timeout=(5,20),allow_redirects=False,stream=True,
                      headers={"Cache-Control":"no-cache"}) as res:
        require(res.status_code==200 and res.headers.get("Content-Type","").split(";")[0].lower()=="image/jpeg","source_unavailable")
        data=bytearray()
        for chunk in res.iter_content(65536):
            data.extend(chunk)
            require(len(data)<=MAX_IMAGE,"source_size_exceeded")
    return bytes(data)

def verify_single_owned_photo(raw, profile, exact, drive, *, read=source_bytes):
    from PIL import Image
    selected=raw.get("selected_assets") or {}
    clips=selected.get("selected_clips") or []
    render=raw.get("render_clip_list")
    require(isinstance(clips,list) and len(clips)==1 and isinstance(clips[0],dict)
            and isinstance(render,list) and len(render)==1 and isinstance(render[0],dict),
            "source_package_not_single_still")
    a,c=clips[0],render[0]
    frames=raw.get("render_total_frames")
    require(type(frames) is int and 120<=frames<=450
            and selected.get("target_total_frames")==frames
            and c.get("durationFrames")==frames
            and c.get("mediaKind",c.get("media_kind"))=="photo"
            and a.get("mediaKind",a.get("media_kind"))=="photo"
            and a.get("url")==a.get("src")==c.get("url")==c.get("src")
            and a.get("media_asset_record_id")==c.get("mediaAssetRecordId")
            and a.get("google_drive_file_id")==c.get("googleDriveFileId")
            and a.get("asset_name")==c.get("assetName"),"source_manifest_changed")
    ident=a.get("media_asset_record_id")
    require(isinstance(ident,str) and REC.fullmatch(ident),"asset_identity_invalid")
    asset=exact("media_assets",ident)
    metadata=asset.get("metadata") or {}
    require(asset.get("active") is True and asset.get("do_not_use") is False
            and asset.get("asset_status")=="Available"
            and asset.get("asset_name")==a.get("asset_name")
            and asset.get("google_drive_file_id")==a.get("google_drive_file_id")
            and metadata.get("rights_status")=="Owned"
            and metadata.get("content_profile_airtable_id")==profile
            and isinstance(metadata.get("location"),str) and bool(metadata["location"].strip()),
            "source_rights_profile_or_identity_unverified")
    file_id=asset["google_drive_file_id"]
    require(re.fullmatch(r"[A-Za-z0-9_-]{10,100}",file_id),"drive_identity_invalid")
    info=drive.get_file(file_id,fields="id,mimeType,size,trashed")
    require(info.get("id")==file_id and not info.get("trashed")
            and info.get("mimeType")=="image/jpeg" and 0<int(info.get("size",0))<=MAX_IMAGE,
            "source_drive_metadata_unverified")
    original,mime=drive.download_file(file_id,timeout=30)
    require(len(original)==int(info["size"]) and mime.split(";")[0]=="image/jpeg","source_drive_bytes_unverified")
    media=read(c["url"])
    require(media==original,"source_cdn_drive_checksum_mismatch")
    with Image.open(io.BytesIO(media)) as image:
        require(image.format=="JPEG" and image.size==(1080,1920),"source_geometry_unverified")
        image.verify()
    return hashlib.sha256(media).hexdigest()

def verify_render_input_binding(raw,receipt,parent_id,exact,drive):
    """Check the failed props still describe this exact current creative.
    Music is the same selected owned audio, never a replacement.
    """
    from audio.voiceover_duration import probe_audio_duration_bytes
    from audio.speech_activity import probe_max_volume_db
    props=raw.get("remotion_props") or {}
    bag=raw.get("error_messages") or {}
    clips=raw.get("render_clip_list") or []
    actual=props.get("clips") or []
    require(len(clips)==len(actual)==1 and actual[0].get("src")==clips[0].get("src")
            and actual[0].get("durationFrames")==raw.get("render_total_frames")
            and props.get("durationInFrames")==raw.get("render_total_frames"),
            "failed_props_source_revision_changed")
    private="http://127.0.0.1:3350/internal/story-audio/"+parent_id+"/"+receipt["fingerprint"]+"/"+receipt["sha256"]+".mp3"
    require(bag.get("Voiceover_URL")==receipt.get("url")
        and (props.get("voiceover") or {}).get("url")==private,"failed_props_narration_changed")
    music=props.get("music") or {}
    if str(raw.get("studio_effective_background_music_mode") or bag.get("Studio_Effective_Background_Music_Mode") or "").lower()=="yes":
        url=music.get("url")
        require(isinstance(url,str) and url==bag.get("Music_URL") and float(music.get("volume") or 0)>0,"failed_props_music_changed")
        parsed=urlsplit(url)
        ids=parse_qs(parsed.query).get("id") or []
        require(parsed.scheme=="https" and parsed.netloc=="drive.google.com" and parsed.path=="/uc"
            and len(ids)==1 and re.fullmatch(r"[A-Za-z0-9_-]{10,100}",ids[0]),"music_drive_identity_unverified")
        asset_id=bag.get("Selected_Music_Media_Asset_ID")
        require(isinstance(asset_id,str) and REC.fullmatch(asset_id),"music_asset_identity_unverified")
        asset=exact("media_assets",asset_id)
        require(asset.get("google_drive_file_id")==ids[0] and asset.get("active") is True
            and asset.get("do_not_use") is False and asset.get("asset_status")=="Available"
            and asset.get("media_class")=="Audio" and asset.get("asset_role")=="Music"
            and (asset.get("metadata") or {}).get("rights_status")=="Owned","music_asset_unverified")
        info=drive.get_file(ids[0],fields="id,mimeType,size,trashed")
        require(info.get("id")==ids[0] and not info.get("trashed") and str(info.get("mimeType","")).startswith("audio/")
            and 0<int(info.get("size",0))<=16*1024*1024,"music_file_unverified")
        audio,mime=drive.download_file(ids[0],timeout=30)
        duration=probe_audio_duration_bytes(audio)
        peak=probe_max_volume_db(audio)
        require(len(audio)==int(info["size"]) and mime.startswith("audio/") and duration is not None
            and duration>=float(music.get("startFromSeconds") or 0)+raw["render_total_frames"]/30
            and peak is not None and peak>-45,"music_bytes_or_duration_unverified")
        return hashlib.sha256(audio).hexdigest()
    require(not music.get("url") or float(music.get("volume") or 0)==0,"unexpected_background_music")
    return None

def rearm(client,ctx,output,*,get_json=read_json):
    """Return exact CAS receipt or raise a fixed actionable blocker."""
    from supabase_pipeline import studio_write_source,supabase_configured,_rest
    from studio_produce.story_voiceover import (RECEIPT,checked_voice,fingerprint,
        story_seconds,story_text_for_output,needs_story_voiceover)
    from studio_produce.story_generation_claim import verified_cached_provenance
    from p2.elevenlabs_client import resolve_content_voice_id
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    from item4.settings import pipeline_settings

    valid=ctx.get("producer_lease_valid")
    require(governor.enabled() and callable(valid) and valid(),"producer_lease_unverified")
    settings=getattr(client,"_settings",{}) or {}
    require(studio_write_source(settings)=="supabase" and supabase_configured(settings),"canonical_authority_unavailable")
    ident=output.get("id")
    parent=ctx.get("parent") or {}
    require(isinstance(ident,str) and REC.fullmatch(ident)
            and first_linked_id(field(output,"Content_Item"))==parent.get("id")
            and needs_story_voiceover(output) and not render_job_revision_error(output),"current_creative_revision_unverified")
    def exact(table,rid):
        rows=_rest(settings,table+"?airtable_record_id=eq."+quote(str(rid),safe="")+"&select=*&limit=2","GET")
        require(isinstance(rows,list) and len(rows)==1 and rows[0].get("airtable_record_id")==rid,"canonical_identity_unavailable")
        return rows[0]
    raw=exact("platform_outputs",ident)
    bag=raw.get("error_messages") or {}
    require(raw.get("render_status")=="Failed" and raw.get("output_status")=="In Production"
            and raw.get("review_status") in (None,"","Pending Review","Review Sent")
            and raw.get("publish_status")=="Not Ready" and raw.get("do_not_publish") is False
            and raw.get("auto_publish_enabled") in (None,False)
            and not any(raw.get(k) for k in ("test_run_id","publish_hold_reason","studio_scheduled_at",
                "youtube_scheduled_publish_at","published_at","platform_post_url","platform_publish_response",
                "final_file_url","studio_preview_url","publish_asset_url"))
            and not bag.get("SM_Factory_Supabase_Approval_Receipt"),
            "output_not_unapproved_retry_candidate")
    job=raw.get("remotion_job_id") or ""
    require(JOB.fullmatch(job) and job==field_str(output,"Remotion_Job_ID")
            and bag.get("Remotion_Status_URL") in ("https://render.chicagoshining.com/status/"+job,
                "http://127.0.0.1:3333/status/"+job),"exact_renderer_job_unverified")
    require(bag.get("Remotion_Error_Message") and len(str(bag["Remotion_Error_Message"]))<=1500,"failure_receipt_missing")
    status=get_json("http://127.0.0.1:3333/status/"+job)
    require(isinstance(status,dict),"renderer_evidence_invalid")
    if (status.get("jobId")==job and
            (status.get("status") in {"completed","complete","done","rendered"} and status.get("renderUrl")
             or status.get("status") in {"queued","preparing","rendering","processing"})):
        # R5 is the authority for harvesting a completed exact job. Do not
        # reset it just because the canonical render label says Failed.
        return {"route":"harvest_existing"}
    require(MARKER not in bag,"terminal_retry_budget_exhausted")
    failure_kind=classify_terminal_failure(status,job)
    require(failure_kind,"terminal_failure_not_proven_transient")
    receipt=parse_json_field(field(output,RECEIPT)) or {}
    require(isinstance(receipt,dict) and receipt.get("state")=="verified" and receipt.get("provenance_version")==1
            and SHA.fullmatch(str(receipt.get("sha256") or "")),"verified_durable_narration_required")
    parent_raw=exact("content_items",parent["id"])
    require(parent_raw.get("id")==raw.get("content_item_id") and parent_raw.get("content_profile_id")==raw.get("content_profile_id"),
            "parent_profile_changed")
    profile_rows=_rest(settings,"content_profiles?id=eq."+quote(str(raw["content_profile_id"]),safe="")+"&select=id,airtable_record_id&limit=2","GET")
    require(isinstance(profile_rows,list) and len(profile_rows)==1 and profile_rows[0].get("id")==raw["content_profile_id"],"profile_authority_unverified")
    profile=profile_rows[0]["airtable_record_id"]
    cap=story_seconds(output)
    voice=resolve_content_voice_id(parent,client=client)
    text=story_text_for_output(output,parent)
    digest=fingerprint(parent["id"],voice,text,cap)
    require(receipt.get("fingerprint")==digest and receipt.get("text")==text,"narration_revision_changed")
    proof=verified_cached_provenance(client,parent,[receipt],voice_id=voice,text=text,
        frames=round(cap*30),fingerprint=digest,audio_sha256=receipt["sha256"])
    require(proof.get("claim_token")==receipt.get("claim_token"),"narration_claim_unverified")
    key="studio/previews/story-voiceover/"+parent["id"]+"/"+digest+".mp3"
    audio=R2UploadClient(pipeline_settings(client)).read_story_audio(key,receipt["sha256"])
    checked_voice(audio,cap)
    drive=GoogleDriveClient()
    image_sha=verify_single_owned_photo(raw,profile,exact,drive)
    music_sha=verify_render_input_binding(raw,receipt,parent["id"],exact,drive)
    # One budget per output, not one per new renderer job. Full-row CAS keeps
    # concurrently approved or edited packages fenced, including the JSON bag
    # even when legacy sparse writes did not advance updated_at.
    require(valid() and exact("platform_outputs",ident)==raw,"output_or_lease_changed")
    latest=get_json("http://127.0.0.1:3333/status/"+job)
    require(classify_terminal_failure(latest,job)==failure_kind,"renderer_terminal_revision_changed")
    health=get_json("http://127.0.0.1:3333/health")
    require(health.get("ok") is True and all(health.get(k)==0 for k in
        ("remotionActiveRenders","remotionInFlightJobs","remotionQueuedRenders")),"renderer_not_idle")
    require(valid(),"producer_lease_lost")
    revision=hashlib.sha256(json.dumps([raw["selected_assets"],raw["render_clip_list"],
        raw["remotion_props"],receipt["fingerprint"],image_sha,music_sha],sort_keys=True,separators=(",",":")).encode()).hexdigest()
    audit={"signature":SIGNATURE,"output_record_id":ident,"request_record_id":ctx["request_id"],
        "producer_job_id":ctx["job"]["job_id"],"failed_job_id":job,"failure_kind":failure_kind,
        "previous_error":bag["Remotion_Error_Message"],"source_revision_sha256":revision,
        "source_image_sha256":image_sha,"source_music_sha256":music_sha,"narration_sha256":receipt["sha256"],
        "fingerprint":digest,"claim_token":receipt["claim_token"],
        "checked_at":datetime.now(timezone.utc).isoformat(),"paid_synthesis_authorized":False}
    result=_rest(settings,"rpc/studio_qa_story_terminal_retry_v1","POST",{"p_expected":raw,"p_receipt":audit},prefer="return=representation")
    require(isinstance(result,list) and len(result)==1 and result[0].get("id")==raw["id"],"terminal_retry_cas_not_confirmed")
    after=exact("platform_outputs",ident)
    require(after.get("render_status")=="Waiting in Render Queue" and not after.get("remotion_job_id")
        and (after.get("error_messages") or {}).get(MARKER)==audit,"terminal_retry_readback_unverified")
    return audit
