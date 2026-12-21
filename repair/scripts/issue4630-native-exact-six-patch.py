"""#4630 exact six held galleries, verified metadata only.
Proof: protected run 50724106187 (job 156522912788).
Do not approve, schedule, release a hold, stage slides, contact Meta or replay
an accepted/ambiguous mutation. Every PATCH is revision conditional.
"""
import argparse, datetime, json, os, re, sys
from pathlib import Path
from urllib.parse import urlencode

TARGETS=[
  {
    "id": "7c52c58b-9bab-4620-989e-c7abb9d1bf10",
    "num": 10356,
    "platform": "Instagram",
    "profile": "3d0d5221-9e53-4513-972c-67b70963a97d",
    "revision": "2026-11-21T23:56:09.93594+00:00",
    "hashes": [
      "42e514cf5e8e544bf51cfaee7fa8208e862640c675089ff597aa23ac9a30b1ea",
      "5fe046d3b7ac3b9db32910d38af4c7d09a54a49b0526532ce594e1e3795e31f5",
      "148499b6184152372b03d8dc71a30497d642942003b820f513c57502e0c7a881",
      "660f00e574596e32f7321596fb9e721a81eba35df7349a9ebd65ac60b42ea43d"
    ]
  },
  {
    "id": "a7cab5b2-a71a-45ce-ba27-9e2073107570",
    "num": 10768,
    "platform": "Facebook",
    "profile": "aa4b857d-e588-46aa-97ba-77cdd3c25dff",
    "revision": "2026-11-21T23:56:09.99781+00:00",
    "hashes": [
      "97eaf5464894ecf4cd25653037a995a4f044930adfa3a2afd68f7cf1db2e021e",
      "b8ae2b941625a307fe2370d708ae07d0617514d61c7e5e70d3132ee76e3b7f07",
      "92068203edd9ce9b8d00da8a72b591f28ec19d54300f607857ce5e57950cfb6a",
      "aa7be56d02431ec3f83628ea2900ffc9c81eff9fd268e4699e55c20250c78009"
    ]
  },
  {
    "id": "bbae45d8-a77e-4d5e-857b-5ac331d014df",
    "num": 10769,
    "platform": "Instagram",
    "profile": "aa4b857d-e588-46aa-97ba-77cdd3c25dff",
    "revision": "2026-11-21T23:56:10.004588+00:00",
    "hashes": [
      "97eaf5464894ecf4cd25653037a995a4f044930adfa3a2afd68f7cf1db2e021e",
      "b8ae2b941625a307fe2370d708ae07d0617514d61c7e5e70d3132ee76e3b7f07",
      "92068203edd9ce9b8d00da8a72b591f28ec19d54300f607857ce5e57950cfb6a",
      "aa7be56d02431ec3f83628ea2900ffc9c81eff9fd268e4699e55c20250c78009"
    ]
  },
  {
    "id": "ae03ef52-ccdf-4a6a-87d1-cc24118c2544",
    "num": 10782,
    "platform": "Facebook",
    "profile": "aa4b857d-e588-46aa-97ba-77cdd3c25dff",
    "revision": "2026-11-21T23:56:10.011661+00:00",
    "hashes": [
      "6e051956c933028295e132c38989c0dd6f2220936e8e55e3c775a37c3180ab76",
      "464a1f47e00113d991963194488427c7c3c051d3c315649ebf42167cb70c278f",
      "b37462cad5d0436d012346dd31d7f8a40cba0dbd08d86053357d6bb73f995e61",
      "c9e744628209610a8423554201b8f60c006fea997b24dc1b5509a4d823c93af2"
    ]
  },
  {
    "id": "69173c45-3e9a-469d-92cf-6b249b5595dc",
    "num": 10784,
    "platform": "Instagram",
    "profile": "aa4b857d-e588-46aa-97ba-77cdd3c25dff",
    "revision": "2026-11-21T23:56:10.021105+00:00",
    "hashes": [
      "6e051956c933028295e132c38989c0dd6f2220936e8e55e3c775a37c3180ab76",
      "464a1f47e00113d991963194488427c7c3c051d3c315649ebf42167cb70c278f",
      "b37462cad5d0436d012346dd31d7f8a40cba0dbd08d86053357d6bb73f995e61",
      "c9e744628209610a8423554201b8f60c006fea997b24dc1b5509a4d823c93af2"
    ]
  },
  {
    "id": "3153daed-5428-4ce5-b356-e4b472d68abb",
    "num": 10790,
    "platform": "Instagram",
    "profile": "aa4b857d-e588-46aa-97ba-77cdd3c25dff",
    "revision": "2026-11-21T23:56:10.025776+00:00",
    "hashes": [
      "e0cc8e73d1458615a1a8a5e94860ba0e73305de46b94221fc7e0ee1053e357a5",
      "7a499fac3cabb84a3f60c8eed829647bfb4e44d2a35ef97e380096d451e1a65d",
      "0d1d5fba7aaaae7c8ef5f7339d3be61da84bfa52b52959906f652cefc356343d",
      "f53123d41f734e678abd28a75ccb3fec23ea9b5b6490590c2bc076b34b78749d"
    ]
  }
]
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
TYPE={"Facebook":"Facebook Photo Set","Instagram":"Instagram Carousel"}
COLUMNS="id,output_number,content_profile_id,platform,platform_output_type,updated_at,output_status,render_status,review_status,publish_status,do_not_publish,auto_publish_enabled,publish_retry_eligible,publish_hold_reason,test_run_id,published_at,platform_post_url,studio_scheduled_at,scheduled_post_date,youtube_scheduled_publish_at,image_count,image_output_selected,aspect_ratio,selected_clip_count,repair_marker:error_messages->SM_False_Changes_Requested_Recovery_2563,lock_owner:error_messages->>Publish_Locked_By"
PATCH={"image_count":4,"image_output_selected":True,"aspect_ratio":"4:5"}
BUDGET={"calls":0,"decoded_bytes":0,"rows":0}
def need(ok,reason):
    if not ok: raise ValueError(reason)

def validate(r,t):
    need(r.get("id")==t["id"] and r.get("output_number")==t["num"] and r.get("content_profile_id")==t["profile"] and r.get("platform")==t["platform"] and r.get("platform_output_type")==TYPE[t["platform"]],"identity_changed")
    need(r.get("updated_at")==t["revision"],"revision_changed")
    need(r.get("output_status")=="In Production" and r.get("render_status")=="Native Photo Route" and not r.get("review_status") and r.get("publish_status")=="Not Ready","lifecycle_changed")
    need(r.get("do_not_publish") is True and r.get("auto_publish_enabled") is False and not any(r.get(k) for k in ("test_run_id","published_at","platform_post_url","publish_hold_reason","lock_owner")),"hold_or_provider_changed")
    mark=r.get("repair_marker") or {}
    need(mark.get("issue")==2563 and mark.get("operation")=="false_human_revision_reclassification" and mark.get("reason")=="production_media_recovery_required" and mark.get("publishing_authorized") is False,"provenance_changed")
    need(r.get("image_count") is None and r.get("image_output_selected") is None and r.get("aspect_ratio") in (None,"4:5") and r.get("selected_clip_count")==4,"metadata_changed")
    need(len(t["hashes"])==4 and len(set(t["hashes"]))==4 and all(re.fullmatch(r"[a-f0-9]{64}",h) for h in t["hashes"]),"proof_scope_invalid")

def preserved(before,after):
    keys=set(before)|set(after)
    return all(before.get(k)==after.get(k) for k in keys-set(PATCH)-{"updated_at"}) and all(after.get(k)==v for k,v in PATCH.items()) and bool(after.get("updated_at")) and after.get("updated_at")!=before.get("updated_at")

def encode_filter(v):
    if v is None: return "is.null"
    if isinstance(v,bool): return "eq."+str(v).lower()
    return "eq."+str(v)

def guard(r):
    cols=("id","output_number","content_profile_id","platform","platform_output_type","updated_at","output_status","render_status","review_status","publish_status","do_not_publish","auto_publish_enabled","publish_retry_eligible","publish_hold_reason","test_run_id","published_at","platform_post_url","studio_scheduled_at","scheduled_post_date","youtube_scheduled_publish_at","image_count","image_output_selected","aspect_ratio","selected_clip_count")
    return {k:encode_filter(r.get(k)) for k in cols}

def selftest():
    assert len(TARGETS)==6 and len({t["id"] for t in TARGETS})==6
    t=TARGETS[0]
    r={"id":t["id"],"output_number":t["num"],"content_profile_id":t["profile"],"platform":t["platform"],"platform_output_type":TYPE[t["platform"]],"updated_at":t["revision"],"output_status":"In Production","render_status":"Native Photo Route","publish_status":"Not Ready","do_not_publish":True,"auto_publish_enabled":False,"selected_clip_count":4,"repair_marker":{"issue":2563,"operation":"false_human_revision_reclassification","reason":"production_media_recovery_required","publishing_authorized":False}}
    validate(r,t)
    assert guard(r)["do_not_publish"]=="eq.true" and guard(r)["image_count"]=="is.null"
    assert preserved(r,{**r,**PATCH,"updated_at":"new"})
    assert not preserved(r,{**r,**PATCH,"updated_at":"new","do_not_publish":False})
    for variant in ({"updated_at":"different"},{"id":"wrong"},{"review_status":"Approved"},{"do_not_publish":False},{"auto_publish_enabled":True},{"platform_post_url":"existing"},{"lock_owner":"other"},{"image_count":3},{"repair_marker":{}}):
        try: validate({**r,**variant},t)
        except ValueError: pass
        else: raise AssertionError("unsafe_mutation_admitted")
    fixture_apply_test()
    print("ISSUE4630_EXACT_SIX_METADATA_CAS_SELFTEST=PASS")

def request(method,params,body=None):
    import requests
    need(method in ("GET","PATCH") and (method=="GET" and body is None or method=="PATCH" and body is not None and set(body)==set(PATCH)|{"updated_at"} and all(body.get(k)==v for k,v in PATCH.items())),"method_or_patch_scope")
    BUDGET["calls"]+=1
    need(BUDGET["calls"]<=8,"call_budget")
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    response=requests.request(method,PROJECT+"/rest/v1/platform_outputs",params={**params,"select":COLUMNS},json=body,headers={"apikey":key,"Authorization":"Bearer "+key,"Prefer":"return=representation"},timeout=15,allow_redirects=False)
    need(response.ok,"canonical_read_failed" if method=="GET" else "patch_result_unconfirmed")
    data=response.json()
    need(isinstance(data,list) and len(data)<=(6 if method=="GET" else 1),"unexpected_return_shape")
    BUDGET["rows"]+=len(data); BUDGET["decoded_bytes"]+=len(json.dumps(data,separators=(",",":")).encode())
    need(BUDGET["rows"]<=18 and BUDGET["decoded_bytes"]<=128*1024,"decoded_budget")
    return data

def get_exact():
    rows=request("GET",{"id":"in.("+",".join(t["id"] for t in TARGETS)+")","limit":"7"})
    found={r["id"]:r for r in rows}
    need(len(found)==len(rows),"duplicate_readback_identity")
    return found

def apply(governor):
    outcomes={t["num"]:{"output":t["num"],"status":"not_attempted"} for t in TARGETS}
    before=get_exact()
    for t in TARGETS:
        n=t["num"];r=before.get(t["id"],{})
        try: validate(r,t)
        except ValueError as e:
            outcomes[n]["status"]="safely_skipped";outcomes[n]["reason"]=str(e);continue
        try:
            need(not governor.recovery_read_only_active() and not governor.circuit_open(),"governor_unavailable")
            at=datetime.datetime.now(datetime.timezone.utc).isoformat()
            rows=request("PATCH",guard(r),{**PATCH,"updated_at":at})
            need(len(rows)==1 and preserved(r,rows[0]),"patch_return_unverified")
            outcomes[n].update(status="updated_pending_readback",revision=rows[0]["updated_at"],proof_run=50724106187)
            print("ISSUE4630_PATCH_RETURNED="+json.dumps(outcomes[n],separators=(",",":")),flush=True)
        except Exception as e:
            outcomes[n].update(status="write_unconfirmed_stop",reason=str(e) if isinstance(e,ValueError) else type(e).__name__)
            print("ISSUE4630_PATCH_STOP="+json.dumps(outcomes[n],separators=(",",":")),flush=True)
            break
    after=get_exact()
    for t in TARGETS:
        n=t["num"]
        if outcomes[n]["status"]=="updated_pending_readback":
            row=after.get(t["id"],{})
            outcomes[n]["status"]="verified_metadata_repaired" if row.get("updated_at")==outcomes[n]["revision"] and preserved(before[t["id"]],row) else "readback_unconfirmed"
        elif outcomes[n]["status"]=="write_unconfirmed_stop":
            row=after.get(t["id"],{})
            if preserved(before[t["id"]],row): outcomes[n]["status"]="readback_matches_but_write_ownership_unconfirmed"
    return {"outcomes":list(outcomes.values()),"db_measurement":dict(BUDGET),"max_supabase_calls":8,"max_supabase_rows":18,"proof_run":50724106187,"provider_writes":0,"approval_actions":0,"schedule_actions":0,"hold_releases":0}

def fixture_apply_test():
    from unittest.mock import patch
    from types import SimpleNamespace
    import contextlib, copy
    governor=SimpleNamespace(recovery_read_only_active=lambda:False,circuit_open=lambda:False)
    def fixture(t):
        return {"id":t["id"],"output_number":t["num"],"content_profile_id":t["profile"],"platform":t["platform"],"platform_output_type":TYPE[t["platform"]],"updated_at":t["revision"],"output_status":"In Production","render_status":"Native Photo Route","publish_status":"Not Ready","do_not_publish":True,"auto_publish_enabled":False,"selected_clip_count":4,"repair_marker":{"issue":2563,"operation":"false_human_revision_reclassification","reason":"production_media_recovery_required","publishing_authorized":False}}
    for mode in ("success","ambiguous","stale"):
        db={t["id"]:fixture(t) for t in TARGETS};calls=[]
        if mode=="stale":db[TARGETS[0]["id"]]["updated_at"]="changed"
        def read():
            return copy.deepcopy(db)
        def write(method,params,body):
            assert method=="PATCH" and set(body)==set(PATCH)|{"updated_at"}
            ident=params["id"].removeprefix("eq.")
            assert params["updated_at"]=="eq."+db[ident]["updated_at"] and params["do_not_publish"]=="eq.true"
            calls.append(ident)
            if mode=="ambiguous" and len(calls)==2: raise ValueError("patch_result_unconfirmed")
            db[ident].update(body);return [copy.deepcopy(db[ident])]
        with patch.dict(globals(),{"get_exact":read,"request":write}):
            with contextlib.redirect_stdout(__import__("io").StringIO()):result=apply(governor)
        states=[o["status"] for o in result["outcomes"]]
        if mode=="success":assert len(calls)==6 and states==["verified_metadata_repaired"]*6
        elif mode=="stale":assert len(calls)==5 and states==["safely_skipped"]+["verified_metadata_repaired"]*5
        else:assert len(calls)==2 and states==["verified_metadata_repaired","write_unconfirmed_stop"]+["not_attempted"]*4
        assert all(r["do_not_publish"] is True and r["auto_publish_enabled"] is False for r in db.values())

def main():
    from dotenv import load_dotenv
    base=Path.cwd()/"Services"/"pipeline-runner"/"service"
    load_dotenv(base/".env",override=False)
    if not os.getenv("PORT","").strip(): os.environ["PORT"]="3350"
    sys.path.insert(0,str(base))
    need(os.environ["SUPABASE_URL"].rstrip("/")==PROJECT,"wrong_project")
    from studio_produce import workload_governor as governor
    import requests
    need(governor.enabled() and not governor.recovery_read_only_active() and not governor.circuit_open(),"governor_unavailable")
    health=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    need(health.get("ok") is True and health.get("studio_write_source")==health.get("studio_runner_output_read_source")=="supabase","canonical_runner_unverified")
    with governor.resource_slot("recovery_media_stage",key="issue4630-exact-six-metadata-repair",limit=1,wait_seconds=0):
        result=apply(governor)
    print("ISSUE4630_EXACT_SIX_PATCH_RECEIPT="+json.dumps(result,separators=(",",":")),flush=True)
    if any(o["status"] not in ("verified_metadata_repaired","safely_skipped") for o in result["outcomes"]): sys.exit(2)

if __name__=="__main__":
    parser=argparse.ArgumentParser();parser.add_argument("--self-test",action="store_true")
    args=parser.parse_args();selftest()
    if not args.self_test: main()
