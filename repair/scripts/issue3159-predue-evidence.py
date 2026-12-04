"""#3159 pre-due audit; optional protected CAS evidence only, never scheduling or provider writes."""
import argparse, hashlib, importlib.util, json, os, re, sys, time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode

def load_core(path, allow_qualification=False, allow_heartbeat=False):
    spec=importlib.util.spec_from_file_location("qualification",path)
    q=importlib.util.module_from_spec(spec);spec.loader.exec_module(q)
    original=q.request
    def readonly(path,body=None):
        if body is not None and not ((allow_qualification and path=="rpc/studio_3159_predue_qualify") or (allow_heartbeat and path=="rpc/studio_3159_record_predue_heartbeat")): raise ValueError("predue_write_forbidden")
        return original(path) if body is None else original(path,body)
    q.request=readonly
    return q

def approved_caption_ready(r):
    # Match historicalSafety's downstream nonblank output_caption contract.
    # Do not substitute parent text or generate a new, unapproved caption.
    return isinstance(r.get("output_caption"),str) and bool(r["output_caption"].strip())

def corrective_candidate(r,now,due):
    b=r.get("error_messages") or {}
    if r.get("publish_hold_set_at") or r.get("publish_hold_released_at") or r.get("publish_retry_eligible") is False:return False
    if not now+30*60<due<=now+48*3600 or b.get("SM_Factory_Supabase_Approval_Receipt") is not None:return False
    if str(b.get("Studio_Publish_Dispatch_Note") or "").lower().startswith("held until "):return False
    if any(b.get(k) not in (None,"") for k in ("Publish_Started_At","Last_Publish_Attempt_At","IG_Story_Last_Attempt_At","Publish_Error_Stage","Publish_Error_Message","Manual_Completion_Status")):return False
    if any(re.search(r"attempt_count$",k,re.I) and v is not None and str(v)!="" and not re.fullmatch(r"0+",str(v)) for k,v in b.items()):return False
    d=b.get("Studio_Publish_Dispatch_At")
    typed=r.get("studio_scheduled_at")
    try:
        if typed is not None and (not isinstance(typed,str) or not d or datetime.fromisoformat(typed.replace("Z","+00:00")).timestamp()!=due):return False
        if d and (not isinstance(d,str) or datetime.fromisoformat(d.replace("Z","+00:00")).timestamp()>now-3600):return False
    except (ValueError,TypeError,OverflowError,AttributeError):return False
    return True

def route(reason):
    if reason in {"original_gallery_manifest_missing","gallery_slide_count","gallery_approval_identity_order_changed","gallery_owned_variant_lineage_unverified","gallery_geometry_invalid","gallery_source_ownership_unverified","original_drive_public_bytes_differ","approved_target_duration_mismatch","required_audio_missing","required_audio_silent_or_unverified","approved_geometry_invalid","media_modified_after_approval"}:
        return "quality_media_repair"
    if reason in {"known_remote_or_active_operation","saved_response_requires_reconciliation","local_provider_operation_requires_reconciliation","recent_operation_requires_reconciliation","rolling_tiktok_handoff_requires_reconciliation","rolling_tiktok_existing_handoff_requires_reconciliation","rolling_manual_completion","provider_cooldown"}:
        return "provider_reconciliation"
    if reason in {"approved_caption_missing","original_approval_invalid","original_approval_timestamp_required","frozen_identity_changed","canonical_revision_changed","not_exact_upcoming_slot","original_parent_identity_changed","hold_disable_or_publication","independent_quality_or_provider_hold"}:
        return "approval_or_schedule_owner"
    return "verification_required"

def worklist(rows,now,limit=12):
    # Old schedules with missing Studio clocks or old dispatch evidence first.
    candidates=[]
    for r in rows:
        due=datetime.fromisoformat(r["scheduled_post_date"].replace("Z","+00:00")).timestamp()
        if not now<due<=now+48*3600: raise ValueError("invalid_upcoming_scope")
        b=r.get("error_messages") or {}
        clock=r.get("studio_scheduled_at")
        clock_matches=bool(clock) and datetime.fromisoformat(clock.replace("Z","+00:00")).timestamp()==due
        gallery=r.get("platform_output_type") in {"Instagram Carousel","Facebook Photo Set","TikTok Slideshow"}
        missing_manifest=gallery and (not r.get("selected_assets") or not r.get("render_clip_list"))
        missing_video=not gallery and not r.get("final_file_url") and not r.get("publish_asset_url")
        if clock_matches and not b.get("Studio_Publish_Dispatch_At") and not missing_manifest and not missing_video:continue
        candidates.append(r)
    # Reserve half of the existing governor-bounded batch for candidates
    # that can actually enter the existing corrective CAS. Prefer earliest
    # deadlines while they still have the required lead. This is selection,
    # not authorization: full canonical/media/operation checks still follow.
    def deadline(r):
        return datetime.fromisoformat(r["scheduled_post_date"].replace("Z","+00:00")).timestamp()
    actionable=sorted((r for r in candidates if corrective_candidate(r,now,deadline(r))),
                      key=lambda r:(deadline(r),r.get("airtable_record_id") or ""))
    repair_first=actionable[:max(1,limit//2)] if limit>0 else []
    actionable_ids={id(r) for r in actionable}
    selected={id(r) for r in repair_first}
    # Preserve bounded diagnostic coverage, including otherwise ineligible
    # imminent risks; rotate every 15-minute cycle instead of every hour.
    # If fewer diagnostic candidates exist, fill the remainder with repairs.
    result=list(repair_first)
    for lo,hi in [(0,2),(2,24),(24,48)]:
        group=[r for r in candidates if id(r) not in actionable_ids and lo*3600<deadline(r)-now<=hi*3600]
        if group:
            k=(int(now//900)*7)%len(group)
            result.extend(group[k:]+group[:k])
    result.extend(r for r in actionable if id(r) not in selected)
    return result[:limit]

def record_heartbeat(q,args,observed,state,selected=None,inspected=None,writes=None):
    payload={"p_workflow_run":args.run,"p_source_commit":args.commit,"p_observed_at":observed,"p_state":state,
        "p_selected":selected,"p_inspected":inspected,"p_qualification_writes":writes}
    rows=q.request("rpc/studio_3159_record_predue_heartbeat",payload)
    phase="started" if state=="started" else "finished"
    q.require(isinstance(rows,list) and len(rows)==1,"durable_qualification_heartbeat_unconfirmed")
    row=rows[0]
    q.require(row["workflow_run"]==args.run and row["source_commit"]==args.commit and row["phase"]==phase and row["state"]==state
        and q.stamp(row["observed_at"])==q.stamp(observed)
        and row["selected"]==selected and row["inspected"]==inspected and row["qualification_writes"]==writes,
        "durable_qualification_heartbeat_readback_failed")

# Local execution IDs use a reserved 20-digit 9-prefix namespace, never a
# fabricated GitHub Actions run ID. Both hosts use the same protected writer.
LOCAL_RUN_RE = re.compile(r"9[0-9]{19}")

def catchup_decision(rows, now):
    """Safe retry only before an admitted run or after an unambiguous finish."""
    if not isinstance(rows,list) or len(rows)>1:
        return "invalid_heartbeat"
    if not rows:
        return "missing"
    r=rows[0]
    if not isinstance(r,dict):
        return "invalid_heartbeat"
    try:
        observed=datetime.fromisoformat(r["observed_at"].replace("Z","+00:00")).timestamp()
        recorded=datetime.fromisoformat(r["recorded_at"].replace("Z","+00:00")).timestamp()
    except (KeyError,TypeError,ValueError,AttributeError,OverflowError):
        return "invalid_heartbeat"
    if not re.fullmatch(r"[0-9]{1,20}",str(r.get("workflow_run",""))) or not re.fullmatch(r"[a-f0-9]{40}",str(r.get("source_commit",""))):
        return "invalid_heartbeat"
    age=now-recorded
    if age<0 or observed>recorded+5 or recorded-observed>1800:
        return "invalid_heartbeat"
    state,phase=r.get("state"),r.get("phase")
    counts=[r.get(k) for k in ("selected","inspected","qualification_writes")]
    if phase=="started" and state=="started" and counts==[None,None,None]:
        return "stalled_requires_reconciliation" if age>20*60 else "running"
    if phase!="finished" or state not in ("complete","partial","unconfirmed") or any(type(x) is not int for x in counts):
        return "invalid_heartbeat"
    selected,inspected,writes=counts
    if not 0<=writes<=inspected<=selected<=12:
        return "invalid_heartbeat"
    if state=="unconfirmed":
        return "unconfirmed_requires_reconciliation"
    if state=="complete":
        return ("stale" if age>=20*60 else "fresh") if inspected==selected else "invalid_heartbeat"
    return ("partial_retry" if age>=30*60 else "partial_cooldown") if inspected<selected else "invalid_heartbeat"

def run(q,args):
    from dotenv import load_dotenv
    load_dotenv(q.BASE/".env",override=False);q.bootstrap_port();sys.path.insert(0,str(q.BASE))
    q.require(os.environ["SUPABASE_URL"].rstrip("/")==q.PROJECT,"wrong_canonical_project")
    from integrations.google_drive import GoogleDriveClient
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    import requests
    healthy=lambda:enabled() and not recovery_read_only_active() and not circuit_open()
    q.require(healthy(),"governor_unavailable")
    h=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    q.require(h.get("ok") is True and h.get("studio_write_source")=="supabase" and h.get("studio_runner_output_read_source")=="supabase","canonical_runner_unverified")
    # The exact same cross-process governor lease covers admission, heartbeat
    # and all qualification writes for both GitHub/Ops and local recovery.
    # An unavailable lease must never overwrite another owner's liveness.
    with resource_slot("recovery_media_stage",key="issue3159-predue-evidence",limit=1,wait_seconds=0):
        q.require(healthy(),"governor_unavailable_after_admission")
        observed=q.qualification_clock()
        if args.durable_heartbeat:
            rows=q.request("studio_3159_predue_heartbeat?select=workflow_run,source_commit,phase,state,observed_at,recorded_at,selected,inspected,qualification_writes&order=recorded_at.desc,phase.asc,workflow_run.desc&limit=1")
            decision=catchup_decision(rows,q.stamp(observed))
            if args.catch_up and decision not in ("missing","stale","partial_retry"):
                print("ISSUE3159_LOCAL_CATCHUP="+json.dumps({"status":"not_admitted","reason":decision},separators=(",",":")))
                return
            # The normal Actions owner must not supersede an unknown local
            # predecessor either. A fresh/complete normal cadence is allowed.
            q.require(decision not in ("invalid_heartbeat","running","stalled_requires_reconciliation","unconfirmed_requires_reconciliation"),"prior_qualification_requires_reconciliation")
        run_admitted(q,args,healthy,observed,GoogleDriveClient)

def run_admitted(q,args,healthy,observed,GoogleDriveClient):
    now=q.stamp(observed)
    if args.durable_heartbeat:record_heartbeat(q,args,observed,'started')
    profiles=q.request("content_profiles?"+urlencode({"select":"id,airtable_record_id","airtable_record_id":"in.("+",".join(sorted(q.PROFILES))+")","active":"eq.true","limit":"5"}))
    q.require(len(profiles)==4 and {p["airtable_record_id"] for p in profiles}==q.PROFILES,"profile_scope_invalid")
    byid={p["id"]:p["airtable_record_id"] for p in profiles}
    rows=q.request("platform_outputs?"+urlencode({"select":"airtable_record_id,output_number,content_profile_id,platform,platform_output_type,scheduled_post_date,studio_scheduled_at,publish_hold_set_at,publish_hold_released_at,publish_retry_eligible,error_messages,selected_assets,render_clip_list,final_file_url,publish_asset_url","content_profile_id":"in.("+",".join(sorted(byid))+")","review_status":"eq.Approved","output_status":"eq.Approved for Publishing","publish_status":"in.(Ready to Schedule,Ready to Publish)","publish_method":"eq.Automated","auto_publish_enabled":"eq.true","do_not_publish":"eq.false","published_at":"is.null","platform_post_url":"is.null","test_run_id":"is.null","publish_hold_reason":"is.null","error_messages->Studio_3096_Historical_MAE_Receipt":"is.null","error_messages->Studio_3096_Historical_Qualification":"is.null","scheduled_post_date":"gt."+observed,"and":"(scheduled_post_date.lte."+datetime.fromtimestamp(now+48*3600,timezone.utc).isoformat()+")","order":"scheduled_post_date.asc,airtable_record_id.asc","limit":"601"}))
    q.require(isinstance(rows,list) and len(rows)<=600 and len({r["airtable_record_id"] for r in rows})==len(rows),"upcoming_scope_incomplete")
    targets=worklist(rows,now)
    jobs=[]
    for path in list((Path.cwd()/"Services").glob("*/service/data/*jobs*.json"))[:64]:
        q.require(path.stat().st_size<=32*1024*1024,"jobstore_size_budget")
        data=json.loads(path.read_text(encoding="utf-8-sig"));q.require(isinstance(data,list),"jobstore_shape_unverified");jobs.extend(data)
    q.require(len(jobs)<=100000,"jobstore_row_budget")
    serialized=[json.dumps(j,separators=(",",":")) for j in jobs]
    g=GoogleDriveClient();outcomes=[];started=time.monotonic();qualification_writes=0
    for t in targets:
        if time.monotonic()-started>600 or not healthy():break
        rid=t["airtable_record_id"];result={"output":t["output_number"],"record_id":rid,"slot":t["scheduled_post_date"],"technical_verified":False};mutation_entered=False
        try:
            r=q.one("platform_outputs",{"airtable_record_id":"eq."+rid})
            target={"record_id":rid,"output":t["output_number"],"profile_id":byid[t["content_profile_id"]],"platform":t["platform"],"slot":t["scheduled_post_date"]}
            q.require(r["content_profile_id"]==t["content_profile_id"],"frozen_identity_changed")
            checked=q.qualification_clock()
            approved=q.preflight(r,target,target["profile_id"],q.stamp(checked),upcoming_evidence_only=True)
            q.rolling_preflight(r)
            q.require(not any(rid in j for j in serialized),"local_provider_operation_requires_reconciliation")
            parent=q.one("content_items",{"id":"eq."+r["content_item_id"]},"id,airtable_record_id,extras")
            q.require(r.get("content_item_airtable_id")==parent["airtable_record_id"],"original_parent_identity_changed")
            q.require(r["render_status"] in {"Rendered","Native Photo Route"},"media_not_ready")
            q.require(approved_caption_ready(r),"approved_caption_missing")
            hashes=q.gallery(r,g,target["profile_id"]) if r["render_status"]=="Native Photo Route" else q.video(r,parent,g,approved)
            latest=q.one("platform_outputs",{"airtable_record_id":"eq."+rid})
            q.require(all(latest.get(k)==r.get(k) for k in q.CAS),"canonical_revision_changed")
            q.require(q.stamp(q.qualification_clock())<q.stamp(target["slot"]),"not_exact_upcoming_slot")
            result.update({"technical_verified":True,"route":"schedule_and_fence_verification","sha256":hashes,"revision_sha256":hashlib.sha256(json.dumps({k:r[k] for k in q.CAS},sort_keys=True,separators=(",",":")).encode()).hexdigest(),"approved_at":approved,"checked_at":checked})
            observed_now=q.qualification_clock()
            if args.qualify_predue and healthy() and corrective_candidate(r,q.stamp(observed_now),q.stamp(target["slot"])):
                proof={"version":"3159-predue-qualification-v1","authorization_scope":"3159-prevention-owner-directive",
                    "scope_source":"predue_canonical_future","original_studio_scheduled_at":r["studio_scheduled_at"],
                    "output_record_id":rid,"profile_record_id":target["profile_id"],"historical_nonpublication_proved":False,
                    "provider_disposition":"no_known_success_or_active_operation","source_commit":args.commit,"workflow_run":args.run,
                    "checked_at":observed_now,"original_scheduled_at":r["scheduled_post_date"],"original_approval_at":approved,
                    "media":{k:r[k] for k in q.MEDIA},"original_history":r["error_messages"],
                    "technical":{"original_approved_revision":True,"full_decode":True,"geometry_duration_audio":True,"source_ownership":True,"sha256":hashes}}
                mutation_entered=True
                result["qualification_state"]="unconfirmed"
                changed=q.request("rpc/studio_3159_predue_qualify",{"p_expected":{k:r[k] for k in q.CAS},"p_evidence":proof})
                q.require(isinstance(changed,list) and len(changed)==1 and changed[0]["id"]==r["id"],"predue_qualification_cas_unverified")
                after=q.one("platform_outputs",{"airtable_record_id":"eq."+rid})
                q.require(after["error_messages"].get(q.KEY)==proof and all(after.get(k)==r.get(k) for k in q.CAS if k not in {"updated_at","error_messages"}),"predue_qualification_readback_failed")
                qualification_writes+=1
                result["qualification_state"]="committed"
                result["route"]="guarded_atomic_schedule_correction"
        except ValueError as e:
            result.update({"reason":str(e),"route":route(str(e))})
        except Exception as e:
            result.update({"reason":"bounded_verification_failed_"+type(e).__name__,"route":"verification_required"})
        outcomes.append(result)
        if mutation_entered and result.get("qualification_state")!="committed":break
    if args.durable_heartbeat:
        state="unconfirmed" if any(o.get("qualification_state")=="unconfirmed" for o in outcomes) else "complete" if len(outcomes)==len(targets) else "partial"
        record_heartbeat(q,args,observed,state,len(targets),len(outcomes),qualification_writes)
    print("ISSUE3159_PREDUE_EVIDENCE="+json.dumps({"observed_at":observed,"source_commit":args.commit,"workflow_run":args.run,"candidate_count":len(rows),"selected":len(targets),"outcomes":outcomes,"output_writes":qualification_writes,"qualification_writes":qualification_writes,"provider_writes":0,"schedule_writes":0,"publication_authorized":False},separators=(",",":")))

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--core",required=True);p.add_argument("--commit");p.add_argument("--run");p.add_argument("--self-test",action="store_true");p.add_argument("--qualify-predue",action="store_true");p.add_argument("--durable-heartbeat",action="store_true");p.add_argument("--catch-up",action="store_true");a=p.parse_args()
    if a.durable_heartbeat and not a.qualify_predue: p.error("durable heartbeat requires activated qualification")
    if a.catch_up and (not a.durable_heartbeat or not a.qualify_predue or not LOCAL_RUN_RE.fullmatch(a.run or "") or a.self_test): p.error("local catch-up requires reserved execution identity and active heartbeat")
    q=load_core(a.core,allow_qualification=a.qualify_predue and not a.self_test,allow_heartbeat=a.durable_heartbeat and not a.self_test)
    if a.self_test:
        q.selftest()
        # Future verification is explicitly opt-in and still excludes changed
        # schedules, active holds, remote operations, and expired slots.
        slot="2026-12-02T12:00:00Z";at=q.stamp("2026-12-02T11:00:00Z")
        t={"record_id":"recAAAAAAAAAAAAAA","output":9,"profile_id":"recT2rbKX3MF7cVFU","platform":"YouTube","slot":slot}
        row={"airtable_record_id":t["record_id"],"output_number":9,"platform":"YouTube","review_status":"Approved","output_status":"Approved for Publishing","publish_status":"Ready to Schedule","publish_method":"Automated","do_not_publish":False,"auto_publish_enabled":True,"scheduled_post_date":slot,"error_messages":{"Review_Decision_At":"2026-11-19T12:00:00Z"}}
        assert q.preflight(row,t,t["profile_id"],at,upcoming_evidence_only=True)=="2026-11-19T12:00:00Z"
        cases=[(row,t,at,False),({**row,"publish_hold_reason":"owner"},t,at,True),({**row,"error_messages":{**row["error_messages"],"YouTube_Video_ID":"existing"}},t,at,True),(row,{**t,"slot":"2026-12-02T13:00:00Z"},at,True),(row,t,q.stamp(slot),True),(row,t,at-49*3600,True)]
        for candidate,target,clock,upcoming in cases:
            try:q.preflight(candidate,target,t["profile_id"],clock,upcoming_evidence_only=upcoming)
            except ValueError:pass
            else:raise AssertionError("unsafe future evidence candidate admitted")
        assert route("approved_target_duration_mismatch")=="quality_media_repair"
        assert route("approved_caption_missing")=="approval_or_schedule_owner"
        for caption in (None,""," \t\n"):
            assert not approved_caption_ready({"output_caption":caption})
        assert approved_caption_ready({"output_caption":"Approved original caption"})
        same={"scheduled_post_date":slot,"studio_scheduled_at":"2026-12-02T12:00:00+00:00","platform_output_type":"YouTube Short","final_file_url":"present"}
        assert worklist([same],at)==[]
        missing={**same,"platform_output_type":"Facebook Photo Set","selected_assets":None,"render_clip_list":None}
        assert worklist([missing],at)==[missing]
        missing_video={**same,"final_file_url":None}
        assert worklist([missing_video],at)==[missing_video]
        # A technically inspectable row is not necessarily correctable.
        # Under a full queue of blockers, reserve six of twelve for actual
        # repair candidates, earliest first; still inspect six diagnostic rows.
        def risk(i,minutes,correctable):
            return {**same,"airtable_record_id":"rec"+str(i).zfill(14),
                    "scheduled_post_date":datetime.fromtimestamp(at+minutes*60,timezone.utc).isoformat(),
                    "studio_scheduled_at":None if correctable else slot,
                    "error_messages":{"Studio_Publish_Dispatch_At":"2026-11-20T00:00:00Z"},
                    "publish_retry_eligible":True}
        blocked=[risk(i,10+i,False) for i in range(1,16)]
        actionable=[risk(i,40+i-20,True) for i in range(20,32)]
        chosen=worklist(blocked+list(reversed(actionable)),at)
        assert len(chosen)==12 and chosen[:6]==actionable[:6]
        assert len({r["airtable_record_id"] for r in chosen})==12
        assert all(r in blocked for r in chosen[6:])
        assert worklist(blocked,at)==worklist(blocked,at)
        assert len(worklist(blocked+actionable,at,limit=0))==0
        assert worklist(actionable,at)==actionable
        assert len(worklist(blocked[:1]+actionable,at))==12
        assert blocked[0] in worklist(blocked[:1]+actionable,at)
        assert route("known_remote_or_active_operation")=="provider_reconciliation"
        event={"workflow_run":"42","source_commit":"a"*40,"phase":"finished","state":"complete","observed_at":slot,"recorded_at":slot,"selected":0,"inspected":0,"qualification_writes":0}
        t0=q.stamp(slot)
        assert catchup_decision([],t0)=="missing"
        assert catchup_decision([event],t0+20*60-1)=="fresh"
        assert catchup_decision([event],t0+20*60)=="stale"
        partial={**event,"state":"partial","selected":12,"inspected":4,"qualification_writes":2}
        assert catchup_decision([partial],t0+1799)=="partial_cooldown"
        assert catchup_decision([partial],t0+1800)=="partial_retry"
        assert catchup_decision([{**event,"state":"unconfirmed"}],t0+9999)=="unconfirmed_requires_reconciliation"
        assert catchup_decision([{**event,"phase":"started","state":"started","selected":None,"inspected":None,"qualification_writes":None}],t0+1201)=="stalled_requires_reconciliation"
        assert catchup_decision([{**event,"inspected":2}],t0+9999)=="invalid_heartbeat"
        assert catchup_decision([event],t0-1)=="invalid_heartbeat"
        assert LOCAL_RUN_RE.fullmatch("90000000000000000001")
        assert not LOCAL_RUN_RE.fullmatch("46806897391")
        future={**row,"studio_scheduled_at":None}
        assert corrective_candidate(future,at,q.stamp(slot))
        assert not corrective_candidate({**future,"studio_scheduled_at":slot},at,q.stamp(slot))
        typed={**future,"studio_scheduled_at":"2026-12-02T12:00:00+00:00","error_messages":{**future["error_messages"],"Studio_Publish_Dispatch_At":"2026-12-02T09:00:00Z"}}
        assert corrective_candidate(typed,at,q.stamp(slot))
        assert not corrective_candidate({**typed,"studio_scheduled_at":"2026-12-02T12:01:00Z"},at,q.stamp(slot))
        assert not corrective_candidate({**typed,"studio_scheduled_at":"invalid"},at,q.stamp(slot))
        assert not corrective_candidate({**typed,"error_messages":{"Studio_Publish_Dispatch_At":"2026-12-02T10:30:00Z"}},at,q.stamp(slot))
        assert not corrective_candidate({**typed,"error_messages":{**typed["error_messages"],"Publish_Attempt_Count":1}},at,q.stamp(slot))
        assert not corrective_candidate({**typed,"error_messages":{"Studio_Publish_Dispatch_At":"invalid"}},at,q.stamp(slot))
        assert not corrective_candidate({**future,"error_messages":{"Publish_Attempt_Count":1}},at,q.stamp(slot))
        assert not corrective_candidate({**future,"error_messages":{"Studio_Publish_Dispatch_Note":"held until "+slot}},at,q.stamp(slot))
        try:q.request("forbidden",{})
        except ValueError as e:assert str(e)=="predue_write_forbidden"
        else:raise AssertionError("mutation allowed")
    else:
        q.require(bool(re.fullmatch(r"[a-f0-9]{40}",a.commit or "")) and bool(re.fullmatch(r"[0-9]+",a.run or "")),"immutable_main_identity_required")
        run(q,a)
