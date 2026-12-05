"""Read-only integration of #3447 with the existing owner-scoped qualification source.
No status, scheduling, provider or storage writes; no provider admission.
"""
import argparse
import importlib.util
import json
import os
import re
import sys
from pathlib import Path
from urllib.parse import urlencode, urlparse

SCOPE={10916,10920,10942}

def load(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    obj=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(obj)
    return obj

def inspect(q,guard,g,t):
    r=q.one("platform_outputs",{"airtable_record_id":"eq."+t["record_id"]})
    profile=q.one("content_profiles",{"id":"eq."+r["content_profile_id"]},"id,airtable_record_id")
    approved=q.preflight(r,t,profile["airtable_record_id"],q.stamp(q.qualification_clock()))
    q.require(t["output"] in SCOPE and r["platform_output_type"]=="TikTok Slideshow","fixed_scope_changed")
    parent=q.one("content_items",{"id":"eq."+r["content_item_id"]},"id,airtable_record_id")
    q.require(parent["airtable_record_id"]==r["content_item_airtable_id"],"parent_identity_changed")
    def slides():
        return q.request("carousel_slides?"+urlencode({"fields->PO_Output_ID":"cs."+json.dumps([r["output_number"]]),
            "select":"airtable_record_id,current_order,deleted_from_carousel,fields","order":"current_order.asc,airtable_record_id.asc","limit":"12"}))
    def claims():
        return q.request("tiktok_handoff_claims?"+urlencode({"output_record_id":"eq."+t["record_id"],"select":"output_record_id","limit":"2"}))
    q.require(claims()==[],"existing_handoff_claim")
    linked=slides()
    clips=(r.get("selected_assets") or {}).get("selected_clips") or []
    q.require(len(clips)==r["selected_clip_count"] and 2<=len(clips)<=10 and len(linked)==len(clips),"exact_package_count")
    sources=[]
    for c in clips:
        url=c.get("url") or c.get("src")
        fid=c.get("googleDriveFileId") or c.get("google_drive_file_id")
        family=c.get("mediaAssetRecordId") or c.get("media_asset_record_id")
        u=urlparse(str(url))
        q.require(u.scheme=="https" and u.netloc=="media.chicagoshining.com" and not u.query and not u.fragment
                  and u.path.startswith("/studio/previews/item4/") and u.path.endswith(".jpg"),"original_variant_path_unverified")
        q.require(isinstance(fid,str) and re.fullmatch(r"[A-Za-z0-9_-]{15,}",fid) and isinstance(family,str) and re.fullmatch(r"rec[A-Za-z0-9]{14}",family),"original_asset_identity_unverified")
        a=q.one("media_assets",{"airtable_record_id":"eq."+family},"airtable_record_id,active,do_not_use,google_drive_file_id,metadata")
        q.require(q.owned_asset(a,profile["airtable_record_id"]),"source_rights_unverified")
        if a.get("google_drive_file_id")!=fid:
            v=q.one("media_assets",{"google_drive_file_id":"eq."+fid},"airtable_record_id,active,do_not_use,google_drive_file_id,metadata")
            source=c.get("source_asset_id")
            transfer=(v.get("metadata") or {}).get("studio_transfer_id","")
            q.require(q.owned_asset(v,profile["airtable_record_id"]) and c.get("source")=="studio_platform_variant"
                      and c.get("aspect_ratio")=="9:16" and isinstance(source,str) and re.fullmatch(r"[a-f0-9]{18}",source)
                      and transfer.startswith("ITEM4-VARIANT-") and transfer.endswith("-"+source+"-9x16"),"owned_9x16_variant_lineage_unverified")
        q.owner(g,fid,approved)
        raw,mime=g.download_file(fid,timeout=90)
        q.require(str(mime).startswith("image/") and 0<len(raw)<=20*1024*1024,"owned_drive_image_unverified")
        sources.append((q.cdn(url),raw))
    hashes=guard.verify_original_package(r,linked,sources)
    latest=q.one("platform_outputs",{"airtable_record_id":"eq."+t["record_id"]})
    q.require(all(latest.get(k)==r.get(k) for k in q.CAS) and slides()==linked and claims()==[],"canonical_revision_changed")
    return {"output":t["output"],"record_id":t["record_id"],"profile":profile["airtable_record_id"],
            "verified":True,"original_approval_at":approved,"revision":r["updated_at"],"sha256":hashes,
            "linked_count":len(linked),"owner_verified":True,"no_saved_handoff_claim":True,
            "canonical_revision_unchanged":True,"dispatch_authorized":False}

def main(a):
    from dotenv import load_dotenv
    base=Path.cwd()/"Services"/"pipeline-runner"/"service"
    load_dotenv(base/".env",override=False)
    if not os.getenv("PORT","").strip():os.environ["PORT"]="3350"
    sys.path.insert(0,str(base))
    q=load("qualification",a.qualifier)
    guard=load("original_guard",a.guard)
    q.require(os.environ["SUPABASE_URL"].rstrip("/")==q.PROJECT,"wrong_canonical_project")
    from integrations.google_drive import GoogleDriveClient
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    import requests
    q.require(enabled() and not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
    h=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    q.require(h.get("ok") is True and h.get("studio_write_source")==h.get("studio_runner_output_read_source")=="supabase","canonical_runner_unverified")
    manifest=json.loads(Path(a.manifest).read_text())
    q.require(manifest["schema"]=="3096-historical-backlog-inventory-v1" and manifest["owner_authorization_comment"]==7264651050,"owner_scope_invalid")
    targets=[t for t in manifest["targets"] if t["output"] in SCOPE]
    q.require(len(targets)==3 and {t["output"] for t in targets}==SCOPE,"fixed_scope_changed")
    results=[];g=GoogleDriveClient()
    with resource_slot("recovery_media_stage",key="issue3096-restored-tiktok-guard",limit=1,wait_seconds=0):
        for t in targets:
            try:
                q.require(not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
                results.append(inspect(q,guard,g,t))
            except Exception as e:
                results.append({"output":t["output"],"verified":False,"reason":str(e) if isinstance(e,ValueError) and re.fullmatch(r"[a-z_0-9]+",str(e)) else type(e).__name__,"dispatch_authorized":False})
    print("ISSUE3096_RESTORED_TIKTOK_GUARD="+json.dumps({"outcomes":results,"canonical_writes":0,"provider_writes":0,"schedule_writes":0,"storage_writes":0},separators=(",",":")),flush=True)

if __name__=="__main__":
    p=argparse.ArgumentParser()
    for flag in ("qualifier","guard","manifest"):p.add_argument("--"+flag,required=True)
    try:
        main(p.parse_args())
    except Exception as e:
        reason=str(e) if isinstance(e,ValueError) and re.fullmatch(r"[a-z_0-9]+",str(e)) else type(e).__name__
        print("ISSUE3096_RESTORED_TIKTOK_GUARD="+json.dumps({
            "outcomes":[{"output":n,"verified":False,"reason":reason,"dispatch_authorized":False} for n in sorted(SCOPE)],
            "canonical_writes":0,"provider_writes":0,"schedule_writes":0,"storage_writes":0},
            separators=(",",":")),flush=True)
        sys.exit(1)
