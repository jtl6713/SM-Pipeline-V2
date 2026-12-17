"""Correct #12893's stale city tags after its exact render is QA verified.

This changes only output_hashtags, not media, approvals, holds or scheduling.
"""
import json,os,re,sys
from datetime import datetime,timezone
from pathlib import Path
from urllib.parse import quote

RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
VERSION="2026-12-17-output-narration-revision-4632"
OID="20dc7cb5-ee2c-454b-b161-3676a74686fe";RID="recmyjHSI1tcZSVHW"
PARENT="b66b4e8d-a037-4996-84eb-0d5c0b35d034";PROFILE="aa4b857d-e588-46aa-97ba-77cdd3c25dff"
CLAIM="4208162d-b2d9-4eb9-a15b-ce744da745fc"
JOB="job-20261217080418-eb4d8652-6b2173ab4f33287f90861fdb97cfabaf"
MARK="Studio_Little_Tokyo_Narration_Revision_4632"
TEXT="Craving a Little Tokyo snack walk in Los Angeles? From fluffy sweets to savory street bites, this is your sign to explore Japanese flavors around the city. Save this for your next foodie stroll and tell me which snack you’re grabbing first!"
OLD="#Chicago #ChicagoEats #LittleTokyoChicago #Foodie #Travel"
TAGS="#LosAngeles #LittleTokyoLA #LAEats #Foodie #Travel"
AUDIO_SHA="5a2bab6fe2d99beae9c345c0aaf9526df59047e28a7cfee615d06ee16c1209d6"

def need(ok,reason):
    if not ok:raise RuntimeError(reason)

def validate(o,c):
    bag=o.get("error_messages") or {};m=bag.get(MARK) or {};claim=bag.get("Studio_R4_Render_Claim_4403") or {};qa=c.get("qa_receipt") or {}
    need((o.get("id"),o.get("airtable_record_id"),o.get("output_number"),o.get("content_item_id"),o.get("content_profile_id"),o.get("platform"),o.get("studio_output_type"))==(OID,RID,12893,PARENT,PROFILE,"TikTok","Video Draft"),"identity")
    need(o.get("output_status")=="Ready for Review" and o.get("render_status")=="Rendered" and o.get("review_status") in (None,"","Pending","Pending Review","Review Sent") and o.get("publish_status") in (None,"","Not Ready") and o.get("do_not_publish") is False and o.get("auto_publish_enabled") is False and o.get("publish_retry_eligible") is False,"lifecycle")
    need(not any(o.get(k) for k in ("production_approved_at","published_at","platform_post_url","studio_scheduled_at","youtube_scheduled_publish_at","publish_hold_reason","test_run_id")) and not any(bag.get(k) for k in ("Studio_Render_Review_Hold_Active","Factory_Review_Handoff_Safety_Hold_At","Platform_Post_ID","TikTok_Draft_Publish_ID","Publish_Started_At","Studio_Publish_Dispatch_At","SM_Factory_Supabase_Approval_Receipt")),"publish_fence")
    need(o.get("output_caption")==TEXT+"\n\n"+TAGS and o.get("output_hashtags") in (OLD,TAGS) and o.get("final_file_url") and o.get("studio_preview_url"),"caption_and_media")
    need(m.get("state")=="committed" and m.get("normalized_audio_sha256")==AUDIO_SHA and m.get("output_record_id")==RID and m.get("publishing_authorized") is False,"narration")
    need(c.get("output_id")==OID and c.get("claim_id")==claim.get("claim_id")==CLAIM and c.get("state")=="settled" and c.get("job_id")==o.get("remotion_job_id")==JOB and (c.get("terminal_proof") or {}).get("status")=="completed" and qa.get("status")=="technical_verified" and qa.get("preview_bytes_verified") is True and qa.get("job_id")==JOB and qa.get("claim_id")==CLAIM,"independent_qa")
    return True

def selftest():
    from copy import deepcopy
    o=dict(id=OID,airtable_record_id=RID,output_number=12893,content_item_id=PARENT,content_profile_id=PROFILE,platform="TikTok",studio_output_type="Video Draft",output_status="Ready for Review",render_status="Rendered",publish_status="Not Ready",do_not_publish=False,auto_publish_enabled=False,publish_retry_eligible=False,output_caption=TEXT+"\n\n"+TAGS,output_hashtags=OLD,final_file_url="final",studio_preview_url="preview",remotion_job_id=JOB,error_messages={MARK:{"state":"committed","normalized_audio_sha256":AUDIO_SHA,"output_record_id":RID,"publishing_authorized":False},"Studio_R4_Render_Claim_4403":{"claim_id":CLAIM}})
    c=dict(output_id=OID,claim_id=CLAIM,state="settled",job_id=JOB,terminal_proof={"status":"completed"},qa_receipt={"status":"technical_verified","preview_bytes_verified":True,"job_id":JOB,"claim_id":CLAIM})
    assert validate(o,c)
    for key,value in (("do_not_publish",True),("review_status","Approved"),("production_approved_at","yes"),("render_status","Rendering"),("output_caption","Chicago"),("remotion_job_id","other")):
        bad=deepcopy(o);bad[key]=value
        try:validate(bad,c)
        except RuntimeError:pass
        else:raise AssertionError(key)
    for key,value in (("state","attached"),("qa_receipt",{}),("job_id","other")):
        bad=deepcopy(c);bad[key]=value
        try:validate(o,bad)
        except RuntimeError:pass
        else:raise AssertionError(key)
    print("LITTLE_TOKYO_TAG_FIXTURE=PASS")

def main():
    from dotenv import load_dotenv
    need((RUNNER/".env").is_file(),"runner_env")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False);os.environ["PORT"]="3350"
    need(os.environ.get("SUPABASE_URL","").rstrip("/")==PROJECT,"project")
    from config import PIPELINE_RUNNER_CODE_VERSION
    from airtable.client import AirtableClient
    from studio_produce import workload_governor as g
    from supabase_pipeline import _rest,studio_write_source
    need(PIPELINE_RUNNER_CODE_VERSION==VERSION and g.enabled() and not g.recovery_read_only_active() and not g.admission_paused() and not g.maintenance_requested() and not g.circuit_open(),"governor")
    cfg=AirtableClient()._settings
    need(studio_write_source(cfg)=="supabase","canonical_authority")
    def one(path):
        rows=_rest(cfg,path,"GET");need(isinstance(rows,list) and len(rows)==1,"canonical_identity");return rows[0]
    def read():
        o=one("platform_outputs?id=eq."+OID+"&select=*&limit=2")
        c=one("studio_render_claims_4403?output_id=eq."+OID+"&select=*&limit=2")
        validate(o,c);return o,c
    o,c=read()
    if o["output_hashtags"]==OLD:
        need(not g.recovery_read_only_active() and not g.admission_paused() and not g.maintenance_requested() and not g.circuit_open(),"governor_changed")
        need(read()==(o,c),"prewrite_drift")
        delta={"output_hashtags":TAGS,"updated_at":datetime.now(timezone.utc).isoformat()}
        changed=_rest(cfg,"platform_outputs?id=eq."+OID+"&updated_at=eq."+quote(o["updated_at"])+"&do_not_publish=eq.false&production_approved_at=is.null&published_at=is.null&output_status=eq.Ready%20for%20Review&render_status=eq.Rendered", "PATCH",delta,prefer="return=representation")
        need(isinstance(changed,list) and len(changed)==1,"cas_unconfirmed_no_retry")
    after,claim=read()
    need(after=={**o,"output_hashtags":TAGS,"updated_at":after["updated_at"]} and claim==c,"readback_drift")
    print("LITTLE_TOKYO_TAGS="+json.dumps({"output":12893,"status":"la_tags_verified","tags":len(TAGS.split())}),flush=True)

if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[A-Za-z0-9_]+",str(exc)) else type(exc).__name__
            print("LITTLE_TOKYO_TAGS_BLOCKED="+reason,flush=True);sys.exit(1)
