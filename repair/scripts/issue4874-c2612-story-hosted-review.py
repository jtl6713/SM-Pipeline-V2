"""Return the final verified non-YouTube Story sibling to ordinary human Factory review.
No approval, scheduling, provider call, render, auto-publish, or YouTube-row write.
The recovered YouTube receipt, exact media proof and a fresh bounded technical media preflight are mandatory.
"""
import json, sys, re, base64
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError, URLError

PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
PROFILE="3d0d5221-9e53-4513-972c-67b70963a97d"
PARENT="b32cb3d4-dd7d-486c-a750-13c9af3de3f4"
VIDEO="eKITCQUkOB0"
JOB="05b1b386-f988-4176-b1a0-f7fab5c7827a"
HOLD="Require human review before publishing following premature YouTube staging."
RECEIPT="SM_Premature_YouTube_Privacy_Reconciliation_4874"
MARKER="SM_4874_C2612_Exact_Sibling_Review_Reentry"
ACTOR="studio-recovery-4874"
LONG="beb8ab0e6633692033adf4f63f659988a252d85a0ef7835616f498b8bad0818b"
SHORT="7d7c133e1b78b8bef67593dbfae4f1e9091ec8c6b87101ccd52322ba559f55d2"
SPECS={
13619:("a47aa847-7288-4eab-9e78-5817454d2fe8","rec89d171e6eb714e","Instagram","Story","job-20261221140846-f798064a-515946ee83299f9726993caeb5df66ee","1ngHsV1mEtWpQ_EDTUwqiz6GzNUapjfsr",SHORT,9054275,300,1)}
PREVIEW="https://media.chicagoshining.com/studio/previews/rec89d171e6eb714e/jobs/job-20261221140846-f798064a-515946ee83299f9726993caeb5df66ee.mp4"
COVER="https://media.chicagoshining.com/studio/previews/thumbnails/recHp4pnepm1X2kfm/cover-9x16.png"

NULLS=("review_status","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url","platform_publish_response_text","test_run_id","publish_next_retry_at","ig_carousel_status","fb_publish_status","tiktok_draft_status","youtube_stage")
COLS="id,output_number,airtable_record_id,content_item_id,content_profile_id,platform,studio_output_type,output_status,render_status,publish_status,do_not_publish,auto_publish_enabled,publish_hold_reason,publish_hold_source,publish_hold_set_at,publish_hold_release_actor,updated_at,output_caption,selected_clip_count,render_total_frames,remotion_job_id,final_file_url,studio_preview_url,thumbnail_url,publish_retry_eligible,platform_publish_response,error_messages,"+",".join(NULLS)
class Stop(Exception): pass
def need(ok,code):
    if not ok: raise Stop(code)
class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*a,**k): return None
def config():
    names={"SUPABASE_URL","SUPABASE_SERVICE_ROLE_KEY"}; out={}
    for line in Path("Services/pipeline-runner/service/.env").read_text(encoding="utf-8-sig").splitlines():
        k,sep,v=line.partition("=")
        if sep and k.strip() in names: out[k.strip()]=v.strip().strip("\"'")
    need(out.get("SUPABASE_URL","").rstrip("/")==PROJECT and bool(out.get("SUPABASE_SERVICE_ROLE_KEY")),"source_config_unavailable")
    return out["SUPABASE_SERVICE_ROLE_KEY"]
class DB:
    def __init__(self,key):
        self.hosted_preflight=None
        self.h={"apikey":key,"Authorization":"Bearer "+key,"Accept":"application/json","Content-Type":"application/json"}
        self.op=build_opener(NoRedirect());self.calls=self.rows=self.bytes=self.patches=self.media_gets=0
    def get(self,table,query,limit):
        need(table in ("platform_outputs","platform_output_hold_events") and self.calls<4,"get_scope_budget")
        self.calls+=1
        with self.op.open(Request(PROJECT+"/rest/v1/"+table+"?"+urlencode(query),headers=self.h,method="GET"),timeout=45) as res:
            raw=res.read(131073);need(len(raw)<=131072,"response_budget")
            data=json.loads(raw);need(res.status==200 and isinstance(data,list) and len(data)<=limit,"exact_get_failed")
            self.rows+=len(data);self.bytes+=len(raw);need(self.rows<=4 and self.bytes<=65536,"total_read_budget")
            return data
    def probe(self, preview, cover):
        need(preview==PREVIEW and cover==COVER and self.media_gets==0,"exact_public_media_scope")
        proof=self.hosted_preflight
        need(isinstance(proof,dict) and proof.get("source")=="github_hosted_exact_range_preflight" and
             proof.get("output")==13619 and proof.get("preview")==PREVIEW and proof.get("cover")==COVER and
             proof.get("preview_http")==206 and proof.get("cover_http")==206 and
             proof.get("preview_type","").startswith("video/") and proof.get("cover_type","").startswith("image/") and
             proof.get("preview_bytes")==32 and proof.get("cover_bytes")==32,"hosted_public_media_proof_invalid")
        at=datetime.fromisoformat(proof["checked_at"].replace("Z","+00:00"))
        need(0 <= (datetime.now(timezone.utc)-at).total_seconds() <= 600,"hosted_public_media_proof_stale")
        self.media_gets=2
        return True
    def patch(self,r,bag):
        n=r["output_number"];s=SPECS[n]
        need(self.calls<4 and self.patches<1 and r["id"]==s[0] and r["airtable_record_id"]==s[1],"patch_scope")
        q={"id":"eq."+s[0],"airtable_record_id":"eq."+s[1],"output_number":"eq."+str(n),
           "content_item_id":"eq."+PARENT,"content_profile_id":"eq."+PROFILE,"platform":"eq."+s[2],
           "updated_at":"eq."+r["updated_at"],"publish_hold_set_at":"eq."+r["publish_hold_set_at"],
           "do_not_publish":"eq.true","auto_publish_enabled":"eq.false","publish_hold_source":"eq.pipeline",
           "publish_hold_reason":"eq."+HOLD,"output_status":"eq.Ready for Review","render_status":"eq.Rendered",
           "publish_status":"eq.Not Ready","review_status":"is.null","scheduled_post_date":"is.null",
           "studio_scheduled_at":"is.null","youtube_scheduled_publish_at":"is.null","published_at":"is.null","platform_post_url":"is.null",
           "select":"output_number,do_not_publish,auto_publish_enabled,output_status,review_status,publish_status,scheduled_post_date,studio_scheduled_at,published_at,release:publish_hold_release_actor,marker:error_messages->"+MARKER}
        payload={"do_not_publish":False,"auto_publish_enabled":False,"publish_hold_release_actor":ACTOR,
                 "publish_hold_release_note":"#4874 original premature YouTube video verified private; exact sibling artifact and technical preflight verified; return to fresh human Factory approval only.",
                 "error_messages":bag}
        raw=json.dumps(payload,separators=(",",":")).encode();need(len(raw)<=32768,"patch_budget")
        self.calls+=1;self.patches+=1
        with self.op.open(Request(PROJECT+"/rest/v1/platform_outputs?"+urlencode(q),headers={**self.h,"Prefer":"return=representation"},data=raw,method="PATCH"),timeout=45) as res:
            b=res.read(4097);need(len(b)<=4096,"patch_response_budget");x=json.loads(b)
            need(res.status==200 and isinstance(x,list) and len(x)==1,"patch_unconfirmed_do_not_retry")
            self.rows+=1;self.bytes+=len(b);v=x[0]
            need(v.get("output_number")==n and v.get("do_not_publish") is False and v.get("auto_publish_enabled") is False and
                 v.get("output_status")=="Ready for Review" and v.get("review_status") is None and v.get("publish_status")=="Not Ready" and
                 not v.get("scheduled_post_date") and not v.get("studio_scheduled_at") and not v.get("published_at") and v.get("release")==ACTOR and
                 v.get("marker")==bag[MARKER],"patch_readback_unconfirmed")
def valid_youtube(r):
    b=r.get("error_messages") or {}; p=b.get(RECEIPT) or {}
    need(r.get("output_number")==13618 and r.get("airtable_record_id")=="recc78eb173ce1a4a" and r.get("content_item_id")==PARENT and
         r.get("content_profile_id")==PROFILE and r.get("platform")=="YouTube" and r.get("do_not_publish") is True and
         r.get("auto_publish_enabled") is False and r.get("review_status") is None and not r.get("published_at") and not r.get("platform_post_url") and
         not r.get("youtube_scheduled_publish_at") and b.get("YouTube_Video_ID")==VIDEO and p.get("job_id")==JOB and p.get("video_id")==VIDEO and
         p.get("actual_privacy")=="private" and p.get("remote_owner_verified") is True and p.get("remote_publish_at_present") is False and
         p.get("hold_preserved") is True and p.get("publishing_authorized") is False and p.get("reupload_authorized") is False and
         p.get("private_verification_run")==51044418654,"private_youtube_receipt_unverified")
    at=datetime.fromisoformat(p["verified_at"].replace("Z","+00:00"))
    need(0 <= (datetime.now(timezone.utc)-at).total_seconds() <= 3600,"private_receipt_stale")
    return p
def prepare(r,p,stamp,probe):
    n=r.get("output_number");need(n in SPECS,"unexpected_output")
    uid,rid,platform,typ,job,drive,sha,size,frames,clips=SPECS[n]
    need(r.get("id")==uid and r.get("airtable_record_id")==rid and r.get("content_item_id")==PARENT and r.get("content_profile_id")==PROFILE and
         r.get("platform")==platform and r.get("studio_output_type")==typ,"identity_changed")
    need(r.get("output_status")=="Ready for Review" and r.get("render_status")=="Rendered" and r.get("publish_status")=="Not Ready" and
         r.get("auto_publish_enabled") is False and r.get("publish_hold_reason")==HOLD and r.get("publish_hold_source")=="pipeline" and
         all(r.get(k) is None for k in NULLS) and not r.get("platform_publish_response") and r.get("publish_retry_eligible") is not True and
         r.get("updated_at") and r.get("publish_hold_set_at"),"lifecycle_changed")
    bag=r.get("error_messages");need(isinstance(bag,dict),"bag_unavailable")
    if r.get("do_not_publish") is False:
        m=bag.get(MARKER) or {};need(m.get("output")==n and m.get("media_sha256")==sha and m.get("publishing_authorized") is False and
                                   r.get("publish_hold_release_actor")==ACTOR,"unexpected_existing_release")
        return None
    need(r.get("do_not_publish") is True and MARKER not in bag,"hold_changed")
    allowed={"Review_Status","SM_Scheduling_Approval_Preflight_v1","Studio_Media_Contract_Receipt_JSON","Studio_Story_Voiceover_Receipt_JSON","Studio_Preview_R2_Key","Studio_Preview_Updated_At","Studio_Preview_URL"}
    need(all(k in allowed or not re.search(r"publish|provider|upload|dispatch|attempt|retry|hold|receipt|stage|container|post_id|approval|review",k,re.I) for k in bag),
         "other_safety_or_provider_evidence_present")
    need(bag.get("Review_Status","")=="" and r.get("selected_clip_count")==clips and r.get("render_total_frames")==frames and r.get("remotion_job_id") in (None,job),"media_metadata_changed")
    m=json.loads(bag.get("Studio_Media_Contract_Receipt_JSON","null") or "null");need(isinstance(m,dict),"media_receipt_missing")
    a=m.get("encoded") or {}; t=m.get("renderer_terminal_proof") or {}; pa=m.get("r2_preview_proof") or {}
    need(m.get("sha256")==sha and m.get("size_bytes")==size and m.get("job_id")==job and m.get("drive_file_id")==drive and
         m.get("preview_url")==r.get("studio_preview_url") and r.get("final_file_url")=="https://drive.google.com/file/d/"+drive+"/view" and
         a.get("width")==1080 and a.get("height")==1920 and a.get("encoded_frames")==frames and a.get("audio_streams")==1 and
         t.get("ok") is True and t.get("status")=="completed" and pa.get("sha256")==sha and pa.get("size_bytes")==size,"media_receipt_changed")
    sig=[rid,platform,typ,"Rendered",r.get("final_file_url"),r.get("studio_preview_url"),r.get("thumbnail_url"),clips,r.get("output_caption")]
    need(isinstance(r.get("output_caption"),str) and "Chicago" in r["output_caption"] and "bridges rise" in r["output_caption"],"caption_mismatch")
    need(r.get("studio_preview_url")==PREVIEW and r.get("thumbnail_url")==COVER and probe(PREVIEW,COVER) is True,"fresh_technical_preflight_failed")
    # Same evidence and exact signature as the canonical scheduling preflight;
    # the protected incident workflow records it atomically with reentry.
    sigstr=json.dumps(sig,ensure_ascii=False,separators=(",",":"))
    need(len(sigstr.encode())<=4096,"signature_budget")
    pre={"version":1,"status":"verified","checked_at":stamp,"signature":sigstr,
         "evidence":"public_media_byte_headers_verified","native_source_count":None,
         "scope":"technical_media_only","requires_human_approval":True,"scheduling_authorized":False,"publishing_authorized":False}
    bag={**bag,"SM_Scheduling_Approval_Preflight_v1":pre}
    return {**bag,MARKER:{"issue":4874,"output":n,"record":rid,"parent":PARENT,"media_sha256":sha,"render_job":job,"drive_file_id":drive,
                          "youtube_video":VIDEO,"youtube_original_job":JOB,"youtube_privacy":"private","youtube_receipt_verified_at":p["verified_at"],
                          "media_verified":True,"technical_preflight_verified":True,"at":stamp,"publishing_authorized":False,
                          "scheduling_authorized":False,"requires_fresh_human_approval":True,"prior_hold_reason":HOLD}}
def run():
    report={"target_ids":sorted(SPECS),"released":[],"already_released":[],"blocked":[],"approved":0,"scheduled":0,"provider_calls":0,"youtube_writes":0}
    db=None
    try:
        db=DB(config())
        need(len(sys.argv)==2 and sys.argv[1].startswith("--public-preflight="),"hosted_proof_required")
        db.hosted_preflight=json.loads(base64.b64decode(sys.argv[1].split("=",1)[1],validate=True))
        ids=sorted([13618,*SPECS])
        rows=db.get("platform_outputs",{"select":COLS,"output_number":"in.("+",".join(map(str,ids))+")","limit":"3"},2)
        need(sorted(r["output_number"] for r in rows)==ids,"exact_family_unavailable")
        p=valid_youtube(next(r for r in rows if r["output_number"]==13618))
        stamp=datetime.now(timezone.utc).isoformat()
        # Preflight all four before any hold transition. Individual CAS and return representation.
        planned=[]
        for r in rows:
            if r["output_number"]==13618:continue
            bag=prepare(r,p,stamp,db.probe)
            if bag is None:report["already_released"].append(r["output_number"])
            else:planned.append((r,bag))
        for r,bag in planned:
            db.patch(r,bag);report["released"].append(r["output_number"])
        if report["released"]:
            records=[SPECS[n][1] for n in report["released"]]
            ev=db.get("platform_output_hold_events",{"output_record_id":"in.("+",".join(records)+")","operation":"eq.released","actor":"eq."+ACTOR,
                         "select":"output_record_id,operation,actor","limit":str(len(records)+1)},len(records))
            need(sorted(e["output_record_id"] for e in ev)==sorted(records),"hold_audit_unconfirmed")
        report["state"]="verified_review_reentry"
    except Stop as e:report["state"]=str(e)
    except (HTTPError,URLError,TimeoutError,ValueError,OSError,KeyError,TypeError):report["state"]="reentry_unconfirmed_no_replay"
    if db:report.update(db_calls=db.calls,db_rows=db.rows,db_bytes=db.bytes,patch_attempts=db.patches,public_media_gets=db.media_gets)
    print("ISSUE4874_C2612_STORY_HOSTED_REENTRY="+json.dumps(report,separators=(",",":")))
    return 0
def selftest():
    assert set(SPECS)=={13619} and 13618 not in SPECS
    for n,s in SPECS.items():
        uid,rid,platform,typ,job,drive,sha,size,frames,clips=s
        r={"output_number":n,"id":uid,"airtable_record_id":rid,"content_item_id":PARENT,"content_profile_id":PROFILE,"platform":platform,"studio_output_type":typ,
           "output_status":"Ready for Review","render_status":"Rendered","publish_status":"Not Ready","auto_publish_enabled":False,"do_not_publish":True,
           "publish_hold_reason":HOLD,"publish_hold_source":"pipeline","publish_hold_set_at":"test","updated_at":"test","selected_clip_count":clips,
           "render_total_frames":frames,"final_file_url":"https://drive.google.com/file/d/"+drive+"/view","studio_preview_url":PREVIEW,"thumbnail_url":COVER,"output_caption":"Chicago bridges rise"}
        r["error_messages"]={"Studio_Media_Contract_Receipt_JSON":json.dumps({"sha256":sha,"size_bytes":size,"job_id":job,"drive_file_id":drive,"preview_url":PREVIEW,
          "encoded":{"width":1080,"height":1920,"encoded_frames":frames,"audio_streams":1},"renderer_terminal_proof":{"ok":True,"status":"completed"},"r2_preview_proof":{"sha256":sha,"size_bytes":size}}),
          "SM_Scheduling_Approval_Preflight_v1":{"status":"verified","scope":"technical_media_only","publishing_authorized":False,"scheduling_authorized":False,"requires_human_approval":True,
          "signature":json.dumps([rid,platform,typ,"Rendered",r["final_file_url"],PREVIEW,COVER,clips,"Chicago bridges rise"])}}
        b=prepare(r,{"verified_at":"test"},"test",lambda p,c: True)
        assert b[MARKER]["requires_fresh_human_approval"] and not b[MARKER]["publishing_authorized"]
        for bad in ({"auto_publish_enabled":True},{"review_status":"Approved"},{"published_at":"x"},{"output_caption":"changed"}):
            try:prepare({**r,**bad},{"verified_at":"test"},"test",lambda p,c: True)
            except Stop:pass
            else:raise AssertionError("unsafe candidate")
    print("One exact Instagram Story identity only; fresh approval remains required; no live calls")
    return 0
if __name__=="__main__": sys.exit(selftest() if sys.argv[1:]==["--self-test"] else run())
