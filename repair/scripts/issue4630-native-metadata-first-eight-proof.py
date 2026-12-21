"""#4630 first eight held native galleries: qualify metadata, no mutations.
Run only under the existing Runner governor from the reviewed protected workflow.
A candidate proposal is not approval, nonpublication proof, or permission to schedule.
"""
import argparse, hashlib, importlib.util, io, json, os, re, sys
from pathlib import Path
from urllib.parse import urlencode, urlparse

TARGETS = [
  {
    "id": "7c52c58b-9bab-4620-989e-c7abb9d1bf10",
    "num": 10356,
    "platform": "Instagram",
    "profile": "3d0d5221-9e53-4513-972c-67b70963a97d"
  },
  {
    "id": "a7cab5b2-a71a-45ce-ba27-9e2073107570",
    "num": 10768,
    "platform": "Facebook",
    "profile": "aa4b857d-e588-46aa-97ba-77cdd3c25dff"
  },
  {
    "id": "bbae45d8-a77e-4d5e-857b-5ac331d014df",
    "num": 10769,
    "platform": "Instagram",
    "profile": "aa4b857d-e588-46aa-97ba-77cdd3c25dff"
  },
  {
    "id": "6821a66b-b560-4a08-a436-0c1fbb9d4bcf",
    "num": 10780,
    "platform": "Instagram",
    "profile": "aa4b857d-e588-46aa-97ba-77cdd3c25dff"
  },
  {
    "id": "ae03ef52-ccdf-4a6a-87d1-cc24118c2544",
    "num": 10782,
    "platform": "Facebook",
    "profile": "aa4b857d-e588-46aa-97ba-77cdd3c25dff"
  },
  {
    "id": "04fe1e0c-4497-4b3f-a1ad-4f33f229c570",
    "num": 10783,
    "platform": "Facebook",
    "profile": "aa4b857d-e588-46aa-97ba-77cdd3c25dff"
  },
  {
    "id": "69173c45-3e9a-469d-92cf-6b249b5595dc",
    "num": 10784,
    "platform": "Instagram",
    "profile": "aa4b857d-e588-46aa-97ba-77cdd3c25dff"
  },
  {
    "id": "3153daed-5428-4ce5-b356-e4b472d68abb",
    "num": 10790,
    "platform": "Instagram",
    "profile": "aa4b857d-e588-46aa-97ba-77cdd3c25dff"
  }
]
# Compact, exact indexed reads: <=8 output rows x2, <=2 profile rows,
# <=32 original and <=32 exact variant asset rows. No slide-table census.
OUTPUT = "id,output_number,airtable_record_id,content_profile_id,platform,platform_output_type,updated_at,output_status,render_status,review_status,publish_status,do_not_publish,auto_publish_enabled,test_run_id,published_at,platform_post_url,publish_hold_reason,selected_clips:selected_assets->selected_clips,source_authority:selected_assets->>authority,render_clip_list,selected_clip_count,image_count,image_output_selected,aspect_ratio,repair_marker:error_messages->SM_False_Changes_Requested_Recovery_2563,approval:error_messages->SM_Factory_Supabase_Approval_Receipt"
ASSET = "airtable_record_id,google_drive_file_id,active,do_not_use,asset_status,media_class,rights_status:metadata->>rights_status,profile:metadata->>content_profile_airtable_id,transfer:metadata->>studio_transfer_id"
TYPE = {"Facebook": "Facebook Photo Set", "Instagram": "Instagram Carousel"}
REC = re.compile(r"rec[A-Za-z0-9]{14}\Z")
DRIVE = re.compile(r"[A-Za-z0-9_-]{10,200}\Z")
MAX_BYTES = 12 * 1024 * 1024
DB_BUDGET = {"calls":0,"rows":0,"decoded_bytes":0}

def need(ok, reason):
    if not ok:
        raise ValueError(reason)

def in_read(q, table, key, values, select, cap):
    values = sorted(set(values))
    if not values:
        return []
    need(len(values) <= cap and all(re.fullmatch(r"[A-Za-z0-9_-]+", v) for v in values), "scope_limit")
    DB_BUDGET['calls']+=1
    need(DB_BUDGET['calls']<=5,"request_budget")
    items = q.request(table + "?" + urlencode({key:"in.("+",".join(values)+")","select":select,"limit":str(cap+1)}))
    need(isinstance(items,list) and len(items)<=cap, "read_budget_or_shape")
    DB_BUDGET["rows"]+=len(items)
    DB_BUDGET["decoded_bytes"]+=len(json.dumps(items,separators=(",",":")).encode())
    need(DB_BUDGET["rows"]<=82 and DB_BUDGET["decoded_bytes"]<=512*1024,"decoded_egress_budget")
    return items

def unique_map(rows, key):
    result = {}
    for row in rows:
        need(row.get(key) and row[key] not in result, "ambiguous_source")
        result[row[key]] = row
    return result

def clip_identity(c):
    return (c.get("url") or c.get("src"),c.get("googleDriveFileId") or c.get("google_drive_file_id"),c.get("mediaAssetRecordId") or c.get("media_asset_record_id"),c.get("order"))

def plan(r, t):
    need(r.get("id")==t["id"] and r.get("output_number")==t["num"] and r.get("platform")==t["platform"] and r.get("content_profile_id")==t["profile"],"identity_changed")
    need(r.get("platform_output_type")==TYPE[t["platform"]] and r.get("render_status")=="Native Photo Route" and r.get("output_status")=="In Production" and not r.get("review_status") and r.get("publish_status")=="Not Ready","lifecycle_changed")
    need(r.get("do_not_publish") is True and r.get("auto_publish_enabled") is False and not any(r.get(k) for k in ("test_run_id","published_at","platform_post_url","publish_hold_reason")),"hold_or_publication_changed")
    marker=r.get("repair_marker") or {}
    need(marker.get("issue")==2563 and marker.get("reason")=="production_media_recovery_required" and marker.get("operation")=="false_human_revision_reclassification" and marker.get("publishing_authorized") is False,"repair_marker_changed")
    need(r.get("image_count") is None and r.get("image_output_selected") is None and r.get("aspect_ratio") in (None,"4:5"),"metadata_changed")
    clips=r.get("selected_clips"); rendered=r.get("render_clip_list")
    need(r.get("source_authority")=="studio_owner_uploaded_exact_source" and r.get("selected_clip_count")==4 and isinstance(clips,list) and isinstance(rendered,list) and len(clips)==len(rendered)==4,"exact_count_or_authority_missing")
    need(REC.fullmatch(str(r.get("airtable_record_id") or "")), "record_id_invalid")
    seen=[set(),set(),set()]
    for i,(c,v) in enumerate(zip(clips, rendered), 1):
        need(isinstance(c,dict) and isinstance(v,dict),"clip_invalid")
        url,fid,family,order=clip_identity(c)
        need(clip_identity(v)==(url,fid,family,i) and order==i and isinstance(fid,str) and DRIVE.fullmatch(fid) and isinstance(family,str) and REC.fullmatch(family),"ordered_manifest_mismatch")
        u=urlparse(str(url))
        need(u.scheme=="https" and u.netloc=="media.chicagoshining.com" and not u.query and not u.fragment and u.path==f"/studio/previews/lettered/{r['airtable_record_id']}/{i-1}.jpg","exact_lettered_url_required")
        need(c.get("aspect_ratio")=="4:5" and v.get("aspect_ratio") in (None,"4:5"),"variant_aspect_unverified")
        for values,value in zip(seen,(url,fid,family)):
            need(value not in values,"duplicate_source_or_url")
            values.add(value)
    return clips

def owned(a, profile):
    return bool(a and a.get("active") is True and a.get("do_not_use") is False and a.get("asset_status")=="Available" and a.get("media_class")=="Image" and a.get("rights_status")=="Owned" and a.get("profile")==profile)

def checked_image(url):
    import requests
    from PIL import Image
    data=bytearray()
    with requests.get(url,stream=True,allow_redirects=False,timeout=(10,15)) as response:
        need(response.status_code==200,"cdn_unavailable")
        for block in response.iter_content(65536):
            data.extend(block)
            need(len(data)<=MAX_BYTES,"cdn_byte_budget")
    with Image.open(io.BytesIO(data)) as im:
        need(im.format=="JPEG" and im.size==(1080,1350),"native_jpeg_geometry_unverified")
        im.verify()
    with Image.open(io.BytesIO(data)) as im:
        im.load()
    return hashlib.sha256(data).hexdigest()

def normalize_runner_port(env):
    if not env.get("PORT", "").strip():
        env["PORT"]="3350"

def selftest():
    for env in ({},{"PORT":""},{"PORT":"   "}):
        normalize_runner_port(env); assert env["PORT"]=="3350"
    env={"PORT":"3370"}; normalize_runner_port(env); assert env["PORT"]=="3370"
    need(len(TARGETS)==8 and len({t["id"] for t in TARGETS})==8,"fixed_scope")
    t=TARGETS[0]; rid="rec12345678901234"
    clips=[{"url":f"https://media.chicagoshining.com/studio/previews/lettered/{rid}/{i-1}.jpg","google_drive_file_id":f"drive_file_{i}","media_asset_record_id":f"rec{i:014d}","order":i,"aspect_ratio":"4:5"} for i in range(1,5)]
    r={"id":t["id"],"output_number":t["num"],"platform":t["platform"],"content_profile_id":t["profile"],"platform_output_type":TYPE[t["platform"]],"airtable_record_id":rid,"render_status":"Native Photo Route","output_status":"In Production","publish_status":"Not Ready","do_not_publish":True,"auto_publish_enabled":False,"selected_clip_count":4,"source_authority":"studio_owner_uploaded_exact_source","selected_clips":clips,"render_clip_list":clips,"repair_marker":{"issue":2563,"reason":"production_media_recovery_required","operation":"false_human_revision_reclassification","publishing_authorized":False}}
    assert plan(r,t)==clips
    for changed in ({**r,"image_count":3},{**r,"do_not_publish":False},{**r,"published_at":"now"},{**r,"render_clip_list":clips[::-1]},{**r,"render_clip_list":[clips[0]]*4},{**r,"repair_marker":{}},{**r,"content_profile_id":"wrong"}):
        try: plan(changed,t)
        except ValueError: pass
        else: raise AssertionError("unsafe_proposal")
    print("ISSUE4630_EXACT_METADATA_SELFTEST=PASS")

def live(q,g,governor):
    outcomes={t["num"]:{"output":t["num"],"metadata_proposal_verified":False} for t in TARGETS}
    ids=[t["id"] for t in TARGETS]
    rows=unique_map(in_read(q,"platform_outputs","id",ids,OUTPUT,8),"id")
    profiles=unique_map(in_read(q,"content_profiles","id",[t["profile"] for t in TARGETS],"id,airtable_record_id",2),"id")
    plans={}
    for t in TARGETS:
        try:
            r=rows[t["id"]]; clips=plan(r,t)
            profile=profiles[t["profile"]]["airtable_record_id"]
            need(REC.fullmatch(profile),"profile_identity_invalid")
            plans[t["num"]]=(r,clips,profile)
        except (ValueError,KeyError) as e:
            outcomes[t["num"]]["reason"]=str(e) if isinstance(e,ValueError) else "exact_source_missing"
    families=unique_map(in_read(q,"media_assets","airtable_record_id",[clip_identity(c)[2] for _,cs,_ in plans.values() for c in cs],ASSET,32),"airtable_record_id")
    # Read variants separately only when the exact original family does not itself own the Drive identity.
    variant_ids=[]
    for _,cs,_ in plans.values():
        for c in cs:
            _,fid,family,_=clip_identity(c)
            if families.get(family,{}).get("google_drive_file_id")!=fid: variant_ids.append(fid)
    variants=unique_map(in_read(q,"media_assets","google_drive_file_id",variant_ids,ASSET,32),"google_drive_file_id")
    total_images=0
    for num,(r,clips,profile) in plans.items():
        try:
            need(not governor.recovery_read_only_active() and not governor.circuit_open(),"governor_unavailable")
            hashes=[]
            for c in clips:
                url,fid,family,_=clip_identity(c)
                a=families.get(family)
                need(owned(a,profile),"source_rights_unverified")
                if a.get("google_drive_file_id")!=fid:
                    v=variants.get(fid)
                    source=c.get("source_asset_id")
                    need(owned(v,profile) and c.get("source")=="studio_platform_variant" and isinstance(source,str) and re.fullmatch(r"[a-f0-9]{18}",source) and str(v.get("transfer") or "").startswith("ITEM4-VARIANT-") and str(v.get("transfer") or "").endswith("-"+source+"-4x5"),"variant_lineage_unverified")
                q.owner(g,fid)
                total_images+=1
                hashes.append(checked_image(url))
            need(len(set(hashes))==4,"duplicate_image_bytes")
            outcomes[num].update(metadata_proposal_verified=True,expected_updated_at=r["updated_at"],proposal={"image_count":4,"image_output_selected":True,"aspect_ratio":"4:5"},ordered_sha256=hashes,prior_approval_receipt_present=bool(r.get("approval")),requires_provider_verification=True)
        except Exception as e:
            outcomes[num]["reason"]=str(e) if isinstance(e,ValueError) else type(e).__name__
    latest=unique_map(in_read(q,"platform_outputs","id",ids,"id,updated_at,do_not_publish,auto_publish_enabled",8),"id")
    for num,(row,_,_) in plans.items():
        post=latest.get(row["id"],{})
        if post.get("updated_at")!=row.get("updated_at") or post.get("do_not_publish") is not True or post.get("auto_publish_enabled") is not False:
            outcomes[num]={"output":num,"metadata_proposal_verified":False,"reason":"canonical_revision_changed"}
    return {"outcomes":list(outcomes.values()),"cdn_images_attempted":total_images,"max_supabase_requests":5,"max_supabase_rows":82,"db_measurement":dict(DB_BUDGET),"canonical_writes":0,"provider_writes":0,"approval_actions":0,"schedule_actions":0,"publishing_authorized":False}

def main(args):
    from dotenv import load_dotenv
    base=Path.cwd()/"Services"/"pipeline-runner"/"service"
    load_dotenv(base/".env",override=False)
    normalize_runner_port(os.environ)
    sys.path.insert(0,str(base))
    spec=importlib.util.spec_from_file_location("qualification",args.qualifier)
    q=importlib.util.module_from_spec(spec);spec.loader.exec_module(q)
    need(os.environ["SUPABASE_URL"].rstrip("/")==q.PROJECT,"wrong_project")
    from integrations.google_drive import GoogleDriveClient
    from studio_produce import workload_governor as governor
    import requests
    need(governor.enabled() and not governor.recovery_read_only_active() and not governor.circuit_open(),"governor_unavailable")
    health=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    need(health.get("ok") is True and health.get("studio_write_source")==health.get("studio_runner_output_read_source")=="supabase","canonical_runner_unverified")
    with governor.resource_slot("recovery_media_stage",key="issue4630-native-metadata-first-eight",limit=1,wait_seconds=0):
        result=live(q,GoogleDriveClient(),governor)
    print("ISSUE4630_NATIVE_METADATA_PROOF="+json.dumps(result,separators=(",",":")),flush=True)

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--self-test",action="store_true")
    p.add_argument("--qualifier")
    a=p.parse_args()
    selftest()
    if not a.self_test: main(a)
