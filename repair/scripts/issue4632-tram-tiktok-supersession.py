"""Exact Tram TikTok claim supersession; existing sibling source evidence; no publishing."""
import copy,hashlib,io,json,os,re,sys,time
from pathlib import Path
from datetime import datetime,timezone
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
CDN="https://media.chicagoshining.com/"
PARENT="recPxL8BurVB3Jsky"; REQUEST="recCh393Q5sxKBnxY"; PROFILE="63c2e81b-0cd1-423d-a033-11366e69bdee"; PRKEY="recgtK8Z7eNADNtVy"
JOB="spj-1b697f3061f6"; DONOR="recRVdJBPThP6xO6T"; MARK="Studio_Tram_Source_Revision_4632"
VOICE_ID="1-OvQSu33DBLrHTB8D-vTCofq58OaykiS"
VOICE_SHA="ca19c2e9ffbbcb1a938c6e8df3331973329f183eb19769bc5cfbf5683ca20ad1"
VOICE_URL="https://drive.google.com/uc?id="+VOICE_ID+"&export=download"
SCRIPT="For epic skyline shots fast, ride New York's Roosevelt Island Tramway over the East River."
MUSIC_ID="17W55wNKYW1tJr2KHBjdFNUsMZy0QUh9X";MUSIC_URL="https://drive.google.com/uc?export=download&id="+MUSIC_ID
TARGETS={13017:("rec6NGQg3qr4aB4XP","TikTok","Video Draft","recEBdqWG1DuNkgSq","Rendering")}
OLD_NAMES=("Tottenville-11","Tottenville-9","Tottenville-6","Tottenville-5","Tottenville-3","Tottenville-2","Tottenville-1","City-Island-10")
# exact original catalog id, derivative id, derivative source id, Drive file id
SOURCES=(
(5,"recc9MhIwcsbRuiBh","rect2i39xfMQOdUbm","c8d8d4ab51a44a6eba","1VxE3_d1BdRGfReT0hzwxKlB0wUtg9bgO"),
(6,"recIJSsb5ufaKx73v","rec6WaFGGiOdoO2ez","dccfdb4376e6404fb7","1YFOmgm0SE2o64ABQDJnmnhkVVA8tI1un"),
(2,"rectEk3Km5pFJjOhK","recNB2qAch8Ri4a0U","46e1371929144346be","1Dzu80FU1D80fSByW-IwyQTA_qJKmugjd"),
(3,"recjOXMokaRNl3uqe","rec9L86iNs3h0HDck","5a318b4efe7247dc85","1HI-mxrpGk0sbYzo9az4sAlPlrRkunqVz"),
(4,"rec4ymgN8n1xAMo2j","recRn25RDPkTxaaSI","c8e19c5bce5e440c89","1zlyx-_rkJ3w3irZvIRBxBUQVttV7vpVg"),
(7,"recuh150rVaAkzguH","recWDXCBF838spCHT","be11b92e361f4421b1","1XfNuDbRk6Bc2qbYWBOQ3y6Exk20eeE4S"),
(9,"recRa1R5rJ3R8yeaE","recvrOM6bZO9Bq3rP","6ecd80530a844bdda7","1bz_2u1Avb2R35ykooLYf2W8OnMxVPjZb"),
(1,"recLKNQbBHhaQcSvu","recJIMR8BdaWKCqZ4","2f309c969aa246f1a5","1N0JBK1p9oXxNiUpOlGbNNmg3yUEwe80H"))
FENCES=("production_approved_at","published_at","platform_post_url","platform_publish_response","platform_publish_response_text","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","publish_hold_reason","publish_hold_source","test_run_id","publish_asset_url")
BAG_FENCES=("Studio_Render_Review_Hold_Active","Factory_Review_Handoff_Safety_Hold_At","SM_Factory_Supabase_Approval_Receipt","Platform_Post_ID","YouTube_Video_ID","Publish_Started_At","Publish_Attempt_Count","Studio_R4_Render_Claim_4403","Studio_Selected_Photo_Render_Claim","Studio_Scoped_Mix_4324")
def need(ok,why):
    if not ok:raise RuntimeError(why)
def sha(b):return hashlib.sha256(b).hexdigest()
def digest(v):return sha(json.dumps(v,sort_keys=True,ensure_ascii=False,separators=(",",":")).encode())
def has(v):return v not in (None,"",False,0,"false","0","null")
def name(spec):return "Roosevelt-Island-Tram-"+str(spec[0])+"__9x16__fill-crop-v2.jpg"
def transfer(spec):return "ITEM4-VARIANT-fill-crop-v2-"+DONOR+"-"+spec[3]+"-9x16"
def validate_parent(p,r):
    e=p.get("extras") or {};j=r.get("production_job") or {}
    need(p.get("airtable_record_id")==PARENT and p.get("content_profile_id")==PROFILE
         and r.get("airtable_record_id")==REQUEST and r.get("id")==p.get("production_request_id")
         and r.get("promoted_content_item_id")==p.get("id") and r.get("request_status")=="Promoted"
         and r.get("production_notes")=="origin=autonomous" and j.get("job_id")==JOB
         and j.get("step")=="render" and not j.get("selected_photo_identity") and not j.get("lease_token"),"parent_or_original_producer_changed")
    need(e.get("Voiceover_Script")==SCRIPT and e.get("Voiceover_URL")==VOICE_URL and e.get("Voiceover_Google_Drive_File_ID")==VOICE_ID
         and e.get("Voiceover_Normalization_Status")=="Normalized","parent_narration_changed")
    rec=json.loads(str(e["Voiceover_Normalization_Details"]).split("[runner-narration-v1] ",1)[1])
    need(rec.get("audio_sha256")==VOICE_SHA and rec.get("file_id")==VOICE_ID and rec.get("content_id")==PARENT
         and rec.get("profile_id")==PROFILE and rec.get("script_sha256")==sha(SCRIPT.encode())
         and rec.get("provider")=="elevenlabs" and len(rec.get("provider_receipts") or [])==1,"paid_receipt_changed")
def catalog(spec,raw,v):
    num,rid,vid,sid,drive=spec
    for row,aid in ((raw,rid),(v,vid)):
        m=row.get("metadata") or {}
        need(row.get("airtable_record_id")==aid and row.get("active") is True and row.get("do_not_use") is False and row.get("asset_status")=="Available"
             and m.get("rights_status")=="Owned" and m.get("content_profile_airtable_id")==PRKEY and "roosevelt island" in m.get("location","").lower(),"catalog_source_identity")
    need(raw.get("asset_name")=="Roosevelt Island Tram "+str(num) and raw.get("asset_role")=="Raw Photo"
         and "tram" in raw["metadata"].get("visible_subjects","").lower() and v.get("asset_role")=="Other" and v.get("asset_name")==name(spec)
         and v.get("google_drive_file_id")==drive and v.get("mime_type")=="image/jpeg" and v["metadata"].get("studio_transfer_id")==transfer(spec)
         and raw.get("google_drive_file_id")!=drive and raw["metadata"].get("visible_subjects")==v["metadata"].get("visible_subjects"),"catalog_derivative_identity")
OLD_CLAIM="ced658f1-5df5-4b75-940c-39b57acc3080"
OLD_JOB="job-20261214192739-3c96d467-8b3a4e59bfe942439a23eb7e32a6f8fe"
OLD_FILE="managed-v1-"+OLD_JOB+"-be42bf450cccccf477f43d839cd400b3.mp4"
OLD_SHA="1aa0b5eb0afccc5f28a4d206f60c152152b95bcae0e0cb9f5c5d1024059bcb34"
NEW_SHA="30cae2bbc9d3aa8a720ca376bac978c63ac9c0d19f92576bb4651cfbd5d05325"
ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\Remotion_Renderer")
def terminal(root):
    def read(directory,key):
        d=root/directory;p=d/(sha(key.encode())+".json")
        need(root.resolve()==root and d.resolve()==d and p.resolve()==p and p.is_file() and not p.is_symlink(),"journal_path")
        a=p.stat();need(0<a.st_size<=4096 and a.st_nlink==1,"journal_file")
        data=p.read_bytes();b=p.stat();need(len(data)==a.st_size==b.st_size and a.st_ino==b.st_ino and a.st_mtime_ns==b.st_mtime_ns and a.st_ctime_ns==b.st_ctime_ns,"journal_changed")
        return json.loads(data)
    a=read("selected-photo-render-admission-v1",OLD_CLAIM);t=read("selected-photo-terminal-journal-v1",OLD_JOB)
    need(a.get("schema")==t.get("schema")==1 and a.get("claim")==t.get("claim")==OLD_CLAIM and a.get("jobId")==t.get("jobId")==OLD_JOB
         and a.get("filename")==t.get("filename")==OLD_FILE and re.fullmatch("[a-f0-9]{64}",str(a.get("digest"))) and a.get("digest")==t.get("admissionDigest")
         and t.get("status")=="completed" and t.get("artifact",{}).get("bytes")==9931756 and t["artifact"].get("sha256")==OLD_SHA,"original_terminal_proof")
    return dict(ok=True,schema="studio.selected-photo-terminal.1",status="completed",claim_id=OLD_CLAIM,job_id=OLD_JOB,filename=OLD_FILE,artifact=dict(sha256=OLD_SHA,size_bytes=9931756))
def fixture():
    import tempfile
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp).resolve()
        def write(d,k,x):
            p=root/d;p.mkdir(exist_ok=True);(p/(sha(k.encode())+".json")).write_text(json.dumps(x))
        a=dict(schema=1,claim=OLD_CLAIM,jobId=OLD_JOB,filename=OLD_FILE,digest="a"*64)
        t=dict(schema=1,claim=OLD_CLAIM,jobId=OLD_JOB,filename=OLD_FILE,admissionDigest=a["digest"],status="completed",artifact=dict(bytes=9931756,sha256=OLD_SHA))
        write("selected-photo-render-admission-v1",OLD_CLAIM,a);write("selected-photo-terminal-journal-v1",OLD_JOB,t)
        assert terminal(root)["artifact"]["sha256"]==OLD_SHA
        for bad in ({**t,"status":"failed"},{**t,"claim":"different"},{**t,"artifact":{"bytes":9931756,"sha256":"0"*64}},{**t,"admissionDigest":"0"*64}):
            write("selected-photo-terminal-journal-v1",OLD_JOB,bad)
            try:terminal(root)
            except RuntimeError:pass
            else:raise AssertionError("invalid proof accepted")
    print("TRAM_TIKTOK_FIXTURE_PASS")
def main():
    import requests
    from dotenv import load_dotenv
    need((RUNNER/".env").is_file(),"runner_env_missing")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False);os.environ["PORT"]="3350"
    need(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    from studio_produce import workload_governor as g
    from airtable.client import AirtableClient
    from airtable.constants import PLATFORM_OUTPUTS_TABLE
    from r4.processor import process_one
    from r5.processor import process_one_output,_classify_status,_status_payload
    from render.concurrent_claim import claim_marker,trial_enabled
    client=AirtableClient()
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"];sb={"apikey":key,"Authorization":"Bearer "+key};rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    def req(method,url,headers=None,params=None,body=None,raw=False):
        with requests.Session() as session:
            session.trust_env=False
            r=session.request(method,url,headers=headers,params=params,json=body,timeout=(10,60),allow_redirects=False)
            need(r.status_code==200,"request_http_"+str(r.status_code));return r.content if raw else r.json()
    def rows(table,**filters):
        result=req("GET",PROJECT+"/rest/v1/"+table,sb,{"select":"*","limit":10,**{k:"eq."+str(v) for k,v in filters.items()}})
        need(isinstance(result,list),"canonical_rows");return result
    def one(table,**filters):
        result=rows(table,**filters);need(len(result)==1,"canonical_identity");return result[0]
    def health():
        h=req("GET","http://127.0.0.1:3350/health");w=req("GET","http://127.0.0.1:3350/admin/workload",rh)
        need(h.get("ok") is True and h.get("version")=="2026-12-16-fb2-invalid-media-fence-975a" and h.get("studio_write_source")=="supabase" and h.get("studio_phase6_write_source")=="supabase"
             and h.get("supabase_pipeline_writes") is True and h.get("recovery_read_only") is False and h.get("airtable_activity",{}).get("any_activity") is False
             and w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase")=="closed" and w.get("admission_paused") is False
             and w.get("smv1_maintenance_active") is False and w.get("coordination_store_id")==g.coordination_store_id() and trial_enabled(),"health_or_governor")
    def checkpoint():
        p=one("content_items",airtable_record_id=PARENT);r=one("production_requests",airtable_record_id=REQUEST);validate_parent(p,r)
        fam=rows("production_request_outputs",production_request_id=r["id"])
        enabled=[x for x in fam if x.get("enabled") is True]
        need(len(enabled)==6 and len({x.get("platform_output_id") for x in enabled})==6 and all(x.get("content_item_id")==p["id"] and x.get("platform_output_id") for x in enabled),"fanout_changed")
        return p,r,fam
    def fetch_media(url,hash_,size,maxsize):
        need(url.startswith(CDN) and re.fullmatch("[a-f0-9]{64}",hash_) and 0<size<=maxsize,"media_authority")
        with requests.Session() as sess:
            sess.trust_env=False
            with sess.get(url,timeout=(10,60),allow_redirects=False,stream=True) as resp:
                need(resp.status_code==200,"media_readback_http")
                h=hashlib.sha256();n=0
                for block in resp.iter_content(1024*1024):
                    n+=len(block);need(n<=maxsize,"media_budget");h.update(block)
                need(n==size and h.hexdigest()==hash_,"media_readback_mismatch")
    health()
    with g.exact_preparation_slot(wait_seconds=120) as owned:
        owned();p,r,fam=checkpoint();o=one("platform_outputs",output_number=13017);link=next(x for x in fam if x["airtable_record_id"]=="recEBdqWG1DuNkgSq")
        need(o["airtable_record_id"]=="rec6NGQg3qr4aB4XP" and link["platform_output_id"]==o["id"] and link["platform"]=="TikTok" and link["output_type"]=="Video Draft" and link["enabled"] is True and link["content_item_id"]==p["id"],"target_link")
        c=one("studio_render_claims_4403",claim_id=OLD_CLAIM);need(c["output_id"]==o["id"] and c["state"]=="attached" and c["job_id"]==OLD_JOB,"old_claim")
        proof=terminal(ROOT)
        d=one("platform_outputs",output_number=13059);e=one("platform_outputs",output_number=13060)
        da=one("studio_render_claims_4403",claim_id="60a70d73-8f66-42ff-aa39-d61a6bb02c8e");ea=one("studio_render_claims_4403",claim_id="e88aac8d-e7d1-4cb4-b860-06d85d9df6c8")
        rev=d["error_messages"][MARK];rev2=e["error_messages"][MARK]
        need(rev["source_receipts"]==rev2["source_receipts"] and rev["cover_sha256"]==rev2["cover_sha256"] and rev["voice_sha256"]==rev2["voice_sha256"]==VOICE_SHA,"source_consensus")
        with g.resource_slot("transfer",key="4632-tram-tiktok-existing-source-check",limit=1,wait_seconds=10):
            owned();health()
            for spec,ev in zip(SOURCES,rev["source_receipts"],strict=True):
                raw=one("media_assets",airtable_record_id=spec[1]);v=one("media_assets",airtable_record_id=spec[2]);catalog(spec,raw,v)
                need(ev["raw_id"]==spec[1] and ev["variant_id"]==spec[2] and ev["drive_id"]==spec[4] and ev["match_mae"]<=14 and ev["url"]==CDN+"studio/previews/repairs/issue4632/tram/source-"+ev["sha256"]+".jpg","receipt_identity")
                fetch_media(ev["url"],ev["sha256"],ev["bytes"],24*1024*1024)
            for row,claim in ((d,da),(e,ea)):
                need(row["render_status"]=="Rendered" and claim["state"]=="settled" and claim["qa_receipt"]["status"]=="technical_verified" and claim["qa_receipt"]["sha256"]==NEW_SHA and claim["qa_receipt"]["size_bytes"]==11254516 and claim["output_id"]==row["id"],"independent_sibling_proof")
                fetch_media(row["studio_preview_url"],NEW_SHA,11254516,32*1024*1024)
            cover=d["thumbnail_url"];need(cover==e["thumbnail_url"]==CDN+"studio/previews/repairs/issue4632/tram/cover-"+rev["cover_sha256"]+".png","cover_identity")
            raw=req("GET",cover,raw=True);need(0<len(raw)<=16*1024*1024 and sha(raw)==rev["cover_sha256"],"cover_readback")
        owned();health();need(checkpoint()==(p,r,fam) and one("platform_outputs",id=o["id"])==o and terminal(ROOT)==proof,"checkpoint_changed")
        result=req("POST",PROJECT+"/rest/v1/rpc/studio_4632_tram_retire_bad_attempt",sb,body=dict(p_expected=o,p_terminal=proof,p_revision={k:rev[k] for k in ("source_receipts","cover_sha256","voice_sha256")}))
        need(result.get("accepted") is True,"atomic_revision_rejected_no_retry")
        fresh=one("platform_outputs",id=o["id"]);old=one("studio_render_claims_4403",claim_id=OLD_CLAIM)
        need(old["state"]=="settled" and old["terminal_proof"]==proof and old["payload"]==c["payload"] and old["source_snapshot"]==c["source_snapshot"] and fresh["render_total_frames"]==900 and fresh["render_clip_list"]==d["render_clip_list"] and fresh["thumbnail_url"]==cover and fresh["scheduled_post_date"]==o["scheduled_post_date"] and fresh["publish_status"]==o["publish_status"] and fresh["production_approved_at"]==o["production_approved_at"] and fresh["auto_publish_enabled"]==o["auto_publish_enabled"],"atomic_revision_readback")
        print("TRAM_TIKTOK=source_revised_old_render_rejected",flush=True)
    with g.exact_preparation_slot(wait_seconds=45) as owned:
        owned();health();fresh=one("platform_outputs",id=o["id"])
        cs=[x for x in rows("studio_render_claims_4403",output_id=o["id"]) if x["claim_id"]!=OLD_CLAIM]
        if not cs and fresh["render_status"]=="Ready for Render" and fresh["remotion_job_id"] is None:
            result=process_one(output_record_id=o["airtable_record_id"])
            cs=[x for x in rows("studio_render_claims_4403",output_id=o["id"]) if x["claim_id"]!=OLD_CLAIM]
        need(len(cs)<=1,"replacement_claim_count")
        print("TRAM_TIKTOK="+("replacement_claim_owned" if cs else "ordinary_admission_pending"),flush=True)
    end=time.monotonic()+300
    while time.monotonic()<end:
        a=one("platform_outputs",id=o["id"]);cs=[x for x in rows("studio_render_claims_4403",output_id=o["id"]) if x["claim_id"]!=OLD_CLAIM]
        need(len(cs)<=1,"replacement_claim_count")
        if not cs:
            time.sleep(8);continue
        cl=cs[0];job=cl.get("job_id")
        if cl["state"]=="claimed":time.sleep(8);continue
        need(re.fullmatch("job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}",job or "") and cl["status_url"]=="http://127.0.0.1:3333/status/"+job and a["remotion_job_id"]==job and cl["payload"]["durationInFrames"]==900,"replacement_identity")
        if cl["state"]=="settled":
            need(cl["terminal_proof"]["status"]=="completed" and a["output_status"]=="Ready for Review" and a["render_status"]=="Rendered" and a["final_file_url"] and a["studio_preview_url"] and a["scheduled_post_date"]==o["scheduled_post_date"],"delivery_receipt")
            print("TRAM_TIKTOK=delivered",flush=True);return
        need(cl["state"]=="attached" and a["output_status"]=="In Production" and a["render_status"]=="Rendering" and a["scheduled_post_date"]==o["scheduled_post_date"] and a["production_approved_at"] is None and a["published_at"] is None and a["studio_scheduled_at"] is None and a["auto_publish_enabled"] is not True,"harvest_fence")
        status=req("GET",cl["status_url"]);route=_classify_status(status);need(_status_payload(status).get("jobId")==job,"provider_identity")
        if route=="complete":
            health();record=client.get_record(PLATFORM_OUTPUTS_TABLE,o["airtable_record_id"]);m=claim_marker(record)
            need(m and m["claim_id"]==cl["claim_id"] and m["job_id"]==job,"exact_harvest_claim")
            process_one_output(client,record)
            # Never replay ambiguous harvest here; ordinary R5 owns continuation.
            after=one("studio_render_claims_4403",claim_id=cl["claim_id"])
            if after["state"]!="settled":break
        elif route not in ("pending","processing"):break
        time.sleep(8)
    print("TRAM_TIKTOK=ordinary_continuation_pending",flush=True)
if __name__=="__main__":
    if "--self-test" in sys.argv:fixture()
    else:
        try:main()
        except Exception as exc:
            code=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch("[a-zA-Z0-9_]+",str(exc)) else type(exc).__name__
            print("TRAM_TIKTOK_BLOCKED="+code,flush=True);sys.exit(1)
