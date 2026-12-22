"""One exact duration-correction reservation. No direct render/publisher launch."""
import datetime, importlib.util, json, os, re, sys, uuid
from pathlib import Path

OUTPUT="831b5b72-0f32-409e-88d8-f2ec41c6bc1e"
ORIGINAL="f2b269c2-4583-4a7e-b88f-5b176d561148"
NEW=str(uuid.uuid5(uuid.NAMESPACE_URL,"smv2/4874/duration/"+OUTPUT+"/"+ORIGINAL))
EXPECTED="2026-12-19T06:17:37.507338+00:00"
RECORD="rechGrfcR9Q8cgnoJ"
COMMIT="755f3e3934e5b594562b51319e1cb0529a8c68df"
HOLD="Recovery fanout requires separate safety verification before publishing."
TARGET="https://vkwvscgisqsbuwagdvtb.supabase.co"
EXACT_PROTOCOL="duration-13010-guarded-qa-v2"
SELECT="id,airtable_record_id,output_number,render_status,do_not_publish,auto_publish_enabled,publish_hold_reason,publish_hold_source,claim_marker:error_messages->Studio_R4_Render_Claim_4403,correction:error_messages->Studio_4874_Duration_Correction"
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def utcnow():return datetime.datetime.now(datetime.timezone.utc)
def canonical_settings(env,local):
    # _rest consumes only these two existing canonical settings. Do not
    # invoke unrelated Flask configuration (notably ambient PORT).
    url=str(env.get("SUPABASE_URL") or "").strip().rstrip("/")
    key=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    need(url==TARGET and url==str(local.get("SUPABASE_URL") or "").strip().rstrip("/") and len(key)>=24 and key==str(local.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip(),"canonical_settings_mismatch")
    return {"supabase_url":url,"supabase_service_role_key":key}
def reservation(rest,proof,now=utcnow):
    at=datetime.datetime.fromisoformat(proof["observed_at"])
    need(proof.get("renderer_commit")==COMMIT and proof.get("source_files_verified")==4 and proof.get("installed_contract_tests")==4 and proof.get("publication_authorized") is False and proof.get("render_requests")==0 and proof.get("direct_supabase_queries")==0 and type(proof.get("capacity",{}).get("available")) is int and proof["capacity"]["available"]>=1 and 0<=(now()-at).total_seconds()<60,"fresh_renderer_capacity_unverified")
    # No discovery, full row read or provider call. The migration locks and
    # validates the exact canonical prior revision, immutable source and hold.
    saved=rest("rpc/studio_4874_reserve_duration_correction_guarded","POST",{
        "p_output_id":OUTPUT,"p_old_claim_id":ORIGINAL,"p_new_claim_id":NEW,
        "p_expected_updated_at":EXPECTED,"p_renderer_commit":COMMIT,"p_verified_at":proof["observed_at"]})
    if not isinstance(saved,dict) or saved.get("accepted") is not True:
        # Do not retry a failed or ambiguous call. A later exact readback
        # must reconcile NEW, the original rejection, and current authority.
        reason=saved.get("reason") if isinstance(saved,dict) else None
        # Only enum-like reviewed guard names; never log response bodies,
        # provider evidence, IDs, URLs or raw exception messages.
        known={"scope_denied","correction_evidence_unverified","output_changed","original_claim_or_source_unverified","rejection_or_hold_fenced","provider_or_schedule_fenced","provider_or_other_owner_fenced","claim_contended"}
        if isinstance(reason,str) and reason in known:raise RuntimeError("reservation_denied_"+reason+"_no_replay")
        raise RuntimeError("reservation_not_accepted_no_replay")
    need(saved.get("output_number")==13010 and saved.get("claim_id")==NEW and saved.get("original_claim_id")==ORIGINAL and saved.get("status")=="reserved_for_native_renderer" and saved.get("publishing_authorized") is False and saved.get("native_claim_revalidated") is True,"reservation_response_unverified_no_replay")
    rows=rest(f"platform_outputs?id=eq.{OUTPUT}&select={SELECT}&limit=1","GET",None)
    need(isinstance(rows,list) and len(rows)==1,"reservation_readback_unverified_no_replay")
    o=rows[0];marker=o.get("claim_marker") or {};r=o.get("correction") or {}
    need(o.get("id")==OUTPUT and o.get("airtable_record_id")==RECORD and o.get("output_number")==13010 and o.get("do_not_publish") is True and o.get("auto_publish_enabled") is False and o.get("publish_hold_reason")==HOLD and o.get("publish_hold_source")=="pipeline" and marker.get("claim_id")==NEW and marker.get("state") in ("claimed","attached","settled") and r.get("original_claim_id")==ORIGINAL and r.get("new_claim_id")==NEW and r.get("renderer_commit")==COMMIT and r.get("publishing_authorized") is False and r.get("creative_approved") is False,"reservation_readback_unverified_no_replay")
    return {"status":"native_claim_reserved","native_claim_revalidated":True,"output_id":13010,"new_claim_id":NEW,"original_claim_id":ORIGINAL,"state":marker["state"],"continued_hold":True,"publishing_authorized":False,"render_requests":0,"supabase_calls":2,"unique_outputs":1}
def exact_policy(flags,preflight_only,protocol):
    # Ordinary terminal-failure rearming is a different, disabled legacy
    # action. Never turn it on or share an active legacy retry owner. The
    # exact separately reviewed guarded RPC can only reserve this one
    # rejected-completed case under the explicit protocol. Native claimed
    # reconciliation uses the render trial, not the ordinary rearm flag.
    return (preflight_only or protocol==EXACT_PROTOCOL) and flags.get("canonical_target") is True and flags.get("governor_enabled") is True and flags.get("admission_paused") is False and flags.get("render_trial_enabled") is True and flags.get("ordinary_failed_rearm_enabled") is False and flags.get("file_failed_rearm_declared_true") is False
def fixture():
    f={"canonical_target":True,"governor_enabled":True,"admission_paused":False,"render_trial_enabled":True,"ordinary_failed_rearm_enabled":False,"file_failed_rearm_declared_true":False}
    assert exact_policy(f,True,None) and exact_policy(f,False,EXACT_PROTOCOL)
    assert not exact_policy(f,False,None) and not exact_policy({**f,"ordinary_failed_rearm_enabled":True},False,EXACT_PROTOCOL) and not exact_policy({**f,"render_trial_enabled":False},False,EXACT_PROTOCOL) and not exact_policy({**f,"admission_paused":True},False,EXACT_PROTOCOL)
    cfg={"SUPABASE_URL":TARGET,"SUPABASE_SERVICE_ROLE_KEY":"fixture-key-not-secret-0123456789"}
    assert canonical_settings({**cfg,"PORT":"invalid-ops-port"},cfg)["supabase_url"]==TARGET
    try:canonical_settings(cfg,{**cfg,"SUPABASE_SERVICE_ROLE_KEY":"different-fixture-key-0123456789"})
    except RuntimeError:pass
    else:raise AssertionError("mismatched canonical identity")
    instant=utcnow()
    p={"observed_at":instant.isoformat(),"renderer_commit":COMMIT,"source_files_verified":4,"installed_contract_tests":4,"publication_authorized":False,"render_requests":0,"direct_supabase_queries":0,"capacity":{"available":1}}
    saved={"accepted":True,"output_number":13010,"claim_id":NEW,"original_claim_id":ORIGINAL,"status":"reserved_for_native_renderer","publishing_authorized":False,"native_claim_revalidated":True}
    row={"id":OUTPUT,"airtable_record_id":RECORD,"output_number":13010,"do_not_publish":True,"auto_publish_enabled":False,"publish_hold_reason":HOLD,"publish_hold_source":"pipeline","claim_marker":{"claim_id":NEW,"state":"claimed"},"correction":{"original_claim_id":ORIGINAL,"new_claim_id":NEW,"renderer_commit":COMMIT,"publishing_authorized":False,"creative_approved":False}}
    calls=[]
    def rest(path,method,body):
        calls.append((path,method,body))
        return saved if method=="POST" else [row]
    assert reservation(rest,p,lambda:instant)["unique_outputs"]==1
    assert len(calls)==2 and calls[0][2]["p_expected_updated_at"]==EXPECTED and calls[0][2]["p_new_claim_id"]==NEW and "select=*" not in calls[1][0]
    for bad in ({**p,"capacity":{"available":0}},{**p,"observed_at":(instant-datetime.timedelta(minutes=2)).isoformat()}):
        calls.clear()
        try:reservation(rest,bad,lambda:instant)
        except RuntimeError:pass
        else:raise AssertionError("unsafe proof admitted")
        assert calls==[]
    calls.clear()
    def denied(path,method,body):
        calls.append(method);return {"accepted":False}
    try:reservation(denied,p,lambda:instant)
    except RuntimeError as exc:assert str(exc)=="reservation_not_accepted_no_replay"
    else:raise AssertionError("denied reservation accepted")
    assert calls==["POST"]
    calls.clear()
    def denied_reason(path,method,body):
        calls.append(method);return {"accepted":False,"reason":"original_claim_or_source_unverified"}
    try:reservation(denied_reason,p,lambda:instant)
    except RuntimeError as exc:assert str(exc)=="reservation_denied_original_claim_or_source_unverified_no_replay"
    else:raise AssertionError("guard denial accepted")
    assert calls==["POST"]
    row["do_not_publish"]=False
    try:reservation(rest,p,lambda:instant)
    except RuntimeError:pass
    else:raise AssertionError("hold removal accepted")
    print("FAILED4874_RESERVATION_FIXTURE_PASS")
PHASE="startup"
def phase(value):
    global PHASE
    PHASE=value

def main(preflight_only=False,protocol=None):
    need(preflight_only or protocol==EXACT_PROTOCOL,"exact_protocol_unarmed")
    phase("proof_import")
    # Ops installs both reviewed exact files under the same checksum-pinned
    # temporary directory. No user-controlled import or output selection.
    p=Path(__file__).with_name("recovery-failed-duration-proof-4874.py")
    spec=importlib.util.spec_from_file_location("duration_proof_4874",p)
    need(spec is not None and spec.loader is not None,"proof_module_missing")
    proof=importlib.util.module_from_spec(spec);spec.loader.exec_module(proof)
    root=(proof.ROOT/"pipeline-runner"/"service").resolve()
    need(root.is_dir() and (root/"config.py").is_file(),"canonical_runner_unavailable")
    sys.path.insert(0,str(root))
    phase("runner_config_import")
    import config # native .env initialization only
    from dotenv import dotenv_values
    phase("native_governor_import")
    from studio_produce import workload_governor as governor
    phase("native_supabase_import")
    from supabase_pipeline import _rest,studio_write_source
    phase("native_render_import")
    from render.concurrent_claim import trial_enabled
    phase("canonical_settings_projection")
    local=dotenv_values(root/".env")
    settings=canonical_settings(os.environ,local)
    phase("native_recovery_flags")
    flags={"canonical_target":studio_write_source(settings)=="supabase" and settings.get("supabase_url")==TARGET,
       "governor_enabled":governor.enabled(),"admission_paused":governor.admission_paused(),
       "render_trial_enabled":trial_enabled(),"ordinary_failed_rearm_enabled":os.getenv("STUDIO_CONCURRENT_RENDER_RECOVERY","").lower()=="true",
       "file_failed_rearm_declared_true":str(local.get("STUDIO_CONCURRENT_RENDER_RECOVERY") or "").lower()=="true",
       "process_trial_override_present":"STUDIO_CONCURRENT_RENDER_TRIAL" in os.environ,
       "file_trial_override_present":"STUDIO_CONCURRENT_RENDER_TRIAL" in local}
    if preflight_only:
        print("FAILED4874_POLICY="+json.dumps(flags,separators=(",",":")),flush=True)
    need(exact_policy(flags,preflight_only,protocol),"exact_duration_policy_unavailable")
    phase("governor_path")
    need(governor.database_path().is_file(),"governor_store_unavailable")
    # The native resource_slot yields only after acquiring its lease; this
    # non-exact-preparation scope intentionally does not expose the token.
    phase("governor_lease")
    with governor.resource_slot("render_failed_rearm_4403",limit=1,wait_seconds=0):
        need(governor.enabled(),"governor_lease_unverified")
        phase("live_renderer_and_runner")
        live,store=proof.live_proof()
        phase("governor_identity")
        need(governor.coordination_store_id()==store and not governor.admission_paused(),"shared_governor_unverified")
        if preflight_only:
            print("FAILED4874_PREFLIGHT="+json.dumps({"status":"governed_preflight_verified","available":live["capacity"]["available"],"source_files":live["source_files_verified"],"frame_tests":live["installed_contract_tests"],"supabase_calls":0,"render_requests":0,"publishing_authorized":False},separators=(",",":")),flush=True)
            return
        phase("reservation_and_readback")
        def rest(path,method,body):
            return _rest(settings,path,method,body,prefer="return=representation")
        result=reservation(rest,live)
    print("FAILED4874_RESERVATION="+json.dumps(result,separators=(",",":")),flush=True)
if __name__=="__main__":
    try:
        if sys.argv[1:]==["--self-test"]:fixture()
        elif sys.argv[1:]==["--preflight"]:main(preflight_only=True)
        elif sys.argv[1:]==["--reserve-13010-duration-qa-v2"]:main(protocol=EXACT_PROTOCOL)
        else:raise RuntimeError("invalid_arguments")
    except Exception as exc:
        msg=str(exc)
        print("FAILED4874_RESERVATION_BLOCKED="+PHASE+"__"+(msg if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z_]+",msg) else type(exc).__name__),flush=True)
        sys.exit(1)
