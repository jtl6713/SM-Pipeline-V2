"""Archive exact owner-approved #9697 video candidate. Never bind, schedule or publish."""
import argparse, importlib.util, json, os, re, sys, tempfile
from pathlib import Path
ROWS=[{"output":9697,"record_id":"rechzj3ciSq5yPR47","platform":"Instagram","profile_id":"recT2rbKX3MF7cVFU","drive":"118w2Rq3ldZHdsyLrfefiCfl3erEnaJHD","approval":"2026-11-03T00:22:01.384Z","url":"https://media.chicagoshining.com/studio/previews/rechzj3ciSq5yPR47/jobs/job-20261101212634-f93569e0.mp4"}]
APPROVED={9697:("0dd953d810dd2d073ccae01197ad7034f6948b1387d06dc1db1c83e348bdf16f","98a4cd159be8c546b5ff9c5a63efb78d10e0197c92fe470cb6a59180041508c5")}
APPROVAL_COMMENT="7352691426"
def module(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def selftest():
    assert {r["output"] for r in ROWS}=={9697}
    assert len({r["record_id"] for r in ROWS})==len({r["drive"] for r in ROWS})==1
    assert all(r["profile_id"]=="recT2rbKX3MF7cVFU" and re.fullmatch(r"rec[A-Za-z0-9]{14}",r["record_id"]) for r in ROWS)
    assert set(APPROVED)=={9697} and all(re.fullmatch("[a-f0-9]{64}",h) for hashes in APPROVED.values() for h in hashes)
    print("ISSUE3096_9697_SCOPE=PASS")
def main(a):
    from dotenv import load_dotenv
    base=Path.cwd()/"Services"/"pipeline-runner"/"service"
    load_dotenv(base/".env",override=False)
    if not os.getenv("PORT","").strip():os.environ["PORT"]="3350"
    sys.path.insert(0,str(base))
    q=module("qualifier",a.qualifier);h=module("duration",a.duration);audio=module("audio",a.audio)
    from integrations.google_drive import GoogleDriveClient
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    import requests
    def healthy():
        q.require(os.environ["SUPABASE_URL"].rstrip("/")==q.PROJECT and enabled() and not recovery_read_only_active() and not circuit_open(),"governor_or_project_unavailable")
    healthy()
    status=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    q.require(status.get("ok") is True and status.get("studio_write_source")=="supabase","canonical_runner_unverified")
    drive=GoogleDriveClient();results=[]
    def read(t):
        r=q.one("platform_outputs",{"airtable_record_id":"eq."+t["record_id"]})
        p=q.one("content_profiles",{"id":"eq."+r["content_profile_id"]},"id,airtable_record_id")
        approval=q.preflight(r,t,p["airtable_record_id"],q.stamp(q.qualification_clock()))
        q.require(q.stamp(approval)==q.stamp(t["approval"]) and q.drive_id(r["final_file_url"])==t["drive"] and r["publish_asset_url"]==t["url"] and r["aspect_ratio"]=="9:16","original_approved_identity_changed")
        parent=q.one("content_items",{"id":"eq."+r["content_item_id"]},"id,extras")
        q.require(r["platform_output_type"]=="Instagram Reel" and float(q.planned_seconds(r,parent,30))==15 and parent["extras"].get("Include_Voiceover")=="No" and not parent["extras"].get("Voiceover_URL") and parent["extras"].get("Include_Background_Music")=="Yes" and r.get("studio_effective_voiceover_mode") is None and r.get("studio_effective_background_music_mode") is None,"original_target_changed")
        return r,parent,approval
    with resource_slot("recovery_media_stage",key="issue3096-9697-approved-archive",limit=1,wait_seconds=0),tempfile.TemporaryDirectory() as td:
        for t in ROWS:
            n=t["output"];result={"output":n,"verified":False,"fresh_factory_review_required":True}
            try:
                healthy();before,parent,approved=read(t)
                q.owner(drive,t["drive"],approved)
                raw,mime=drive.download_file(t["drive"],timeout=90)
                q.require(str(mime).startswith("video/") and 0<len(raw)<100*1024*1024 and q.sha(raw)==q.sha(q.cdn(t["url"])),"original_drive_public_bytes_differ")
                source=Path(td)/(str(n)+"-source.mp4");source.write_bytes(raw)
                streams=h.probe(source);video=[s for s in streams if s["codec_type"]=="video"]
                q.require(len(video)==1 and video[0]["avg_frame_rate"]=="30/1","source_frame_rate")
                frames=int(video[0]["nb_frames"]);result["original_frames"]=frames
                q.require(frames==578,"source_not_longer_than_plan")
                h.check_media(source,frames,1080,1920)
                h.run(["ffmpeg","-v","error","-xerror","-nostdin","-i",str(source),"-f","null","-"],120)
                seconds=0
                original_digest,digest=APPROVED[n]
                q.require(q.sha(raw)==original_digest,"original_source_hash_changed")
                url="https://media.chicagoshining.com/studio/previews/repairs/issue3096/four-duration-batch/"+str(n)+"-"+digest+".mp4"
                payload=q.cdn(url);q.require(q.sha(payload)==digest and 0<len(payload)<100*1024*1024,"approved_candidate_hash_changed")
                candidate=Path(td)/(str(n)+"-approved.mp4");candidate.write_bytes(payload)
                h.check_media(candidate,450,1080,1920)
                h.run(["ffmpeg","-v","error","-xerror","-nostdin","-i",str(candidate),"-f","null","-"],120)
                corr=h.verify_audio_retention(source,candidate,15)
                healthy();q.require(read(t)==(before,parent,approved),"canonical_revision_changed")
                meta=drive.get_file(t["drive"],fields="id,parents,mimeType,trashed")
                q.require(meta.get("id")==t["drive"] and not meta.get("trashed") and len(meta.get("parents",[]))==1,"source_folder_unverified")
                folder=meta["parents"][0]
                q.require(re.fullmatch(r"[A-Za-z0-9_-]+",folder),"archive_folder_invalid")
                filename="issue3096-owner-approved-"+digest+".mp4"
                found=drive.list_files(query="'"+folder+"' in parents and name = '"+filename+"' and trashed = false",page_size=2,fields="files(id,name,mimeType)")
                q.require(len(found)<=1,"archive_identity_ambiguous")
                healthy();q.require(read(t)==(before,parent,approved),"canonical_revision_changed")
                if found:archive_id=found[0]["id"]
                else:
                    archive_id=drive.generate_file_id()
                    print("ISSUE3096_9697_ARCHIVE_RESERVED="+json.dumps({"output":n,"file_id":archive_id,"sha256":digest}),flush=True)
                    created=drive.upload_file(folder,filename,payload,"video/mp4",reserved_id=archive_id)
                    q.require(created.get("id")==archive_id,"archive_upload_unconfirmed")
                q.owner(drive,archive_id)
                saved,mime=drive.download_file(archive_id,timeout=90)
                q.require(q.sha(saved)==digest and str(mime).split(";")[0]=="video/mp4","archive_readback_changed")
                q.require(read(t)==(before,parent,approved),"canonical_revision_changed_after_stage")
                result.update(verified=True,original_sha256=original_digest,candidate_url=url,candidate_sha256=digest,candidate_seconds=15,candidate_frames=450,voice_seconds=seconds,original_audio_min_correlation=corr,scene_order_preserved=True,archive_drive_id=archive_id,archive_drive_url="https://drive.google.com/file/d/"+archive_id+"/view",approval_comment=APPROVAL_COMMENT,review_provenance="owner_chat_acceptance_not_authenticated_factory_submission",original_updated_at=before["updated_at"],verified_at=q.qualification_clock(),fresh_factory_review_required=False)
            except Exception as e:
                result["reason"]=str(e) if isinstance(e,(ValueError,RuntimeError,AssertionError)) and re.fullmatch("[a-z_]+",str(e)) else type(e).__name__
            results.append(result);print("ISSUE3096_9697_ARCHIVE_OUTCOME="+json.dumps(result,separators=(",",":")),flush=True)
    print("ISSUE3096_9697_ARCHIVES="+json.dumps(dict(outcomes=results,canonical_writes=0,provider_writes=0,schedule_writes=0,candidates_bound=False),separators=(",",":")),flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--qualifier");p.add_argument("--duration");p.add_argument("--audio");a=p.parse_args()
    selftest()
    if not a.self_test:main(a)
