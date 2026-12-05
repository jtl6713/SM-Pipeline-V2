"""Archive only the exact owner-approved #3096 candidate bytes. No canonical writes."""
import argparse,importlib.util,json,os,re,sys
from pathlib import Path
def selftest():
    assert len(SCOPE["targets"])==8
    assert {x["output"] for x in SCOPE["targets"].values()}=={4669,4671,5197,6083,6095,6096,10573,10574}
    assert SCOPE["approval_comment"]=="7268839157"
    assert sum(len(s["urls"]) for s in SCOPE["targets"].values())==26
    print("OWNER_REVIEWED_ARCHIVE_SELFTEST=PASS")
def main(a):
    from dotenv import load_dotenv
    base=Path.cwd()/"Services"/"pipeline-runner"/"service";load_dotenv(base/".env",override=False)
    if not os.getenv("PORT","").strip():os.environ["PORT"]="3350"
    sys.path.insert(0,str(base))
    spec=importlib.util.spec_from_file_location("qualification",a.qualifier);q=importlib.util.module_from_spec(spec);spec.loader.exec_module(q)
    from integrations.google_drive import GoogleDriveClient
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    import requests
    q.require(os.environ["SUPABASE_URL"].rstrip("/")==q.PROJECT and enabled() and not recovery_read_only_active() and not circuit_open(),"governor_or_project_unavailable")
    health=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    q.require(health.get("ok") is True and health.get("studio_write_source")=="supabase","canonical_runner_unverified")
    candidates=json.loads(Path(a.candidates).read_text())["candidates"]
    frozen=json.loads(Path(a.inventory).read_text())["targets"];targets={t["record_id"]:t for t in frozen}
    g=GoogleDriveClient();cache={};outcomes=[]
    with resource_slot("recovery_media_stage",key="issue3096-owner-approved-archive",limit=1,wait_seconds=0):
        for rid,s in SCOPE["targets"].items():
            r=q.one("platform_outputs",{"airtable_record_id":"eq."+rid})
            p=q.one("content_profiles",{"id":"eq."+r["content_profile_id"]},"airtable_record_id")
            q.preflight(r,targets[rid],p["airtable_record_id"],q.stamp(q.qualification_clock()))
            q.require(r["output_number"]==s["output"],"scope_changed")
            rows=[]
            if s["output"]==5197:
                q.require(q.sha(q.cdn(s["urls"][0]))==s["sha256"][0],"original_story_bytes_changed")
            else:
                candidate=next(x for x in candidates if x["output"]==s["output"])
                for i,(url,sha) in enumerate(zip(s["urls"],s["sha256"])):
                    fid=(candidate["assets"][i]["source_drive_id"] if candidate.get("assets") else q.drive_id(r["final_file_url"]))
                    q.owner(g,fid)
                    meta=g.get_file(fid,fields="id,parents,mimeType,trashed")
                    q.require(meta.get("id")==fid and not meta.get("trashed") and len(meta.get("parents",[]))==1,"source_folder_unverified")
                    parent=meta["parents"][0]
                    if sha not in cache:
                        payload=q.cdn(url);q.require(q.sha(payload)==sha,"reviewed_candidate_changed")
                        suffix=".jpg" if candidate.get("assets") else ".mp4";mime="image/jpeg" if suffix==".jpg" else "video/mp4"
                        filename="issue3096-owner-approved-"+sha+suffix
                        found=g.list_files(query="'"+parent+"' in parents and name = '"+filename+"' and trashed = false",page_size=2,fields="files(id,name,mimeType)")
                        q.require(len(found)<=1,"archive_identity_ambiguous")
                        if found:archive_id=found[0]["id"]
                        else:
                            archive_id=g.generate_file_id()
                            print("OWNER_REVIEWED_ARCHIVE_RESERVED="+json.dumps({"sha256":sha,"file_id":archive_id,"parent":parent}),flush=True)
                            created=g.upload_file(parent,filename,payload,mime,reserved_id=archive_id)
                            q.require(created.get("id")==archive_id,"archive_upload_unconfirmed")
                        q.owner(g,archive_id)
                        saved,saved_mime=g.download_file(archive_id,timeout=90)
                        q.require(q.sha(saved)==sha and str(saved_mime).split(";")[0]==mime,"archive_readback_changed")
                        cache[sha]={"file_id":archive_id,"sha256":sha,"drive_url":"https://drive.google.com/file/d/"+archive_id+"/view","source_drive_id":fid}
                    rows.append(cache[sha])
            latest=q.one("platform_outputs",{"airtable_record_id":"eq."+rid})
            q.require(all(latest.get(k)==r.get(k) for k in q.CAS),"canonical_revision_changed")
            result={"output":s["output"],"record_id":rid,"original_updated_at":r["updated_at"],"archives":rows,"verified_at":q.qualification_clock(),"verified":True}
            outcomes.append(result);print("OWNER_REVIEWED_ARCHIVE_OUTPUT="+json.dumps(result,separators=(",",":")),flush=True)
    print("OWNER_REVIEWED_ARCHIVE="+json.dumps({"outcomes":outcomes,"canonical_writes":0,"provider_writes":0,"schedule_writes":0},separators=(",",":")),flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--scope",required=True);p.add_argument("--candidates");p.add_argument("--qualifier");p.add_argument("--inventory");a=p.parse_args()
    SCOPE=json.loads(Path(a.scope).read_text());selftest()
    if not a.self_test:main(a)


