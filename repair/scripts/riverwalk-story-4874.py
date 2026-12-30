"""#4874 bounded continuation of the two original unheld Riverwalk Stories.

No service restart, new producer, reset, schedule, approval, publication, or
hold change. Exact existing producer token/global lease and native T1/R4/R5.
One protected invocation; no retry after uncertain action. The existing
renderer and R5 poller retain all ordinary claim, technical QA and receipt
authority. The held Reel and three completed siblings are never action targets.

Budget: maximum four exact projected family reads (one request, six outputs,
six plan links), eight two-row projected claim checks (one per target per
family snapshot), two exact request checks, and at most two admitted native
target continuations; no scan, no media fetched for the five siblings.
Native T1/R4/R5 retain their existing eligible-operation budgets. Actual
decoded bytes of projected preflight are measured, no output bodies logged.
"""
from __future__ import annotations
import hashlib
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote

RID="recxBaMwedgNizkuJ"
JOB="spj-5c3077666a8c"
PARENT="rec3bc8vgU99lOacS"
HELD="reckOrfC0x6Ya652s"
HOLD_REASON="Music duration not verified; repair before rendering."
TARGETS={"recd5JF2VttxqQqhn":(11208,"Facebook","Story"),
         "recoCQazzkvwnDYOK":(11209,"Instagram","Story")}
SIBLINGS={"reckOrfC0x6Ya652s":(11204,"Instagram","Reel"),
          "recJejXNpEsc0YSHX":(11205,"Facebook","Reel"),
          "recWjPqeJtfVVuFrb":(11206,"TikTok","Video Draft"),
          "recMLyumAm8bElV2b":(11207,"YouTube","Short")}
SCOPE={**SIBLINGS,**TARGETS}
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
# Proven installed lease routine, previously independently verified by #5962.
LEASE_SHA="d0e9dea426d48ff58920f1a8a00478b5c784df37591a695873c120f19f6cffe5"
FENCES=("test_run_id","scheduled_post_date","studio_scheduled_at",
        "youtube_scheduled_publish_at","production_approved_at","published_at",
        "platform_post_url","publish_asset_url","publish_hold_reason",
        "post_id","media_id","publish_started","dispatch_at","review_hold",
        "review_hold_id","scoped_mix","selected_claim","publish_locked_at",
        "publish_locked_by")
MARKER="Studio_R4_Render_Claim_4403"

def need(ok,why):
    if not ok:raise RuntimeError(why)

def absent(x):
    return x in (None,"",False,"false","0",0)

def marker(row):
    m=row.get("marker")
    if isinstance(m,str):
        try:m=json.loads(m)
        except (TypeError,ValueError):return {"state":"invalid"}
    return m if isinstance(m,dict) else None if not m else {"state":"invalid"}

def pristine(o):
    return (o.get("do_not_publish") is False and o.get("auto_publish_enabled") is False
        and o.get("output_status")=="In Production" and o.get("publish_status")=="Not Ready"
        and o.get("review_status") in (None,"","Pending Review")
        and not any(not absent(o.get(k)) for k in FENCES)
        and o.get("dispatch_count") in (None,"","0",0)
        and o.get("attempt_count") in (None,"","0",0))

def phase(o,claims):
    if not isinstance(claims,list) or len(claims)>1:return None
    m=marker(o)
    if (o.get("do_not_publish") is not False or o.get("test_run_id")
            or o.get("publish_hold_reason") or not absent(o.get("review_hold"))
            or not absent(o.get("review_hold_id"))):return None
    if not claims:
        return ("ready" if pristine(o) and m is None and o.get("render_status") in
                ("Waiting in Render Queue","Ready for Render") and not any(o.get(k) for k in
                ("remotion_job_id","final_file_url","studio_preview_url","final_file_id",
                "remotion_status_url","studio_story_receipt","render_error")) else None)
    c=claims[0]
    if (not isinstance(m,dict) or c.get("claim_id")!=m.get("claim_id")
            or c.get("state")!=m.get("state") or not c.get("claim_id")):return None
    if (c.get("state")=="settled" and c.get("terminal_status")=="completed"
            and c.get("job_id") and c["job_id"]==o.get("remotion_job_id")
            and o.get("render_status")=="Rendered" and o.get("output_status") in
            ("Ready for Review","Approved for Publishing","Published")
            and o.get("final_file_url") and o.get("studio_preview_url")):return "done"
    if not pristine(o):return None
    if c.get("state")=="claimed" and not c.get("job_id") and not o.get("remotion_job_id"):
        return "reconcile"
    if c.get("state")=="attached" and c.get("job_id") and c["job_id"]==o.get("remotion_job_id"):
        return "harvest"
    return None

def family(row):
    """Prove exactly the immutable six enabled destinations; no donor mixing."""
    if (not isinstance(row,dict) or row.get("airtable_record_id")!=RID
        or row.get("request_status")!="Promoted" or not row.get("id") or not row.get("updated_at")
        or row.get("job_id")!=JOB or row.get("job_step")!="render" or not absent(row.get("job_paused"))
        or not absent(row.get("job_error")) or row.get("test_run_id")):return None
    p=row.get("parent");plans=row.get("plans")
    if (not isinstance(p,dict) or p.get("airtable_record_id")!=PARENT
        or not p.get("id") or not p.get("content_profile_id") or p.get("production_request_id")!=row["id"]
        or row.get("promoted_content_item_id")!=p["id"] or not isinstance(plans,list)
        or len(plans)!=6 or not isinstance(p.get("outputs"),list) or len(p["outputs"])!=6):return None
    outputs=p["outputs"]
    by={o.get("airtable_record_id"):o for o in outputs}
    if len(by)!=6 or set(by)!=set(SCOPE):return None
    ids={}
    for rid,o in by.items():
        if ((o.get("output_number"),o.get("platform"),o.get("studio_output_type"))!=SCOPE[rid]
                or not o.get("id") or not o.get("updated_at") or o.get("id") in ids
                or o.get("content_item_id")!=p["id"] or o.get("content_profile_id")!=p["content_profile_id"]
                or o.get("test_run_id")):return None
        ids[o["id"]]=o
        if rid==HELD:
            if o.get("do_not_publish") is not True or o.get("publish_hold_reason")!=HOLD_REASON:return None
        elif rid in SIBLINGS:
            if (o.get("render_status")!="Rendered" or o.get("output_status") not in
                ("Approved for Publishing","Published") or o.get("review_status")!="Approved"
                or not o.get("final_file_url") or not o.get("studio_preview_url")):return None
    seen=set()
    for plan in plans:
        oid=plan.get("platform_output_id");o=ids.get(oid)
        if (not o or oid in seen or plan.get("enabled") is not True
            or plan.get("production_request_id")!=row["id"] or plan.get("content_item_id")!=p["id"]
            or (plan.get("platform"),plan.get("output_type"))!=(o["platform"],o["studio_output_type"])):
            return None
        seen.add(oid)
    return by if len(seen)==6 else None

PROJECTION=("id,airtable_record_id,output_number,content_item_id,content_profile_id,platform,studio_output_type,"
 "updated_at,test_run_id,do_not_publish,auto_publish_enabled,render_status,review_status,output_status,publish_status,"
 "scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,production_approved_at,published_at,platform_post_url,"
 "publish_asset_url,publish_hold_reason,remotion_job_id,final_file_url,studio_preview_url,"
 "marker:error_messages->"+MARKER+",review_hold:error_messages->>Studio_Render_Review_Hold_Active,"
 "review_hold_id:error_messages->>Studio_Render_Review_Hold_ID,post_id:error_messages->>Platform_Post_ID,"
 "media_id:error_messages->>Platform_Media_ID,publish_started:error_messages->>Publish_Started_At,"
 "publish_locked_at:error_messages->>Publish_Locked_At,publish_locked_by:error_messages->>Publish_Locked_By,"
 "dispatch_at:error_messages->>Studio_Publish_Dispatch_At,dispatch_count:error_messages->>Studio_Publish_Dispatch_Count,"
 "attempt_count:error_messages->>Publish_Attempt_Count,selected_claim:error_messages->>Studio_Selected_Photo_Render_Claim,"
 "scoped_mix:error_messages->>Studio_Scoped_Mix_4324,final_file_id:error_messages->>Final_File_ID,"
 "remotion_status_url:error_messages->>Remotion_Status_URL,render_error:error_messages->>Remotion_Error_Message,"
 "studio_story_receipt:error_messages->>Studio_Story_Voiceover_Receipt_JSON")
PATH=("production_requests?airtable_record_id=eq."+RID+"&select=id,airtable_record_id,request_status,updated_at,"
 "promoted_content_item_id,job_id:production_job->>job_id,job_step:production_job->>step,"
 "job_paused:production_job->>paused,job_error:production_job->>error,"
 "parent:content_items!production_requests_promoted_content_item_id_fkey("
 "id,airtable_record_id,production_request_id,content_profile_id,"
 "outputs:platform_outputs!platform_outputs_content_item_id_fkey("+PROJECTION+")),"
 "plans:production_request_outputs!production_request_outputs_production_request_id_fkey("
 "enabled,production_request_id,content_item_id,platform_output_id,platform,output_type)"
 "&plans.enabled=eq.true&plans.order=platform_output_id.asc&plans.limit=7&parent.outputs.order=output_number.asc&parent.outputs.limit=7&limit=2")

def measure(read,path,stats):
    r=read(path);stats["reads"]+=1;stats["decoded_bytes"]+=len(json.dumps(r,separators=(",",":")).encode())
    need(stats["reads"]<=12 and stats["decoded_bytes"]<=512*1024,"preflight_budget")
    return r

def proof(read,stats):
    rows=measure(read,PATH,stats)
    need(isinstance(rows,list) and len(rows)==1,"request_unverified")
    by=family(rows[0]);need(by is not None,"family_scope_unverified")
    phases={}
    for rid in TARGETS:
        o=by[rid]
        claims=measure(read,"studio_render_claims_4403?output_id=eq."+o["id"]
            +"&select=claim_id,state,job_id,terminal_status:terminal_proof->>status&limit=2",stats)
        phases[rid]=phase(o,claims)
        need(phases[rid] is not None,"target_claim_or_revision_unverified")
    return rows[0],by,phases

def same_protected(a,b):
    return (a[0]["id"]==b[0]["id"] and a[0]["updated_at"]==b[0]["updated_at"]
            and a[0]["plans"]==b[0]["plans"]
            and all(a[1][rid]==b[1][rid] for rid in SIBLINGS))

def cas_path(row):
    need(row.get("airtable_record_id") in TARGETS and pristine(row)
         and row.get("render_status")=="Waiting in Render Queue" and marker(row) is None,"queue_scope")
    return ("platform_outputs?id=eq."+row["id"]+"&airtable_record_id=eq."+row["airtable_record_id"]
        +"&updated_at=eq."+quote(row["updated_at"],safe="")+"&do_not_publish=eq.false"
        +"&auto_publish_enabled=eq.false&output_status=eq.In%20Production"
        +"&render_status=eq.Waiting%20in%20Render%20Queue&publish_status=eq.Not%20Ready"
        +"&test_run_id=is.null&production_approved_at=is.null&published_at=is.null"
        +"&remotion_job_id=is.null&platform_post_url=is.null&publish_hold_reason=is.null"
        +"&scheduled_post_date=is.null&studio_scheduled_at=is.null&final_file_url=is.null"
        +"&error_messages->>"+MARKER+"=is.null&select=id,airtable_record_id,render_status,updated_at")

def result_line(results,stats,status):
    return {"request":RID,"job":JOB,"status":status,"targets":results,
        "preflight_reads":stats["reads"],"preflight_decoded_bytes":stats["decoded_bytes"]}

def run(client):
    from studio_produce import workload_governor as g,global_coordinator as gc
    from studio_produce import parked_completed_recovery as existing
    from studio_produce.context import load_request,read_job
    from studio_produce.selected_photo_identity import verify_selected_photo_acceptance,verify_selected_photo_job,needs_selected_photo_acceptance
    from studio_produce.constants import PLATFORM_OUTPUTS_TABLE
    from studio_produce.shared_render import reservation_only_render_candidate
    from render.concurrent_claim import trial_enabled,claim_marker,snapshot as render_snapshot
    from render.fields import field_str,field,parse_json_field,first_linked_id
    from supabase_pipeline import _rest,studio_write_source
    from t1.processor import process_one as timing
    from r4.processor import process_one as render
    from r5.processor import process_batch as harvest
    stats={"reads":0,"decoded_bytes":0};results={rid:"not_attempted" for rid in TARGETS}
    token=None;stage="preflight"
    try:
        need(hashlib.sha256(Path(existing.__file__).read_text(encoding="utf-8").rstrip("\n").encode()).hexdigest()==LEASE_SHA,"installed_lease_revision_unverified")
        need(g.enabled() and not g.admission_paused() and not g.recovery_read_only_active()
             and not g.circuit_open() and not g.maintenance_requested()
             and g.producer_queue_state(RID)=="paused" and trial_enabled()
             and studio_write_source(client._settings)=="supabase","native_admission_unavailable")
        read=lambda path:_rest(client._settings,path,"GET")
        initial=proof(read,stats)
        req=load_request(client,RID);job=read_job(req)
        need(req.get("id")==RID and job.get("job_id")==JOB and job.get("step")=="render"
            and not job.get("paused") and not job.get("error")
            and not field_str(req,"Test_Run_ID") and not needs_selected_photo_acceptance(req)
            and first_linked_id(field(req,"Promoted_Content_Item"))==PARENT,"original_request_unverified")
        verify_selected_photo_acceptance(req);verify_selected_photo_job(req,job)
        token=existing.claim(g,RID)
        need(token,"governed_capacity_deferred")
        with gc.producer_lease(RID) as guard:
            with g.job_heartbeat(RID,token) as stopped:
                def valid():
                    return bool(g.job_valid(RID,token) and not stopped.is_set() and not guard.lost.is_set()
                        and not g.circuit_open() and not g.maintenance_requested() and not g.admission_paused()
                        and not g.recovery_read_only_active() and trial_enabled())
                current=proof(read,stats)
                need(initial==current and valid(),"family_changed_or_fenced")
                fresh_req=load_request(client,RID)
                verify_selected_photo_acceptance(fresh_req);verify_selected_photo_job(fresh_req,read_job(fresh_req))
                need(read_job(fresh_req)==job and fresh_req.get("id")==RID and not needs_selected_photo_acceptance(fresh_req),"job_identity_changed")
                for rid in TARGETS:
                    stage="target_"+str(TARGETS[rid][0])
                    o=current[1][rid];ph=current[2][rid]
                    if ph=="done":
                        results[rid]="factory_verified";continue
                    need(valid(),"producer_lease_changed")
                    if ph=="ready":
                        # Check exact existing creative package before changing only the typed queue stage.
                        native=client.get_record(PLATFORM_OUTPUTS_TABLE,rid)
                        clips=parse_json_field(field(native,"Render_Clip_List_JSON"))
                        need(native.get("id")==rid and first_linked_id(field(native,"Content_Item"))==PARENT
                            and field_str(native,"Output_ID")==str(TARGETS[rid][0])
                            and field_str(native,"Platform")==TARGETS[rid][1]
                            and field_str(native,"Studio_Output_Type")=="Story"
                            and reservation_only_render_candidate(native,allow_unscheduled_story_recovery=True)
                            and render_snapshot(native)["id"]==o["id"] and claim_marker(native) is None
                            and field_str(native,"Render_Total_Frames")=="300"
                            and isinstance(clips,list) and len(clips)==1 and isinstance(clips[0],dict)
                            and clips[0].get("url") and clips[0].get("durationFrames")==300
                            and field_str(native,"Voiceover_URL"),"original_story_package_unverified")
                        if o["render_status"]=="Waiting in Render Queue":
                            need(valid(),"producer_lease_changed")
                            now=datetime.now(timezone.utc).isoformat()
                            changed=_rest(client._settings,cas_path(o),"PATCH",
                                {"render_status":"Ready for Render","updated_at":now},prefer="return=representation")
                            need(isinstance(changed,list) and len(changed)==1 and changed[0].get("id")==o["id"]
                                and changed[0].get("airtable_record_id")==rid and changed[0].get("render_status")=="Ready for Render",
                                "queue_transition_unconfirmed")
                        need(valid(),"producer_lease_changed")
                        if field_str(native,"Timing_Status") not in {"Ready","Skipped"}:
                            timed=timing(output_record_id=rid)
                            need(timed.get("processed") is True,"native_timing_deferred")
                        # Native R4 re-reads exact source, checks ownership, then uses its
                        # existing durable Story paid-generation and render-claim CAS.
                        # Never call TTS, renderer, or a provider separately here.
                        latest=client.get_record(PLATFORM_OUTPUTS_TABLE,rid)
                        need(valid() and render_snapshot(latest)["id"]==o["id"]
                            and reservation_only_render_candidate(latest,allow_unscheduled_story_recovery=True)
                            and claim_marker(latest) is None and field_str(latest,"Render_Status")=="Ready for Render"
                            and field_str(latest,"Timing_Status") in {"Ready","Skipped"}
                            and parse_json_field(field(latest,"Render_Clip_List_JSON"))==clips
                            and field_str(latest,"Voiceover_URL")==field_str(native,"Voiceover_URL"),"render_source_changed_or_fenced")
                        launched=render(output_record_id=rid) or {}
                        results[rid]="native_render_called" if launched.get("processed") else "native_render_deferred"
                    elif ph=="reconcile":
                        latest=client.get_record(PLATFORM_OUTPUTS_TABLE,rid)
                        need(valid() and render_snapshot(latest)["id"]==o["id"]
                            and field(latest,"Do_Not_Publish") is False and not field_str(latest,"Publish_Hold_Reason")
                            and claim_marker(latest)==marker(o),"claim_source_changed_or_fenced")
                        r=render(output_record_id=rid) or {}
                        results[rid]="native_claim_reconcile_called" if r.get("processed") else "native_claim_deferred"
                    elif ph=="harvest":
                        latest=client.get_record(PLATFORM_OUTPUTS_TABLE,rid)
                        need(valid() and render_snapshot(latest)["id"]==o["id"]
                            and field(latest,"Do_Not_Publish") is False and not field_str(latest,"Publish_Hold_Reason")
                            and claim_marker(latest)==marker(o),"harvest_source_changed_or_fenced")
                        harvest(output_record_id=rid,max_runs=1,expected_existing_job_id=o["remotion_job_id"])
                        results[rid]="native_harvest_called"
                    # Never repeat a native call here. Re-read the two scoped claims
                    # and family once; R5's existing independent poller owns follow-up.
                    after=proof(read,stats)
                    need(same_protected(current,after) and valid(),"protected_siblings_or_lease_changed")
                    nextp=after[2][rid]
                    if nextp=="done":results[rid]="factory_verified"
                    elif nextp in ("harvest","reconcile"):results[rid]="native_"+nextp+"_receipt"
                    else:need(nextp=="ready" and results[rid]=="native_render_deferred","native_outcome_unconfirmed")
                    current=after
                    if nextp in ("harvest","done"):guard.mark_progress()
                    if results[rid]=="native_render_deferred":break
        return result_line(results,stats,"bounded_turn_complete")
    except Exception as exc:
        why=str(exc) if isinstance(exc,RuntimeError) and str(exc).replace("_","").isalnum() and len(str(exc))<=80 else type(exc).__name__
        return result_line(results,stats,stage+"_"+why)
    finally:
        if token:existing.return_to_parked(g,RID,token)

def fixture():
    rows=[]
    for rid,(n,plat,typ) in SCOPE.items():
        o={"id":str(n),"airtable_record_id":rid,"output_number":n,"platform":plat,"studio_output_type":typ,
           "content_item_id":"parent_uuid","content_profile_id":"profile_uuid","updated_at":"2026-12-29T06:00:00Z"}
        if rid==HELD:o.update(do_not_publish=True,publish_hold_reason=HOLD_REASON)
        elif rid in SIBLINGS:o.update(render_status="Rendered",output_status="Published",review_status="Approved",final_file_url="master",studio_preview_url="preview")
        else:o.update(do_not_publish=False,auto_publish_enabled=False,output_status="In Production",
                      publish_status="Not Ready",render_status="Waiting in Render Queue")
        rows.append(o)
    return {"id":"request_uuid","airtable_record_id":RID,"request_status":"Promoted","updated_at":"now",
            "promoted_content_item_id":"parent_uuid","job_id":JOB,"job_step":"render",
            "parent":{"id":"parent_uuid","airtable_record_id":PARENT,"content_profile_id":"profile_uuid","production_request_id":"request_uuid","outputs":rows},
            "plans":[{"enabled":True,"production_request_id":"request_uuid","content_item_id":"parent_uuid",
                      "platform_output_id":o["id"],"platform":o["platform"],"output_type":o["studio_output_type"]} for o in rows]}

def selftest():
    import copy
    base=fixture();by=family(base);assert by and len(by)==6
    for rid in TARGETS:assert phase(by[rid],[])=="ready" and rid in cas_path(by[rid])
    for rid in SIBLINGS:
        try:cas_path(by[rid]);raise AssertionError("sibling write authorized")
        except RuntimeError:pass
    for mutate in (
        lambda x:x.update(job_id="other"),
        lambda x:x.update(job_paused="true"),
        lambda x:x["parent"]["outputs"].pop(),
        lambda x:x["plans"][0].update(enabled=False),
        lambda x:x["plans"][1].update(platform_output_id=x["plans"][0]["platform_output_id"]),
        lambda x:x["parent"]["outputs"][0].update(do_not_publish=False),
        lambda x:x["parent"]["outputs"][1].update(render_status="Blocked"),
        lambda x:x["parent"].update(airtable_record_id="other"),
    ):
        bad=copy.deepcopy(base);mutate(bad);assert family(bad) is None
    o=by[next(iter(TARGETS))]
    for k,v in [("do_not_publish",True),("published_at","time"),("scheduled_post_date","time"),("review_hold",True),
                ("auto_publish_enabled",True),("studio_story_receipt","earlier"),("dispatch_count","1"),("remotion_job_id","old")]:
        assert phase({**o,k:v},[]) is None,k
    c={"claim_id":"claim-1","state":"attached","job_id":"job-1"}
    assert phase({**o,"marker":{"claim_id":"claim-1","state":"attached"},"remotion_job_id":"job-1"},[c])=="harvest"
    assert phase(o,[c]) is None and phase(o,[c,c]) is None
    assert phase({**o,"marker":{"claim_id":"claim-1","state":"settled"},"remotion_job_id":"job-1",
                  "render_status":"Rendered","output_status":"Ready for Review","final_file_url":"final","studio_preview_url":"preview"},
                  [{**c,"state":"settled","terminal_status":"completed"}])=="done"
    print("RIVERWALK_STORY_FIXTURE=PASS")

def main():
    from dotenv import load_dotenv
    need((RUNNER/".env").is_file(),"runner_env_missing")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False)
    os.environ["PORT"]="3350"
    need(os.getenv("SUPABASE_URL","").rstrip("/")=="https://vkwvscgisqsbuwagdvtb.supabase.co","wrong_project")
    from airtable.client import AirtableClient
    from studio_produce import workload_governor as g
    import requests
    with requests.Session() as s:
        s.trust_env=False
        res=s.get("http://127.0.0.1:3350/admin/workload",headers={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]},timeout=20,allow_redirects=False)
        res.raise_for_status();need(res.json().get("coordination_store_id")==g.coordination_store_id(),"live_governor_mismatch")
        h=s.get("http://127.0.0.1:3333/health",timeout=10,allow_redirects=False);h.raise_for_status()
        need(h.json().get("ok") is True,"renderer_unhealthy")
    print("RIVERWALK_STORY="+json.dumps(run(AirtableClient())),flush=True)

if __name__=="__main__":
    if sys.argv[1:]==["--self-test"]:selftest()
    elif not sys.argv[1:]:main()
    else:raise SystemExit("invalid_scope")
