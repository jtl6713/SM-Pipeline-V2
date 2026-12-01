"""#3159 pre-due technical evidence only. No output writes, provider calls or scheduling."""
import argparse, hashlib, importlib.util, json, os, re, sys, time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode

def load_core(path):
    spec=importlib.util.spec_from_file_location("qualification",path)
    q=importlib.util.module_from_spec(spec);spec.loader.exec_module(q)
    original=q.request
    def readonly(path,body=None):
        if body is not None: raise ValueError("predue_write_forbidden")
        return original(path)
    q.request=readonly
    return q

def route(reason):
    if reason in {"original_gallery_manifest_missing","gallery_slide_count","gallery_approval_identity_order_changed","gallery_owned_variant_lineage_unverified","gallery_geometry_invalid","gallery_source_ownership_unverified","original_drive_public_bytes_differ","approved_target_duration_mismatch","required_audio_missing","required_audio_silent_or_unverified","approved_geometry_invalid","media_modified_after_approval"}:
        return "quality_media_repair"
    if reason in {"known_remote_or_active_operation","saved_response_requires_reconciliation","local_provider_operation_requires_reconciliation","recent_operation_requires_reconciliation","rolling_tiktok_handoff_requires_reconciliation","rolling_tiktok_existing_handoff_requires_reconciliation","rolling_manual_completion","provider_cooldown"}:
        return "provider_reconciliation"
    if reason in {"original_approval_invalid","original_approval_timestamp_required","frozen_identity_changed","canonical_revision_changed","not_exact_upcoming_slot","original_parent_identity_changed","hold_disable_or_publication","independent_quality_or_provider_hold"}:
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
    # Rotate within each 2h/24h/48h cohort to avoid permanent starvation.
    result=[]
    for lo,hi in [(0,2),(2,24),(24,48)]:
        group=[r for r in candidates if lo*3600<datetime.fromisoformat(r["scheduled_post_date"].replace("Z","+00:00")).timestamp()-now<=hi*3600]
        if group:
            k=(int(now//3600)*7)%len(group)
            result.extend(group[k:]+group[:k])
    return result[:limit]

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
    observed=q.qualification_clock();now=q.stamp(observed)
    profiles=q.request("content_profiles?"+urlencode({"select":"id,airtable_record_id","airtable_record_id":"in.("+",".join(sorted(q.PROFILES))+")","active":"eq.true","limit":"5"}))
    q.require(len(profiles)==4 and {p["airtable_record_id"] for p in profiles}==q.PROFILES,"profile_scope_invalid")
    byid={p["id"]:p["airtable_record_id"] for p in profiles}
    rows=q.request("platform_outputs?"+urlencode({"select":"airtable_record_id,output_number,content_profile_id,platform,platform_output_type,scheduled_post_date,studio_scheduled_at,error_messages,selected_assets,render_clip_list,final_file_url,publish_asset_url","content_profile_id":"in.("+",".join(sorted(byid))+")","review_status":"eq.Approved","output_status":"eq.Approved for Publishing","publish_status":"in.(Ready to Schedule,Ready to Publish)","publish_method":"eq.Automated","auto_publish_enabled":"eq.true","do_not_publish":"eq.false","published_at":"is.null","platform_post_url":"is.null","test_run_id":"is.null","publish_hold_reason":"is.null","error_messages->Studio_3096_Historical_MAE_Receipt":"is.null","error_messages->Studio_3096_Historical_Qualification":"is.null","scheduled_post_date":"gt."+observed,"and":"(scheduled_post_date.lte."+datetime.fromtimestamp(now+48*3600,timezone.utc).isoformat()+")","order":"scheduled_post_date.asc,airtable_record_id.asc","limit":"601"}))
    q.require(isinstance(rows,list) and len(rows)<=600 and len({r["airtable_record_id"] for r in rows})==len(rows),"upcoming_scope_incomplete")
    targets=worklist(rows,now)
    jobs=[]
    for path in list((Path.cwd()/"Services").glob("*/service/data/*jobs*.json"))[:64]:
        q.require(path.stat().st_size<=32*1024*1024,"jobstore_size_budget")
        data=json.loads(path.read_text(encoding="utf-8-sig"));q.require(isinstance(data,list),"jobstore_shape_unverified");jobs.extend(data)
    q.require(len(jobs)<=100000,"jobstore_row_budget")
    serialized=[json.dumps(j,separators=(",",":")) for j in jobs]
    g=GoogleDriveClient();outcomes=[];started=time.monotonic()
    with resource_slot("recovery_media_stage",key="issue3159-predue-evidence",limit=1,wait_seconds=0):
        for t in targets:
            if time.monotonic()-started>600 or not healthy():break
            rid=t["airtable_record_id"];result={"output":t["output_number"],"record_id":rid,"slot":t["scheduled_post_date"],"technical_verified":False}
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
                hashes=q.gallery(r,g,target["profile_id"]) if r["render_status"]=="Native Photo Route" else q.video(r,parent,g,approved)
                latest=q.one("platform_outputs",{"airtable_record_id":"eq."+rid})
                q.require(all(latest.get(k)==r.get(k) for k in q.CAS),"canonical_revision_changed")
                q.require(q.stamp(q.qualification_clock())<q.stamp(target["slot"]),"not_exact_upcoming_slot")
                result.update({"technical_verified":True,"route":"schedule_and_fence_verification","sha256":hashes,"revision_sha256":hashlib.sha256(json.dumps({k:r[k] for k in q.CAS},sort_keys=True,separators=(",",":")).encode()).hexdigest(),"approved_at":approved,"checked_at":checked})
            except ValueError as e:
                result.update({"reason":str(e),"route":route(str(e))})
            except Exception as e:
                result.update({"reason":"bounded_verification_failed_"+type(e).__name__,"route":"verification_required"})
            outcomes.append(result)
    print("ISSUE3159_PREDUE_EVIDENCE="+json.dumps({"observed_at":observed,"source_commit":args.commit,"workflow_run":args.run,"candidate_count":len(rows),"selected":len(targets),"outcomes":outcomes,"output_writes":0,"provider_writes":0,"schedule_writes":0,"publication_authorized":False},separators=(",",":")))

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--core",required=True);p.add_argument("--commit");p.add_argument("--run");p.add_argument("--self-test",action="store_true");a=p.parse_args()
    q=load_core(a.core)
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
        same={"scheduled_post_date":slot,"studio_scheduled_at":"2026-12-02T12:00:00+00:00","platform_output_type":"YouTube Short","final_file_url":"present"}
        assert worklist([same],at)==[]
        missing={**same,"platform_output_type":"Facebook Photo Set","selected_assets":None,"render_clip_list":None}
        assert worklist([missing],at)==[missing]
        missing_video={**same,"final_file_url":None}
        assert worklist([missing_video],at)==[missing_video]
        assert route("known_remote_or_active_operation")=="provider_reconciliation"
        try:q.request("forbidden",{})
        except ValueError as e:assert str(e)=="predue_write_forbidden"
        else:raise AssertionError("mutation allowed")
    else:
        q.require(bool(re.fullmatch(r"[a-f0-9]{40}",a.commit or "")) and bool(re.fullmatch(r"[0-9]+",a.run or "")),"immutable_main_identity_required")
        run(q,a)
