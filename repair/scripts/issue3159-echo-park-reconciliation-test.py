"""Hermetic exact-row CAS tests. Never access real services."""
import copy
import datetime as dt
import importlib.util
import json
from pathlib import Path

p=Path(__file__).with_name("issue3159-story11252-scheduled-probe.py")
spec=importlib.util.spec_from_file_location("probe",p)
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
now=dt.datetime.now(dt.timezone.utc)
proof={"schema":"issue3159.echo-park-reconciliation-evidence.v1","read_only":True,
       "production_mutations":0,"factory_recent_scan_complete":True,"observed_at":now.isoformat(),
       "lanes":[{"lane":m.PROFILE+"::"+x["platform"].lower(),"output_number":m.PAIR[i],
          "output_record_id":i,"current_occupancy":False,"active_or_waiting":False,
          "owner_present":False,"quarantine_present":False,"waiter_count":0,"retention_limit_reached":False,
          "factory_registry_present":True,"factory_claim_present":False,
          "factory_group_or_job_present":False} for i,x in m.LEGACY.items()]}
def row(i,x):
    bag={"Remotion_Error_Message":"Studio Story narration integrity guard: "+
         ("Story narration preparation failed; reconcile its exact attempt" if i==m.TARGET else
          "Story narration attempt already recorded on a sibling; reconcile before retrying paid generation")}
    if i==m.TARGET:
        bag["Studio_Story_Voiceover_Receipt_JSON"]=json.dumps({"fingerprint":m.FINGERPRINT,"state":"failed",
            "url":f"https://media.chicagoshining.com/studio/previews/story-voiceover/{m.PARENT}/{m.FINGERPRINT}.mp3"})
    return {**{k:None for k in m.NULL_FENCE},"id":x["uuid"],"airtable_record_id":i,"output_number":m.PAIR[i],
        "content_item_id":m.PARENT_UUID,"content_profile_id":m.PROFILE_UUID,"platform":x["platform"],
        "studio_output_type":"Story","output_status":"In Production","render_status":"Blocked","render_total_frames":300,
        "output_caption":"Let the lake breathe.","output_hashtags":None,"do_not_publish":False,"auto_publish_enabled":None,
        "publish_retry_eligible":True,"publish_status":"Ready to Publish","updated_at":x["revision"],
        "scheduled_post_date":x["date"],"error_messages":bag,
        "selected_assets":{"selected_clips":[{"asset_name":"LA_Echo_Park_10738_01_Echo-Park-Lake_4x5_AIgenerated__9x16__fill-crop-v2.jpg"}]}}
baseline={**{i:row(i,x) for i,x in m.LEGACY.items()},**{i:{"id":i,"approved":True} for i in m.SIBLINGS}}
def run(initial=baseline,evidence=proof,fail_second=False):
    live=copy.deepcopy(initial); calls=[]
    def patch(selector,body):
        i=selector["airtable_record_id"][3:]
        assert i in m.PAIR and selector["id"]=="eq."+live[i]["id"]
        assert selector["updated_at"]=="eq."+live[i]["updated_at"]
        assert selector["scheduled_post_date"]=="eq."+live[i]["scheduled_post_date"]
        assert selector["review_status"]=="is.null" and selector["production_approved_at"]=="is.null"
        calls.append(i)
        if fail_second and len(calls)==2:return []
        live[i].update(copy.deepcopy(body))
        return [copy.deepcopy(live[i])]
    return live,calls,lambda:m.reconcile_legacy_pair(copy.deepcopy(initial),lambda:copy.deepcopy(live),patch,evidence,now)
def rejects(fn):
    try:fn()
    except RuntimeError:return
    raise AssertionError("expected fail closed")
live,calls,go=run();after=go()
assert len(calls)==2 and all(after[i]==baseline[i] for i in m.SIBLINGS)
for i in m.PAIR:
    assert after[i]["scheduled_post_date"] is None and after[i]["publish_status"]=="Not Ready"
    assert after[i]["auto_publish_enabled"] is False and after[i]["publish_retry_eligible"] is False
    assert after[i]["error_messages"][m.RECONCILIATION]["prior_scheduled_post_date"]==baseline[i]["scheduled_post_date"]
    assert m.receipt(after[i])==m.receipt(baseline[i])
    assert after[i]["error_messages"][m.RECONCILIATION]["publication_authorized"] is False
for key,value in (("current_occupancy",True),("factory_claim_present",True),("factory_group_or_job_present",True),
                  ("owner_present",True),("quarantine_present",True),("waiter_count",1)):
    e=copy.deepcopy(proof);e["lanes"][0][key]=value
    live,calls,go=run(evidence=e);rejects(go);assert not calls
e=copy.deepcopy(proof);e["observed_at"]=(now-dt.timedelta(seconds=601)).isoformat()
live,calls,go=run(evidence=e);rejects(go);assert not calls
for key,value in (("production_approved_at",now.isoformat()),("review_status","Approved"),
                  ("platform_publish_response",{"id":"provider"}),("scheduled_post_date","2026-12-01T00:00:00+00:00"),
                  ("updated_at",now.isoformat()),("publish_asset_url","unexpected")):
    bad=copy.deepcopy(baseline);bad[next(i for i in m.PAIR if i!=m.TARGET)][key]=value
    live,calls,go=run(initial=bad);rejects(go);assert not calls
live,calls,go=run(fail_second=True);rejects(go);assert len(calls)==2
assert live[m.TARGET]["publish_status"]=="Not Ready" and live[m.TARGET]["auto_publish_enabled"] is False
assert live[next(i for i in m.PAIR if i!=m.TARGET)]==baseline[next(i for i in m.PAIR if i!=m.TARGET)]
print("ECHO_PARK_EXACT_CAS_FIXTURES_PASS")
