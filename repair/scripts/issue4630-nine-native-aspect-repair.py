"""#4630 nine exact held four-image native galleries: prove existing media, repair only missing typed aspect.
One-shot protected execution, no provider writes, slide mutations, approval, hold release or scheduling.
Preserve exact original creative and all authority/revision fences. Do not admit #10700 or 9:16 #10780/#10783.
"""
import argparse, datetime, hashlib, importlib.util, io, json, os, re, sys, time
from pathlib import Path
from urllib.parse import urlencode, urlparse

TARGETS = [
  {
    "id": "20e952fe-1aba-43af-a3ee-99520ebc094f",
    "num": 10635,
    "platform": "Instagram",
    "profile": "65e9071a-d2fd-4898-88a4-111bf8a3bfb5",
    "reason": "provider_reconciliation_required"
  },
  {
    "id": "86bfe6a0-90a3-427b-9bd5-a67f55296328",
    "num": 10678,
    "platform": "Instagram",
    "profile": "65e9071a-d2fd-4898-88a4-111bf8a3bfb5",
    "reason": "provider_reconciliation_required"
  },
  {
    "id": "f45e2d44-d6b2-4eaf-ba91-d21f11a024f7",
    "num": 10726,
    "platform": "Facebook",
    "profile": "aa4b857d-e588-46aa-97ba-77cdd3c25dff",
    "reason": "provider_preflight_required"
  },
  {
    "id": "f6a36646-3d45-4352-949c-0deb0348cddc",
    "num": 10734,
    "platform": "Instagram",
    "profile": "aa4b857d-e588-46aa-97ba-77cdd3c25dff",
    "reason": "provider_reconciliation_required"
  },
  {
    "id": "c4de52eb-1844-43b9-92cb-7041fb602d6c",
    "num": 10746,
    "platform": "Facebook",
    "profile": "aa4b857d-e588-46aa-97ba-77cdd3c25dff",
    "reason": "provider_preflight_required"
  },
  {
    "id": "f8f79563-4c72-4dcb-b29e-afa6ba4ecf36",
    "num": 10750,
    "platform": "Facebook",
    "profile": "aa4b857d-e588-46aa-97ba-77cdd3c25dff",
    "reason": "provider_preflight_required"
  },
  {
    "id": "eac42a22-6836-40a3-97d5-ff9d0c8f6931",
    "num": 10760,
    "platform": "Facebook",
    "profile": "aa4b857d-e588-46aa-97ba-77cdd3c25dff",
    "reason": "provider_preflight_required"
  },
  {
    "id": "c822e785-4c61-4cc4-b35e-2b21e9845c10",
    "num": 10762,
    "platform": "Instagram",
    "profile": "aa4b857d-e588-46aa-97ba-77cdd3c25dff",
    "reason": "provider_reconciliation_required"
  },
  {
    "id": "3c8603e6-10f2-48ae-9683-0af72dea5ce0",
    "num": 10821,
    "platform": "Instagram",
    "profile": "aa4b857d-e588-46aa-97ba-77cdd3c25dff",
    "reason": "provider_reconciliation_required"
  }
]
# Exact ID reads, bounded to nine outputs, two profiles, 36 families/variants.
OUTPUT = "id,output_number,content_profile_id,platform,platform_output_type,updated_at,output_status,render_status,review_status,publish_status,do_not_publish,auto_publish_enabled,publish_retry_eligible,publish_hold_reason,test_run_id,published_at,platform_post_url,studio_scheduled_at,scheduled_post_date,youtube_scheduled_publish_at,image_count,image_output_selected,aspect_ratio,selected_clip_count,repair_marker:error_messages->SM_False_Changes_Requested_Recovery_2563,lock_owner:error_messages->>Publish_Locked_By,airtable_record_id,selected_clips:selected_assets->selected_clips,source_authority:selected_assets->>authority,selection_aspect:selected_assets->>aspect_ratio,render_clip_list,approval:error_messages->SM_Factory_Supabase_Approval_Receipt,production_approved_at,provider_post:error_messages->>Platform_Post_ID,provider_media:error_messages->>Platform_Media_ID,provider_parent:error_messages->>IG_Carousel_Parent_Container_ID"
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
    need(DB_BUDGET['calls']<=14,"request_budget")
    items = q.request(table + "?" + urlencode({key:"in.("+",".join(values)+")","select":select,"limit":str(cap+1)}))
    need(isinstance(items,list) and len(items)<=cap, "read_budget_or_shape")
    DB_BUDGET["rows"]+=len(items)
    DB_BUDGET["decoded_bytes"]+=len(json.dumps(items,separators=(",",":")).encode())
    need(DB_BUDGET["rows"]<=101 and DB_BUDGET["decoded_bytes"]<=512*1024,"decoded_egress_budget")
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
    need(r.get("do_not_publish") is True and r.get("auto_publish_enabled") is False and not any(r.get(k) for k in ("test_run_id","published_at","platform_post_url","publish_hold_reason","lock_owner","approval","production_approved_at","provider_post","provider_media","provider_parent","studio_scheduled_at","scheduled_post_date","youtube_scheduled_publish_at")),"hold_or_publication_changed")
    marker=r.get("repair_marker") or {}
    need(marker.get("issue")==2563 and marker.get("reason")==t["reason"] and marker.get("operation")=="false_human_revision_reclassification" and marker.get("publishing_authorized") is False,"repair_marker_changed")
    need(r.get("image_count")==4 and r.get("image_output_selected") is True and r.get("aspect_ratio") is None and r.get("selection_aspect")=="4:5","metadata_changed")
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
    need(len(TARGETS)==9 and len({t["id"] for t in TARGETS})==9,"fixed_scope")
    t=TARGETS[0]; rid="rec12345678901234"
    clips=[{"url":f"https://media.chicagoshining.com/studio/previews/lettered/{rid}/{i-1}.jpg","google_drive_file_id":f"drive_file_{i}","media_asset_record_id":f"rec{i:014d}","order":i,"aspect_ratio":"4:5"} for i in range(1,5)]
    r={"id":t["id"],"output_number":t["num"],"platform":t["platform"],"content_profile_id":t["profile"],"platform_output_type":TYPE[t["platform"]],"airtable_record_id":rid,"render_status":"Native Photo Route","output_status":"In Production","publish_status":"Not Ready","do_not_publish":True,"auto_publish_enabled":False,"selected_clip_count":4,"image_count":4,"image_output_selected":True,"selection_aspect":"4:5","source_authority":"studio_owner_uploaded_exact_source","selected_clips":clips,"render_clip_list":clips,"repair_marker":{"issue":2563,"reason":t["reason"],"operation":"false_human_revision_reclassification","publishing_authorized":False}}
    assert plan(r,t)==clips
    for changed in ({**r,"image_count":3},{**r,"do_not_publish":False},{**r,"published_at":"now"},{**r,"render_clip_list":clips[::-1]},{**r,"render_clip_list":[clips[0]]*4},{**r,"repair_marker":{}},{**r,"content_profile_id":"wrong"}):
        try: plan(changed,t)
        except ValueError: pass
        else: raise AssertionError("unsafe_proposal")
    fixture_apply_test(r,t)
    print("ISSUE4630_NINE_ASPECT_SELFTEST=PASS")

def live(q,g,governor):
    started=time.monotonic()
    outcomes={t["num"]:{"output":t["num"],"metadata_proposal_verified":False,"status":"not_attempted"} for t in TARGETS}
    ids=[t["id"] for t in TARGETS]
    rows=unique_map(in_read(q,"platform_outputs","id",ids,OUTPUT,9),"id")
    preliminary={}
    plans={}
    for t in TARGETS:
        try:
            r=rows[t["id"]]; clips=plan(r,t)
            preliminary[t["num"]]=(r,clips,t["profile"])
        except (ValueError,KeyError) as e:
            outcomes[t["num"]]["reason"]=str(e) if isinstance(e,ValueError) else "exact_source_missing"
    profiles=unique_map(in_read(q,"content_profiles","id",[p for _,_,p in preliminary.values()],"id,airtable_record_id",2),"id")
    for num,(r,clips,p) in preliminary.items():
        profile=profiles.get(p,{}).get("airtable_record_id")
        if not isinstance(profile,str) or not REC.fullmatch(profile):
            outcomes[num]["reason"]="profile_identity_invalid"
            continue
        plans[num]=(r,clips,profile)
    families=unique_map(in_read(q,"media_assets","airtable_record_id",[clip_identity(c)[2] for _,cs,_ in plans.values() for c in cs],ASSET,36),"airtable_record_id")
    # Read variants separately only when the exact original family does not itself own the Drive identity.
    variant_ids=[]
    for _,cs,_ in plans.values():
        for c in cs:
            _,fid,family,_=clip_identity(c)
            if families.get(family,{}).get("google_drive_file_id")!=fid: variant_ids.append(fid)
    variants=unique_map(in_read(q,"media_assets","google_drive_file_id",variant_ids,ASSET,36),"google_drive_file_id")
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
            outcomes[num].update(metadata_proposal_verified=True,expected_updated_at=r["updated_at"],proposal={"aspect_ratio":"4:5"},ordered_sha256=hashes,prior_approval_receipt_present=bool(r.get("approval")),requires_provider_verification=True)
        except Exception as e:
            outcomes[num]["reason"]=str(e) if isinstance(e,ValueError) else type(e).__name__
    for num,(r,_,_) in plans.items():
        if not outcomes[num]["metadata_proposal_verified"]:
            outcomes[num]["status"]="safely_skipped"
            continue
        try:
            need(not governor.recovery_read_only_active() and not governor.circuit_open(),"governor_unavailable")
            returned=write_aspect(r)
            need(len(returned)==1 and preserved(r,returned[0]),"patch_return_unverified")
            outcomes[num].update(status="updated_pending_readback",revision=returned[0]["updated_at"])
            print("ISSUE4630_NINE_ASPECT_RETURN="+json.dumps(outcomes[num],separators=(",",":")),flush=True)
        except Exception as e:
            outcomes[num].update(status="write_unconfirmed_stop",reason=str(e) if isinstance(e,ValueError) else type(e).__name__)
            break
    # Read back only attempted mutations instead of reloading unchanged rows.
    attempted=[r["id"] for num,(r,_,_) in plans.items() if outcomes[num]["status"] in ("updated_pending_readback","write_unconfirmed_stop")]
    latest=unique_map(in_read(q,"platform_outputs","id",attempted,OUTPUT,9),"id")
    for num,(row,_,_) in plans.items():
        item=outcomes[num]
        post=latest.get(row["id"],{})
        if item["status"]=="updated_pending_readback":
            item["status"]="verified_metadata_repaired" if post.get("updated_at")==item["revision"] and preserved(row,post) else "readback_unconfirmed"
        elif item["status"]=="write_unconfirmed_stop" and preserved(row,post):
            item["status"]="readback_matches_but_write_ownership_unconfirmed"
    for item in outcomes.values():
        if item["status"]=="not_attempted" and not item["metadata_proposal_verified"]:
            item["status"]="safely_skipped"
    return {"outcomes":list(outcomes.values()),"cdn_images_attempted":total_images,"max_supabase_requests":14,"max_supabase_rows":101,"db_measurement":{**DB_BUDGET,"elapsed_seconds":round(time.monotonic()-started,2)},"provider_writes":0,"approval_actions":0,"schedule_actions":0,"hold_releases":0}

def encode_filter(v):
    if v is None: return "is.null"
    if isinstance(v,bool): return "eq."+str(v).lower()
    return "eq."+str(v)

def guard(r):
    cols=("id","output_number","content_profile_id","platform","platform_output_type","updated_at","output_status","render_status","review_status","publish_status","do_not_publish","auto_publish_enabled","publish_retry_eligible","publish_hold_reason","test_run_id","published_at","platform_post_url","studio_scheduled_at","scheduled_post_date","youtube_scheduled_publish_at","image_count","image_output_selected","aspect_ratio","selected_clip_count","production_approved_at")
    return {k:encode_filter(r.get(k)) for k in cols}

def preserved(before,after):
    return all(before.get(k)==after.get(k) for k in (set(before)|set(after))-{"aspect_ratio","updated_at"}) and after.get("aspect_ratio")=="4:5" and bool(after.get("updated_at")) and before.get("updated_at")!=after.get("updated_at")

def write_aspect(r):
    # This function can only write the single owner-verified missing typed aspect.
    import requests
    need(any(t["id"]==r.get("id") and t["num"]==r.get("output_number") for t in TARGETS) and r.get("aspect_ratio") is None,"patch_scope")
    body={"aspect_ratio":"4:5","updated_at":datetime.datetime.now(datetime.timezone.utc).isoformat()}
    DB_BUDGET["calls"]+=1
    need(DB_BUDGET["calls"]<=13,"request_budget")
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    res=requests.request("PATCH","https://vkwvscgisqsbuwagdvtb.supabase.co/rest/v1/platform_outputs",params={**guard(r),"select":OUTPUT},json=body,headers={"apikey":key,"Authorization":"Bearer "+key,"Prefer":"return=representation"},timeout=15,allow_redirects=False)
    need(res.ok,"patch_result_unconfirmed")
    data=res.json()
    need(isinstance(data,list) and len(data)<=1,"patch_return_shape")
    DB_BUDGET["rows"]+=len(data)
    DB_BUDGET["decoded_bytes"]+=len(json.dumps(data,separators=(",",":")).encode())
    need(DB_BUDGET["rows"]<=101 and DB_BUDGET["decoded_bytes"]<=512*1024,"decoded_egress_budget")
    return data

def fixture_apply_test(r,t):
    from unittest.mock import patch
    from types import SimpleNamespace
    r={**r,"updated_at":"before"}
    assert plan(r,t)
    assert guard(r)["aspect_ratio"]=="is.null" and guard(r)["do_not_publish"]=="eq.true"
    assert preserved(r,{**r,"aspect_ratio":"4:5","updated_at":"after"})
    assert not preserved(r,{**r,"aspect_ratio":"4:5","updated_at":"after","do_not_publish":False})
    assert not preserved(r,{**r,"aspect_ratio":"4:5","updated_at":"after","selected_clips":[]})
    for change in ({"selection_aspect":"9:16"},{"aspect_ratio":"9:16"},{"image_output_selected":False},{"production_approved_at":"now"},{"provider_parent":"123"},{"studio_scheduled_at":"now"},{"approval":{"request_id":"prior"}},{"lock_owner":"other"}):
        try:plan({**r,**change},t)
        except ValueError:pass
        else:raise AssertionError("unsafe_aspect_repair")
    def fake_request(method,url,**kw):
        assert method=="PATCH" and set(kw["json"])=={"aspect_ratio","updated_at"} and kw["params"]["updated_at"]=="eq.before" and kw["params"]["aspect_ratio"]=="is.null" and kw["params"]["do_not_publish"]=="eq.true"
        return SimpleNamespace(ok=True,json=lambda:[{**r,**kw["json"]}])
    with patch.dict(sys.modules,{"requests":SimpleNamespace(request=fake_request)}),patch.dict(os.environ,{"SUPABASE_SERVICE_ROLE_KEY":"fixture"}):
        assert preserved(r,write_aspect(r)[0])
    DB_BUDGET.update(calls=0,rows=0,decoded_bytes=0)
    # Hermetic live control flow: no-change performs one indexed read; eligible writes
    # only after all four byte checks; ambiguous writes stop, never replay.
    import copy
    owner_profile="rec23456789012345"
    family_rows=[{"airtable_record_id":clip_identity(c)[2],"google_drive_file_id":clip_identity(c)[1],"active":True,"do_not_use":False,"asset_status":"Available","media_class":"Image","rights_status":"Owned","profile":owner_profile} for c in r["selected_clips"]]
    gov=SimpleNamespace(recovery_read_only_active=lambda:False,circuit_open=lambda:False)
    for mode in ("idle","success","ambiguous"):
        record=copy.deepcopy(r)
        if mode=="idle": record["aspect_ratio"]="4:5"
        db={r["id"]:record};calls=[];writes=[];checks=[]
        def read(q,table,key,values,select,cap):
            if not values:return []
            calls.append(table)
            if table=="platform_outputs":return [copy.deepcopy(db[v]) for v in values if v in db]
            if table=="content_profiles":return [{"id":t["profile"],"airtable_record_id":owner_profile}]
            if table=="media_assets":return family_rows
            raise AssertionError("unexpected_table")
        def write(row):
            assert len(checks)==4
            writes.append(row["id"])
            if mode=="ambiguous":raise ValueError("patch_result_unconfirmed")
            db[row["id"]].update(aspect_ratio="4:5",updated_at="after")
            return [copy.deepcopy(db[row["id"]])]
        def img(url):
            checks.append(url)
            return hashlib.sha256(url.encode()).hexdigest()
        with patch.dict(globals(),{"in_read":read,"write_aspect":write,"checked_image":img}):
            import contextlib
            with contextlib.redirect_stdout(io.StringIO()): result=live(SimpleNamespace(owner=lambda *a:None),None,gov)
        status=result["outcomes"][0]["status"]
        if mode=="idle":assert calls==["platform_outputs"] and not writes and not checks and status=="safely_skipped"
        elif mode=="success":assert len(writes)==1 and status=="verified_metadata_repaired"
        else:assert len(writes)==1 and status=="write_unconfirmed_stop"
        assert db[r["id"]]["do_not_publish"] is True and db[r["id"]]["auto_publish_enabled"] is False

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
    with governor.resource_slot("recovery_media_stage",key="issue4630-nine-native-aspect-repair",limit=1,wait_seconds=0):
        result=live(q,GoogleDriveClient(),governor)
    print("ISSUE4630_NINE_ASPECT_RECEIPT="+json.dumps(result,separators=(",",":")),flush=True)
    if any(x["status"] not in ("verified_metadata_repaired","safely_skipped") for x in result["outcomes"]): sys.exit(2)

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--self-test",action="store_true")
    p.add_argument("--qualifier")
    a=p.parse_args()
    selftest()
    if not a.self_test: main(a)
