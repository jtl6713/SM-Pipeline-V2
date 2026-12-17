"""Harvest and admit the three previously verified AMNH packages, sequentially.
Never recreate sources, repeat screening, generate narration, clear a claim or publish.
"""
import hashlib,json,os,re,sqlite3,sys,time
from pathlib import Path
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co";LOCAL="http://127.0.0.1:3350"
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
VERSION="2026-12-17-native-receipt-jpeg-draft-4632"
P="811b972e-edee-401b-9ebc-8e36fcfa0e5a";R="1ed639ba-92e6-46d3-a44f-147e73032552";RK="recI0HgH0MnbQ6QAc";PK="reczd1uarZikexXAh";JOB="spj-fdf8828cf953";PROFILE="63c2e81b-0cd1-423d-a033-11366e69bdee"
TARGETS=((13106,"0cecea99-731f-4b9d-b066-e3dbd5997fca","recOdVNx8GYPAqc52"),(13107,"e7ec24d8-a020-4d85-9d59-b7501a1c0124","recJnc3Ss5O7rfGOD"),(13108,"840ff0fd-ecd6-482b-894d-fdadc0115255","recb3DRj4PIE4NtlS"))
MARK="SM_4632_AMNH_Licensed_Source_Revision"
VOICE_SHA="86f4032f3691e9087ba8422de4cf537f9208a49e7740068b077be71bacadf775";VOICE_URL="https://media.chicagoshining.com/studio/previews/story-voiceover/reczd1uarZikexXAh/83ef90540c3dc14fdd5e93fa9d9470bc7234d46d1f52729e730a7db3ffe7751d.mp3"
MUSIC_SHA="50dbff3454bb43ce02e88b311e35eb9d22e706a8e4d887a515493e46e7a5cb51";MUSIC_URL="https://drive.google.com/uc?export=download&id=1aJJA3CO_XPl_F51kuufkrElhVdwXjKaG"
SOURCES={"rec89415be6d2df5a":"b1d0fe5069791d1d96f6a7113b2dccc8e0b22ed0901dcf19f1790e753b4ddbd6","recf94ce94ffec057":"f45b7d5a63503d9daaea907e7ed71420e4098c6ca17834cb9a9982b0a30af479","rec560aefcbdac65d":"831d85f52294542380b38eb8e28b501aaee336e77f055e801a09fdc945b0a324","rec35eb90919e3e57":"27bd5f156913209c1b825e0ab53ee9cb68f7a3697b4c50f5d72adcf2cb50fc2f"}
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def emit(event,**kw):print("AMNH_4632="+json.dumps({"event":event,**kw},separators=(",",":")),flush=True)
def check_package(o,t):
    num,oid,rid=t;b=o.get("error_messages") or {};m=b.get(MARK) or {};s=o.get("selected_assets") or {};c=o.get("render_clip_list") or []
    need((o.get("output_number"),o.get("id"),o.get("airtable_record_id"),o.get("content_item_id"),o.get("content_profile_id"))==(num,oid,rid,P,PROFILE) and o.get("output_title")=="AMNH Rain Plan" and o.get("do_not_publish") is False and o.get("production_approved_at") is None and o.get("published_at") is None and o.get("scheduled_post_date") is None and o.get("studio_scheduled_at") is None and o.get("output_caption"),"target_fence")
    need(m.get("owner_authorized_free_photos") is True and m.get("owner_authorized_existing_soundtrack") is True and m.get("publishing_authorized") is False and m.get("narration",{}).get("normalized_sha256")==VOICE_SHA and m.get("narration",{}).get("no_new_synthesis") is True and m.get("music",{}).get("sha256")==MUSIC_SHA and b.get("Voiceover_URL")==VOICE_URL and b.get("Music_URL")==MUSIC_URL and s.get("authority")=="studio_owner_authorized_library_source_revision" and s.get("production_request_record_id")==RK and len(c)==o.get("selected_clip_count")==5 and o.get("render_total_frames")==900 and b.get("Timing_Status")=="Skipped","prepared_receipt")
    need({v["record_id"]:v["sha256"] for v in m["sources"]}==SOURCES and all(v.get("rights")=="Licensed" and v.get("license")=="https://creativecommons.org/publicdomain/zero/1.0/" for v in m["sources"]) and [x["startFrame"] for x in c]==[0,180,360,540,720] and all(x["durationFrames"]==180 for x in c) and c[0]["mediaAssetRecordId"]=="rech4GmfStnzALBBH" and [v["record_id"] for v in m["sources"]]==[v["mediaAssetRecordId"] for v in c[1:]] and [v["url"] for v in m["sources"]]==[v["url"] for v in c[1:]],"exact_scene_receipts")
    return m
def fixture():
    assert len(SOURCES)==4 and len(TARGETS)==3 and all(re.fullmatch("[a-f0-9]{64}",v) for v in SOURCES.values())
    assert not set(SOURCES).intersection(x[2] for x in TARGETS)
    print("AMNH_4632_RENDER_FIXTURE_PASS")
def main():
    import requests
    from dotenv import load_dotenv
    need((RUNNER/".env").is_file(),"runner_env")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False);os.environ["PORT"]="3350"
    need(os.environ.get("SUPABASE_URL","").rstrip("/")==PROJECT,"project")
    from config import PIPELINE_RUNNER_CODE_VERSION
    from studio_produce import workload_governor as g
    from airtable.client import AirtableClient
    from airtable.constants import PLATFORM_OUTPUTS_TABLE
    from r4.processor import process_one as r4
    from r5.processor import process_one_output,_classify_status,_status_payload
    from render.concurrent_claim import trial_enabled,claim_marker
    need(PIPELINE_RUNNER_CODE_VERSION==VERSION and trial_enabled() and g.enabled() and not g.recovery_read_only_active(),"governor_version")
    client=AirtableClient();key=os.environ["SUPABASE_SERVICE_ROLE_KEY"];sb={"apikey":key,"Authorization":"Bearer "+key};rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    def req(method,url,headers=None,params=None):
        with requests.Session() as sess:
            sess.trust_env=False;r=sess.request(method,url,headers=headers,params=params,timeout=(8,40),allow_redirects=False);need(r.status_code==200,"http_"+str(r.status_code));return r.json()
    def rows(table,**f):return req("GET",PROJECT+"/rest/v1/"+table,sb,{"select":"*","limit":12,**{k:"eq."+str(v) for k,v in f.items()}})
    def one(table,**f):
        z=rows(table,**f);need(len(z)==1,"canonical_identity");return z[0]
    def health():
        h=req("GET",LOCAL+"/health");w=req("GET",LOCAL+"/admin/workload",rh)
        need(h.get("ok") is True and h.get("version")==VERSION and h.get("studio_write_source")==h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True and h.get("airtable_activity",{}).get("any_activity") is False and h.get("recovery_read_only") is False and w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase")=="closed" and w.get("admission_paused") is False and w.get("smv1_maintenance_active") is False and w.get("coordination_store_id")==g.coordination_store_id(),"health")
    def no_owner():
        with sqlite3.connect(g.database_path().resolve().as_uri()+"?mode=ro",uri=True,timeout=5) as db:row=db.execute("SELECT state,token,lease_until FROM producer_jobs WHERE request_id=?",(RK,)).fetchone()
        need(row is None or (row[0]=="paused" and row[1] is None and row[2] is None),"producer_owner")
    def family():
        p=one("content_items",id=P);r=one("production_requests",id=R);j=r.get("production_job") or {};e=p.get("extras") or {}
        need(p.get("airtable_record_id")==PK and p.get("production_request_id")==R and p.get("content_profile_id")==PROFILE and r.get("airtable_record_id")==RK and r.get("promoted_content_item_id")==P and j.get("job_id")==JOB and e.get("Voiceover_Script")=="When rain hits New York City, head to the American Museum of Natural History." and e.get("Voice_ID")=="hv8WzBOrsvuSUeIQGOCM","family")
        z=rows("platform_outputs",content_item_id=P);l=rows("production_request_outputs",production_request_id=R)
        need(len(z)==len(l)==6 and {x["output_number"] for x in z}=={13007,13106,13107,13108,13109,13110} and {x["platform_output_id"] for x in l}=={x["id"] for x in z},"destinations")
        sib=sorted((x for x in z if x["output_number"] in (13007,13109,13110)),key=lambda x:x["output_number"])
        need(sib[0]["do_not_publish"] is True and all(x["review_status"]=="Approved" and x["render_status"]=="Rendered" for x in sib[1:]),"sibling_fence")
        return sib
    def claims(oid):return rows("studio_render_claims_4403",output_id=oid)
    health();no_owner();protected=family()
    for t in TARGETS:
        check_package(one("platform_outputs",id=t[1]),t)
    for rec,h in SOURCES.items():
        a=one("media_assets",airtable_record_id=rec);m=a.get("metadata") or {}
        need(a.get("active") is True and a.get("do_not_use") is False and a.get("asset_status")=="Available" and m.get("rights_status")=="Licensed" and m.get("cc0_intake_4632")=="verified" and m.get("cc0_provenance_4632",{}).get("source_sha256")==h and m.get("cc0_provenance_4632",{}).get("license_url")=="https://creativecommons.org/publicdomain/zero/1.0/","licensed_source_drift")
    def guard():
        health();no_owner();need(family()==protected,"protected_sibling_drift")
    for t in TARGETS:
        n,oid,rid=t;end=time.monotonic()+240;attempted=False
        while time.monotonic()<end:
            a=one("platform_outputs",id=oid);m=check_package(a,t);cs=claims(oid);need(len(cs)<=1,"duplicate_claim")
            if a.get("output_status")=="Ready for Review" and a.get("render_status")=="Rendered" and a.get("final_file_url") and a.get("studio_preview_url") and a.get("final_file_storage_status")=="Uploaded":
                need(len(cs)==1 and cs[0]["state"]=="settled" and (cs[0].get("terminal_proof") or {}).get("status")=="completed" and family()==protected,"delivery_fence")
                emit("delivered",output=n);break
            if cs:
                c=cs[0];need(c["state"]=="attached" and a.get("render_status")=="Rendering","claim_unsettled_or_terminal")
                job=c.get("job_id");url=c.get("status_url")
                need(re.fullmatch("job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}",job or "") and url=="http://127.0.0.1:3333/status/"+job and a.get("remotion_job_id")==job,"exact_renderer_identity")
                data=req("GET",url);need(_status_payload(data).get("jobId")==job,"provider_identity")
                route=_classify_status(data)
                if route=="complete":
                    guard();fresh=one("platform_outputs",id=oid);cc=claims(oid)
                    if (fresh,cc)!=(a,cs):time.sleep(2);continue
                    record=client.get_record(PLATFORM_OUTPUTS_TABLE,rid);mark=claim_marker(record)
                    need(mark and mark.get("claim_id")==c.get("claim_id") and mark.get("job_id")==job,"canonical_marker")
                    result=process_one_output(client,record);after=one("platform_outputs",id=oid);cc=claims(oid)
                    if len(cc)==1 and cc[0]["state"]=="settled":continue
                    need(result.get("reason")=="r5_harvest_capacity_deferred" and after==a and cc==cs,"harvest_unconfirmed_no_retry")
                elif route not in ("pending","processing"):raise RuntimeError("renderer_terminal_no_retry")
            elif not attempted:
                need(a.get("output_status")=="In Production" and a.get("render_status")=="Ready for Render" and not a.get("final_file_url") and not a.get("remotion_job_id"),"not_ready_for_admission")
                try:
                    with g.exact_preparation_slot(wait_seconds=45) as owned:
                        owned();guard();fresh=one("platform_outputs",id=oid);need(fresh==a and not claims(oid),"admission_revision")
                        attempted=True;res=r4(output_record_id=rid);cc=claims(oid)
                        reason=str(res.get("reason") or "none")
                        need(re.fullmatch("[A-Za-z0-9_]+",reason) is not None,"unexpected_reason")
                        emit("admission_result",output=n,reason=reason,claims=len(cc))
                        if not cc:
                            need(reason in ("waiting_for_remotion_slot","render_capacity_deferred","workload_admission_deferred","canonical_render_trial_unavailable"),"unexpected_admission_no_retry")
                            need(one("platform_outputs",id=oid)==a,"ambiguous_admission_no_retry")
                            emit("capacity_deferred",output=n);return
                        need(len(cc)==1,"duplicate_claim")
                except g.AdmissionDeferred:emit("governed_deferred",output=n);return
            else:raise RuntimeError("admission_result_ambiguous")
            time.sleep(8)
        else:emit("render_still_owned",output=n);return
if __name__=="__main__":
    if "--self-test" in sys.argv:fixture()
    else:
        try:main()
        except Exception as exc:
            code=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch("[A-Za-z0-9_]+",str(exc)) else type(exc).__name__
            emit("blocked",reason=code);sys.exit(1)
