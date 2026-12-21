"""#4630 protected one-shot legacy native manifest reconstruction.
Only the historical six original linked slide packages, 20 exact slide UUIDs.
No unindexed linked-slide scans: one canonical manifest must already attest the source/order.
Known slide evidence is not proof of complete live linked inventory or publication readiness.
Existing source/order/approval/holds unchanged. Never publish, schedule, release hold or create a slide.
"""
import argparse, datetime, hashlib, importlib.util, io, json, os, re, sys, time
from pathlib import Path
from urllib.parse import urlencode, urlparse

TARGETS = [
  {
    "id": "d52f1fc4-6820-4a78-80f5-947854a1ef48",
    "num": 5438,
    "platform": "Facebook",
    "profile": "3d0d5221-9e53-4513-972c-67b70963a97d",
    "reason": "provider_reconciliation_required",
    "slides": [
      {
        "id": "4d34c1a8-a9f2-4773-876f-747a1c60d1f6",
        "url": "https://media.chicagoshining.com/studio/previews/lettered/recHYseZNYeA81aWC/0.jpg",
        "order": 1
      },
      {
        "id": "0edd4496-e76f-4312-bbc4-bc17e3ea7347",
        "url": "https://media.chicagoshining.com/studio/previews/lettered/recHYseZNYeA81aWC/1.jpg",
        "order": 2
      },
      {
        "id": "51c5b79d-e893-4881-bae9-02488201fcab",
        "url": "https://media.chicagoshining.com/studio/previews/lettered/recHYseZNYeA81aWC/2.jpg",
        "order": 3
      },
      {
        "id": "13c94ce3-e31d-4652-bd3b-df7276e06b8a",
        "url": "https://media.chicagoshining.com/studio/previews/lettered/recHYseZNYeA81aWC/3.jpg",
        "order": 4
      }
    ]
  },
  {
    "id": "cf782f22-3ef6-48ea-bd2c-3d3eb96248a8",
    "num": 9314,
    "platform": "Facebook",
    "profile": "63c2e81b-0cd1-423d-a033-11366e69bdee",
    "reason": "provider_reconciliation_required",
    "slides": [
      {
        "id": "a708c636-e132-423b-a287-06a1e56195f7",
        "url": "https://media.chicagoshining.com/studio/previews/lettered/recZmhAFzWxkb1joh/0.jpg",
        "order": 1
      },
      {
        "id": "c5eeda21-e7f5-4fc0-8b68-a11be85e9558",
        "url": "https://media.chicagoshining.com/studio/previews/lettered/recZmhAFzWxkb1joh/1.jpg",
        "order": 2
      },
      {
        "id": "54e73420-db40-40b3-b66c-8787f55d989e",
        "url": "https://media.chicagoshining.com/studio/previews/lettered/recZmhAFzWxkb1joh/2.jpg",
        "order": 3
      },
      {
        "id": "6ea25d21-8cf1-435d-8700-c0fcaf82b7af",
        "url": "https://media.chicagoshining.com/studio/previews/lettered/recZmhAFzWxkb1joh/3.jpg",
        "order": 4
      }
    ]
  },
  {
    "id": "a2ed4467-4548-4ef0-8f04-658e7e6a01bc",
    "num": 9319,
    "platform": "Facebook",
    "profile": "63c2e81b-0cd1-423d-a033-11366e69bdee",
    "reason": "provider_reconciliation_required",
    "slides": [
      {
        "id": "33cfb93d-43c6-44c9-bb89-e67e0cae408a",
        "url": "https://media.chicagoshining.com/studio/previews/lettered/recimNDwPenHpsdAX/0.jpg",
        "order": 1
      },
      {
        "id": "202d17af-8d9c-46f4-b978-e5028926d17a",
        "url": "https://media.chicagoshining.com/studio/previews/lettered/recimNDwPenHpsdAX/1.jpg",
        "order": 2
      },
      {
        "id": "612fc629-7ab9-4c53-9fa4-e8e0b6fc6425",
        "url": "https://media.chicagoshining.com/studio/previews/lettered/recimNDwPenHpsdAX/2.jpg",
        "order": 3
      },
      {
        "id": "daff644b-2a70-4476-8fe8-16b9175df0e3",
        "url": "https://media.chicagoshining.com/studio/previews/lettered/recimNDwPenHpsdAX/3.jpg",
        "order": 4
      }
    ]
  },
  {
    "id": "0c59d9bd-76ed-4073-9f51-b5ce7aadf0d4",
    "num": 9400,
    "platform": "Instagram",
    "profile": "63c2e81b-0cd1-423d-a033-11366e69bdee",
    "reason": "provider_reconciliation_required",
    "slides": [
      {
        "id": "f2a0737d-7aba-4893-958d-e02669fbaff0",
        "url": "https://media.chicagoshining.com/studio/previews/lettered/recckxlmG8R3BkLGE/0.jpg",
        "order": 1
      },
      {
        "id": "b9980f8e-858a-4795-bf52-f74fe7c04679",
        "url": "https://media.chicagoshining.com/studio/previews/lettered/recckxlmG8R3BkLGE/1.jpg",
        "order": 2
      }
    ]
  },
  {
    "id": "90d7b4ec-17cf-440b-9ece-e0ceae88e6ca",
    "num": 9401,
    "platform": "Facebook",
    "profile": "63c2e81b-0cd1-423d-a033-11366e69bdee",
    "reason": "provider_reconciliation_required",
    "slides": [
      {
        "id": "ea094875-fee5-496e-ba05-f30f0ec826f2",
        "url": "https://media.chicagoshining.com/studio/previews/lettered/recDytuTgIUVlHEiK/0.jpg",
        "order": 1
      },
      {
        "id": "01d123d9-73cb-4c53-ab8f-08818f8c91cf",
        "url": "https://media.chicagoshining.com/studio/previews/lettered/recDytuTgIUVlHEiK/1.jpg",
        "order": 2
      }
    ]
  },
  {
    "id": "8ffd66ba-df6b-4b8b-9f61-038edce94f37",
    "num": 9789,
    "platform": "Facebook",
    "profile": "63c2e81b-0cd1-423d-a033-11366e69bdee",
    "reason": "provider_reconciliation_required",
    "slides": [
      {
        "id": "2c23d8bf-38b3-4c4f-9310-383c92e00fe3",
        "url": "https://media.chicagoshining.com/studio/previews/lettered/recaccJdPpsw9tBiP/0.jpg",
        "order": 1
      },
      {
        "id": "152014ba-0b7d-4b9c-a53e-a5382b300fb9",
        "url": "https://media.chicagoshining.com/studio/previews/lettered/recaccJdPpsw9tBiP/1.jpg",
        "order": 2
      },
      {
        "id": "4b5fe375-08df-4b0f-9ad4-c98669244637",
        "url": "https://media.chicagoshining.com/studio/previews/lettered/recaccJdPpsw9tBiP/2.jpg",
        "order": 3
      },
      {
        "id": "c1b6751a-e0fc-47b9-900d-a578d54ae3fc",
        "url": "https://media.chicagoshining.com/studio/previews/lettered/recaccJdPpsw9tBiP/3.jpg",
        "order": 4
      }
    ]
  }
]
TYPE={"Facebook":"Facebook Photo Set","Instagram":"Instagram Carousel"}
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
REC=re.compile(r"rec[A-Za-z0-9]{14}\Z")
DRIVE=re.compile(r"[A-Za-z0-9_-]{15,200}\Z")
OUTPUT="id,airtable_record_id,output_number,content_profile_id,platform,platform_output_type,output_status,render_status,review_status,publish_status,do_not_publish,auto_publish_enabled,publish_retry_eligible,publish_hold_reason,test_run_id,production_approved_at,published_at,platform_post_url,studio_scheduled_at,scheduled_post_date,youtube_scheduled_publish_at,updated_at,image_count,image_output_selected,aspect_ratio,selected_clip_count,selected_assets,render_clip_list,studio_preview_url,thumbnail_url,repair_marker:error_messages->SM_False_Changes_Requested_Recovery_2563,lock_owner:error_messages->>Publish_Locked_By,locked_at:error_messages->>Publish_Locked_At,post_id:error_messages->>Platform_Post_ID,media_id:error_messages->>Platform_Media_ID,provider_parent:error_messages->>IG_Carousel_Parent_Container_ID,prior_approval:error_messages->SM_Factory_Supabase_Approval_Receipt"
ASSET="airtable_record_id,google_drive_file_id,active,do_not_use,asset_status,media_class,rights_status:metadata->>rights_status,profile:metadata->>content_profile_airtable_id,transfer:metadata->>studio_transfer_id"
SLIDES="id,airtable_record_id,current_order,deleted_from_carousel,fields,updated_at"
BUDGET={"calls":0,"rows":0,"decoded_bytes":0}
MAX_BYTES=8*1024*1024
MAX_DB=512*1024
# Only missing fields may be set. Never write any lifecycle, approval, schedule or hold field.
ALLOWED={"selected_assets","render_clip_list","selected_clip_count","image_count","image_output_selected","aspect_ratio","studio_preview_url","thumbnail_url"}
def need(ok,reason):
    if not ok:raise ValueError(reason)

def account(rows,cap):
    if not isinstance(rows,list):raise RuntimeError("canonical_response_unavailable")
    BUDGET["rows"]+=len(rows);BUDGET["decoded_bytes"]+=len(json.dumps(rows,separators=(",",":")).encode())
    if BUDGET["rows"]>100 or BUDGET["decoded_bytes"]>MAX_DB:raise RuntimeError("egress_budget")
    need(len(rows)<=cap,"bounded_response")
    return rows

def get(q,table,filters,select,cap):
    BUDGET["calls"]+=1;need(BUDGET["calls"]<=13,"request_budget")
    return account(q.request(table+"?"+urlencode({**filters,"select":select,"limit":str(cap+1)})),cap)

def batch(q,table,key,values,select,cap):
    keys=sorted(set(values))
    if not keys:return []
    need(len(keys)<=cap and all(re.fullmatch(r"[A-Za-z0-9_-]+",x) for x in keys),"scope")
    return get(q,table,{key:"in.("+",".join(keys)+")"},select,cap)

def unique(rows,key):
    m={}
    for r in rows:
        v=r.get(key);need(v and v not in m,"ambiguous_identity");m[v]=r
    return m

def clip_id(c):
    return (c.get("order"),c.get("url") or c.get("src"),c.get("media_asset_record_id") or c.get("mediaAssetRecordId"),c.get("google_drive_file_id") or c.get("googleDriveFileId"))

def exact_output(r,t):
    need(r.get("id")==t["id"] and r.get("output_number")==t["num"] and r.get("platform")==t["platform"] and r.get("content_profile_id")==t["profile"] and r.get("platform_output_type")==TYPE[t["platform"]] and REC.fullmatch(str(r.get("airtable_record_id") or "")),"output_identity")
    need(r.get("output_status")=="In Production" and r.get("render_status")=="Native Photo Route" and not r.get("review_status") and r.get("publish_status")=="Not Ready" and r.get("do_not_publish") is True and r.get("auto_publish_enabled") is False,"lifecycle")
    need(not any(r.get(k) for k in ("test_run_id","production_approved_at","published_at","platform_post_url","studio_scheduled_at","scheduled_post_date","youtube_scheduled_publish_at","publish_hold_reason","lock_owner","locked_at","post_id","media_id","provider_parent","prior_approval")),"hold_provider_or_approval_changed")
    m=r.get("repair_marker") or {}
    need(m.get("issue")==2563 and m.get("operation")=="false_human_revision_reclassification" and m.get("reason")==t["reason"] and m.get("publishing_authorized") is False,"recovery_marker_changed")
    n=len(t["slides"])
    need(r.get("selected_clip_count") in (None,0,n) and r.get("image_count") in (None,0,n) and r.get("image_output_selected") in (None,True) and r.get("aspect_ratio") in (None,"4:5"),"typed_metadata_conflict")
    selected=r.get("selected_assets")
    need(selected is None or isinstance(selected,dict),"selected_manifest_conflict")
    need((selected or {}).get("aspect_ratio") in (None,"4:5"),"selection_aspect_conflict")
    need(r.get("render_clip_list") is None or isinstance(r.get("render_clip_list"),list),"render_manifest_conflict")
    need(bool((selected or {}).get("selected_clips") or r.get("render_clip_list")),"both_manifests_absent_requires_original_intent")

def metadata_needed(r):
    return not (r.get("selected_assets") or {}).get("selected_clips") or not r.get("render_clip_list") or not all(r.get(k) for k in ("selected_clip_count","image_count","image_output_selected","aspect_ratio","studio_preview_url","thumbnail_url"))

def linked(r,t,rows):
    by=unique(rows,"id")
    need(set(by)=={s["id"] for s in t["slides"]},"exact_original_slide_set_changed")
    clips=[]
    for h in sorted(t["slides"],key=lambda x:x["order"]):
        s=by[h["id"]]; f=s.get("fields") or {}; i=h["order"]; u=h["url"]
        need(s.get("current_order")==i and s.get("deleted_from_carousel") is False and f.get("Platform Output")==[r["airtable_record_id"]] and f.get("PO_Output_ID")==[t["num"]] and f.get("Slide Number")==i and f.get("Current Order")==i and f.get("Is Cover") is (i==1),"slide_link_order_changed")
        need(f.get("Final Image URL")==f.get("Asset_4x5_Public_URL")==u and f.get("Asset_4x5_Public_Status")=="Ready" and f.get("Aspect Ratio")=="4:5","slide_public_media_changed")
        need(f.get("Shared_Asset_Approved") is True and (f.get("Approved For Final") is True or f.get("Review Status")=="Final Approved"),"historical_slide_approval_not_preserved")
        need(not any(f.get(k) for k in ("IG_Child_Container_ID","FB_Photo_ID","Platform_Post_ID","Platform_Media_ID")),"slide_provider_receipt_requires_reconciliation")
        family=f.get("Asset_Family_Key");drive=f.get("Google Drive File ID")
        need(isinstance(family,str) and REC.fullmatch(family) and isinstance(drive,str) and DRIVE.fullmatch(drive),"original_slide_source_identity_missing")
        p=urlparse(u);need(p.scheme=="https" and p.netloc=="media.chicagoshining.com" and not p.query and not p.fragment and p.path==f"/studio/previews/lettered/{r['airtable_record_id']}/{i-1}.jpg","original_url_identity_changed")
        clips.append({"order":i,"url":u,"googleDriveFileId":drive,"mediaAssetRecordId":family,"aspect_ratio":"4:5","source":"legacy_approved_slide_reconstruction"})
    need(all(len({clip_id(c)[k] for c in clips})==len(clips) for k in (1,2,3)),"duplicate_original_source")
    for items in ((r.get("selected_assets") or {}).get("selected_clips"),r.get("render_clip_list")):
        need(items is None or isinstance(items,list),"manifest_shape")
        if items:
            need(len(items)==len(clips) and [clip_id(c) for c in items]==[clip_id(c) for c in clips] and all(c.get("aspect_ratio") in (None,"4:5") for c in items),"existing_manifest_conflict")
    return clips

def owned(a,profile):
    return bool(a and a.get("active") is True and a.get("do_not_use") is False and a.get("asset_status")=="Available" and a.get("media_class")=="Image" and a.get("rights_status")=="Owned" and a.get("profile")==profile)

def checked_image(url):
    import requests
    from PIL import Image
    data=bytearray()
    with requests.get(url,stream=True,allow_redirects=False,timeout=(10,15)) as res:
        need(res.status_code==200,"cdn_unavailable")
        for block in res.iter_content(65536):
            data.extend(block);need(len(data)<=MAX_BYTES,"cdn_byte_budget")
    with Image.open(io.BytesIO(data)) as im:
        need(im.format=="JPEG" and im.size==(1080,1350) and im.getexif().get(274,1)==1,"cdn_geometry_unverified");im.verify()
    with Image.open(io.BytesIO(data)) as im:im.load()
    return hashlib.sha256(data).hexdigest()

def proposal(r,clips):
    n=len(clips);s=r.get("selected_assets") or {};p={}
    source=s.get("selected_clips")
    render=r.get("render_clip_list")
    # Preserve richer original manifests when present; never replace a populated array.
    if not source:
        p["selected_assets"]={**s,"selected_clips":render if render else clips,"aspect_ratio":"4:5"}
    if not render:p["render_clip_list"]=source if source else clips
    for k,v in (("selected_clip_count",n),("image_count",n),("image_output_selected",True),("aspect_ratio","4:5"),("studio_preview_url",clips[0]["url"]),("thumbnail_url",clips[0]["url"])):
        if r.get(k) is None or r.get(k)=="" or (k in ("selected_clip_count","image_count") and r[k]==0):p[k]=v
    need(set(p)<=ALLOWED,"patch_scope")
    return p

def enc(v):
    if v is None:return "is.null"
    if isinstance(v,bool):return "eq."+str(v).lower()
    return "eq."+str(v)

def guard(r):
    cols=("id","output_number","content_profile_id","platform","platform_output_type","updated_at","output_status","render_status","review_status","publish_status","do_not_publish","auto_publish_enabled","publish_retry_eligible","publish_hold_reason","test_run_id","production_approved_at","published_at","platform_post_url","studio_scheduled_at","scheduled_post_date","youtube_scheduled_publish_at","image_count","image_output_selected","aspect_ratio","selected_clip_count","studio_preview_url","thumbnail_url")
    return {k:enc(r.get(k)) for k in cols}

def preserved(before,after,p):
    return set(p)<=ALLOWED and all(before.get(k)==after.get(k) for k in (set(before)|set(after))-set(p)-{"updated_at"}) and all(after.get(k)==v for k,v in p.items()) and bool(after.get("updated_at")) and after.get("updated_at")!=before.get("updated_at")

def write(r,p):
    import requests
    need(any(t["id"]==r.get("id") for t in TARGETS) and bool(p) and set(p)<=ALLOWED,"patch_scope")
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"];BUDGET["calls"]+=1;need(BUDGET["calls"]<=12,"request_budget")
    res=requests.request("PATCH",PROJECT+"/rest/v1/platform_outputs",params={**guard(r),"select":OUTPUT},headers={"apikey":key,"Authorization":"Bearer "+key,"Prefer":"return=representation"},json={**p,"updated_at":datetime.datetime.now(datetime.timezone.utc).isoformat()},timeout=15,allow_redirects=False)
    need(res.ok,"patch_result_unconfirmed")
    return account(res.json(),1)

def live(q,g,governor):
    start=time.monotonic();outs={t["num"]:{"output":t["num"],"status":"not_attempted"} for t in TARGETS}
    rows=unique(batch(q,"platform_outputs","id",[t["id"] for t in TARGETS],OUTPUT,6),"id")
    preliminary={};candidates={}
    for t in TARGETS:
        n=t["num"];o=outs[n]
        try:
            r=rows[t["id"]];exact_output(r,t)
            if not metadata_needed(r):o.update(status="already_metadata_complete");continue
            preliminary[n]=(r,t)
        except (KeyError,ValueError) as e:o.update(status="safely_skipped",reason=str(e) if isinstance(e,ValueError) else "exact_row_missing")
    # One indexed batch of frozen slide primary keys, not repeated unindexed JSON queries.
    all_slides=unique(batch(q,"carousel_slides","id",[h["id"] for _,t in preliminary.values() for h in t["slides"]],SLIDES,20),"id")
    for n,(r,t) in preliminary.items():
        o=outs[n]
        try:
            slides=[all_slides[h["id"]] for h in t["slides"]]
            clips=linked(r,t,slides);p=proposal(r,clips)
            if not p:o.update(status="already_metadata_complete");continue
            candidates[n]=(r,clips,p,slides)
        except (KeyError,ValueError) as e:o.update(status="safely_skipped",reason=str(e) if isinstance(e,ValueError) else "original_slide_missing")
    profiles=unique(batch(q,"content_profiles","id",[r["content_profile_id"] for r,_,_,_ in candidates.values()],"id,airtable_record_id",2),"id")
    family=unique(batch(q,"media_assets","airtable_record_id",[clip_id(c)[2] for _,cs,_,_ in candidates.values() for c in cs],ASSET,20),"airtable_record_id")
    variants=unique(batch(q,"media_assets","google_drive_file_id",[clip_id(c)[3] for _,cs,_,_ in candidates.values() for c in cs if family.get(clip_id(c)[2],{}).get("google_drive_file_id")!=clip_id(c)[3]],ASSET,20),"google_drive_file_id")
    plans={};hashes_checked=0
    for n,(r,cs,p,slides) in candidates.items():
        o=outs[n]
        try:
            profile=profiles[r["content_profile_id"]]["airtable_record_id"];need(REC.fullmatch(profile),"profile_unverified")
            need(not governor.recovery_read_only_active() and not governor.circuit_open(),"governor_unavailable")
            hashes=[]
            current_clips=(r.get("selected_assets") or {}).get("selected_clips") or r.get("render_clip_list")
            for i,c in enumerate(cs):
                _,url,aid,fid=clip_id(c)
                a=family.get(aid);need(owned(a,profile),"original_family_rights_unverified")
                if a.get("google_drive_file_id")!=fid:
                    current=current_clips[i];source=current.get("source_asset_id");v=variants.get(fid)
                    need(owned(v,profile) and current.get("source")=="studio_platform_variant" and isinstance(source,str) and re.fullmatch(r"[a-f0-9]{18}",source) and str(v.get("transfer") or "").startswith("ITEM4-VARIANT-") and str(v.get("transfer") or "").endswith("-"+source+"-4x5"),"variant_family_link_not_independently_verified")
                q.owner(g,fid);hashes.append(checked_image(url));hashes_checked+=1
            need(len(set(hashes))==len(cs),"duplicate_image_bytes")
            plans[n]=(r,p,slides);o.update(media_verified=True,ordered_sha256=hashes,repair_fields=sorted(p))
        except Exception as e:o.update(status="safely_skipped",reason=str(e) if isinstance(e,ValueError) else type(e).__name__)
    # Re-read only the exact admitted historical slide primary keys; no unindexed JSON scan.
    current_slides=unique(batch(q,"carousel_slides","id",[sl["id"] for _,_,ss in plans.values() for sl in ss],SLIDES,20),"id")
    for n,(r,p,slides) in plans.items():
        o=outs[n]
        try:
            need(not governor.recovery_read_only_active() and not governor.circuit_open() and BUDGET["decoded_bytes"]<MAX_DB,"governor_unavailable")
            need(all(current_slides.get(sl["id"])==sl for sl in slides),"slide_revision_changed")
            returned=write(r,p);need(len(returned)==1 and preserved(r,returned[0],p),"patch_return_unverified")
            o.update(status="updated_pending_readback",revision=returned[0]["updated_at"])
        except Exception as e:
            o.update(status="write_unconfirmed_stop",reason=str(e) if isinstance(e,ValueError) else type(e).__name__)
            break
    attempted=[r["id"] for n,(r,p,_) in plans.items() if outs[n]["status"] in ("updated_pending_readback","write_unconfirmed_stop")]
    latest=unique(batch(q,"platform_outputs","id",attempted,OUTPUT,6),"id")
    for n,(r,p,_) in plans.items():
        o=outs[n]
        if o["status"]=="updated_pending_readback":
            after=latest.get(r["id"],{});o["status"]="verified_reconstructed_metadata" if after.get("updated_at")==o.get("revision") and preserved(r,after,p) else "readback_unconfirmed"
    return {"outcomes":list(outs.values()),"db_measurement":{**BUDGET,"elapsed_seconds":round(time.monotonic()-start,2)},"images_verified":hashes_checked,"provider_writes":0,"approval_actions":0,"schedule_actions":0,"hold_releases":0,"slide_mutations":0}

def selftest():
    t=TARGETS[0];n=len(t["slides"])
    assert len(TARGETS)==6 and sum(len(t["slides"]) for t in TARGETS)==20
    assert len({s["id"] for t in TARGETS for s in t["slides"]})==20
    rid=urlparse(t["slides"][0]["url"]).path.split("/")[-2]
    r={"id":t["id"],"airtable_record_id":rid,"output_number":t["num"],"platform":t["platform"],"content_profile_id":t["profile"],"platform_output_type":TYPE[t["platform"]],"output_status":"In Production","render_status":"Native Photo Route","publish_status":"Not Ready","do_not_publish":True,"auto_publish_enabled":False,"repair_marker":{"issue":2563,"operation":"false_human_revision_reclassification","reason":t["reason"],"publishing_authorized":False},"updated_at":"before"}
    slides=[{"id":h["id"],"current_order":h["order"],"deleted_from_carousel":False,"fields":{"Platform Output":[rid],"PO_Output_ID":[t["num"]],"Slide Number":h["order"],"Current Order":h["order"],"Is Cover":h["order"]==1,"Final Image URL":h["url"],"Asset_4x5_Public_URL":h["url"],"Asset_4x5_Public_Status":"Ready","Aspect Ratio":"4:5","Shared_Asset_Approved":True,"Approved For Final":True,"Asset_Family_Key":f"rec{h['order']:014d}","Google Drive File ID":f"original_drive_{h['order']}"}} for h in t["slides"]]
    cs=linked(r,t,slides);r["render_clip_list"]=cs
    exact_output(r,t);p=proposal(r,cs);assert p["selected_clip_count"]==n and p["image_count"]==n and p["selected_assets"]["selected_clips"]==cs and "render_clip_list" not in p
    after={**r,**p,"updated_at":"after"};assert preserved(r,after,p) and proposal(after,cs)=={}
    assert not preserved(r,{**after,"do_not_publish":False},p)
    for bad in ([{**slides[0],"deleted_from_carousel":True},*slides[1:]],slides[::-1][1:],slides+[slides[0]], [{**slides[0],"fields":{**slides[0]["fields"],"FB_Photo_ID":"123"}},*slides[1:]]):
        try:linked(r,t,bad)
        except ValueError:pass
        else:raise AssertionError("unsafe_slide_state")
    for bad in ({"do_not_publish":False},{"prior_approval":{"at":"old"}},{"image_count":n+1},{"production_approved_at":"now"},{"aspect_ratio":"9:16"},{"render_clip_list":[]}):
        try:exact_output({**r,**bad},t)
        except ValueError:pass
        else:raise AssertionError("unsafe_output_state")
    try:linked({**r,"render_clip_list":cs[::-1]},t,slides)
    except ValueError:pass
    else:raise AssertionError("manifest_conflict")
    # End-to-end hermetic fixtures: unchanged rows do not read slides; complete exact
    # original source can repair; a drifted slide revision or ambiguous write stops.
    import copy, contextlib
    from unittest.mock import patch
    from types import SimpleNamespace
    profile="rec12345678901234"
    assets=[{"airtable_record_id":clip_id(c)[2],"google_drive_file_id":clip_id(c)[3],"active":True,"do_not_use":False,"asset_status":"Available","media_class":"Image","rights_status":"Owned","profile":profile} for c in cs]
    gov=SimpleNamespace(recovery_read_only_active=lambda:False,circuit_open=lambda:False)
    for mode in ("idle","success","changed_slide","ambiguous"):
        db={r["id"]:copy.deepcopy(after if mode=="idle" else r)}
        calls=[];writes=[];checks=[]
        def fake_batch(q,table,key,values,select,cap):
            if not values:return []
            calls.append(table)
            if table=="platform_outputs":return [copy.deepcopy(db[x]) for x in values if x in db]
            if table=="content_profiles":return [{"id":t["profile"],"airtable_record_id":profile}]
            if table=="media_assets":return assets
            if table=="carousel_slides":
                assert key=="id";out=copy.deepcopy(slides)
                if mode=="changed_slide" and calls.count(table)==2:out[0]["updated_at"]="changed"
                return out
            raise AssertionError("unexpected_table")
        def fake_write(row,patch_body):
            assert len(checks)==len(slides) and set(patch_body)<=ALLOWED
            writes.append(row["id"])
            if mode=="ambiguous":raise ValueError("patch_result_unconfirmed")
            db[row["id"]].update({**patch_body,"updated_at":"new"})
            return [copy.deepcopy(db[row["id"]])]
        def image(url):
            checks.append(url);return hashlib.sha256(url.encode()).hexdigest()
        with patch.dict(globals(),{"batch":fake_batch,"write":fake_write,"checked_image":image}):
            with contextlib.redirect_stdout(io.StringIO()):result=live(SimpleNamespace(owner=lambda *args:None),None,gov)
        state=result["outcomes"][0]["status"]
        if mode=="idle":assert calls==["platform_outputs"] and not writes and state=="already_metadata_complete"
        elif mode=="success":assert len(writes)==1 and state=="verified_reconstructed_metadata"
        elif mode=="changed_slide":assert not writes and state=="write_unconfirmed_stop"
        else:assert len(writes)==1 and state=="write_unconfirmed_stop"
        assert db[r["id"]]["do_not_publish"] is True and db[r["id"]]["auto_publish_enabled"] is False
    print("ISSUE4630_LEGACY_LINKED_METADATA_SELFTEST=PASS")

def main(a):
    from dotenv import load_dotenv
    base=Path.cwd()/"Services"/"pipeline-runner"/"service";load_dotenv(base/".env",override=False)
    if not os.getenv("PORT","").strip():os.environ["PORT"]="3350"
    sys.path.insert(0,str(base))
    spec=importlib.util.spec_from_file_location("qualification",a.qualifier);q=importlib.util.module_from_spec(spec);spec.loader.exec_module(q)
    need(os.environ["SUPABASE_URL"].rstrip("/")==PROJECT==q.PROJECT,"wrong_project")
    import requests
    from integrations.google_drive import GoogleDriveClient
    from studio_produce import workload_governor as governor
    need(governor.enabled() and not governor.recovery_read_only_active() and not governor.circuit_open(),"governor_unavailable")
    h=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    need(h.get("ok") is True and h.get("studio_write_source")==h.get("studio_runner_output_read_source")=="supabase","canonical_runner_unverified")
    with governor.resource_slot("recovery_media_stage",key="issue4630-legacy-linked-metadata-first-six",limit=1,wait_seconds=0):
        result=live(q,GoogleDriveClient(),governor)
    print("ISSUE4630_LEGACY_LINKED_RECEIPT="+json.dumps(result,separators=(",",":")),flush=True)
    if any(o["status"] not in ("verified_reconstructed_metadata","already_metadata_complete","safely_skipped") for o in result["outcomes"]):sys.exit(2)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--qualifier");a=p.parse_args();selftest()
    if not a.self_test:main(a)
