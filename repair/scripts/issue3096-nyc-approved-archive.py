"""Archive exact owner-approved NYC video candidates. Never bind, schedule or publish."""
import argparse, importlib.util, json, os, re, sys, tempfile
from pathlib import Path
ROWS=[
 dict(output=5769,record_id="recRcxOgEgGsGWZaL",platform="Instagram",profile_id="recgtK8Z7eNADNtVy",drive="1wGUnWZ1q5OWqMAmFq7z49BcYmL8MS92s",approval="2026-10-18T22:28:31.629Z",url="https://media.chicagoshining.com/studio/previews/recRcxOgEgGsGWZaL/jobs/job-20261018062618-7066abcc.mp4"),
 dict(output=7843,record_id="recvGSzv5KLcJJrNe",platform="YouTube",profile_id="recgtK8Z7eNADNtVy",drive="1QFchjA2EFeq5rIEf6biVTlDLMue1Ls3w",approval="2026-10-20T17:17:53.788Z",url="https://media.chicagoshining.com/studio/previews/recZ4N4wlmbX4AIOa/jobs/job-20261020062402-2762397c.mp4"),
 dict(output=7868,record_id="rec0fA7mO3IO3PqqP",platform="YouTube",profile_id="recgtK8Z7eNADNtVy",drive="19hRcyhdv9tlTO_NdTlKH1t55lGTESw2W",approval="2026-10-20T17:16:33.802Z",url="https://media.chicagoshining.com/studio/previews/rec0fA7mO3IO3PqqP/jobs/job-20261020063250-da2f1439.mp4"),
]
APPROVED={
 5769:("c5acacd301db20333a8239102c70ccc6432161c4129c43e2b40c9ae98197a67b","596376cb0ae1c4c5da98729fe19b54bfa5447862522796469ba1c6985871ad23"),
 7843:("e580a0cc081c529b0f51bae72c6a4b7bc8dfc21e172aa06c74f3eeca2e94bb64","2958d0d97a4fdaa5911ed6a96590df68f43ba10fc8396a6f9962b3e6f8c21738"),
 7868:("f47c3bb54338f42f5d2ee4689e12811477d5e3e5767acf2988c4414764f3ee24","31243a7746706bd0f10f00fd745dd590d471aac47f12a16124ecc5fe78b7385b"),
}
APPROVAL_COMMENT="7336955093"
def module(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def selftest():
    assert {r["output"] for r in ROWS}=={5769,7843,7868}
    assert len({r["record_id"] for r in ROWS})==len({r["drive"] for r in ROWS})==3
    assert all(r["profile_id"]=="recgtK8Z7eNADNtVy" and re.fullmatch(r"rec[A-Za-z0-9]{14}",r["record_id"]) for r in ROWS)
    assert set(APPROVED)=={5769,7843,7868} and all(re.fullmatch("[a-f0-9]{64}",h) for hashes in APPROVED.values() for h in hashes)
    print("ISSUE3096_NYC_THREE_SCOPE=PASS")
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
        q.require(float(parent["extras"]["Content_Duration"])==30,"original_target_changed")
        return r,parent,approval
    with resource_slot("recovery_media_stage",key="issue3096-nyc-approved-archive",limit=1,wait_seconds=0),tempfile.TemporaryDirectory() as td:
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
                q.require(frames>900,"source_not_longer_than_plan")
                h.check_media(source,frames,1080,1920)
                h.run(["ffmpeg","-v","error","-xerror","-nostdin","-i",str(source),"-f","null","-"],120)
                voice_id=q.drive_id(parent["extras"]["Voiceover_URL"]);q.owner(drive,voice_id,approved)
                voice,mime=drive.download_file(voice_id,timeout=90)
                q.require(str(mime).startswith("audio/") and 0<len(voice)<40*1024*1024,"voice_source_invalid")
                voice_path=Path(td)/(str(n)+"-voice.audio");voice_path.write_bytes(voice)
                v=audio.pcm(voice_path);seconds=len(v)/audio.RATE
                q.require(2<=seconds<=29,"narration_exceeds_safe_30_second_candidate")
                evidence=audio.stem_evidence(audio.pcm(source),v)
                q.require(evidence["proven"] and abs(evidence["lag_samples"]/audio.RATE)<=.25 and max(w["seconds"]+2 for w in evidence["windows"])>=seconds-2,"original_narration_alignment_unverified")
                original_digest,digest=APPROVED[n]
                q.require(q.sha(raw)==original_digest,"original_source_hash_changed")
                url="https://media.chicagoshining.com/studio/previews/repairs/issue3096/nyc-three-duration/"+str(n)+"-"+digest+".mp4"
                payload=q.cdn(url);q.require(q.sha(payload)==digest and 0<len(payload)<100*1024*1024,"approved_candidate_hash_changed")
                candidate=Path(td)/(str(n)+"-approved.mp4");candidate.write_bytes(payload)
                h.check_media(candidate,900,1080,1920)
                h.run(["ffmpeg","-v","error","-xerror","-nostdin","-i",str(candidate),"-f","null","-"],120)
                corr=h.verify_audio_retention(source,candidate,30)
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
                    print("ISSUE3096_NYC_ARCHIVE_RESERVED="+json.dumps({"output":n,"file_id":archive_id,"sha256":digest}),flush=True)
                    created=drive.upload_file(folder,filename,payload,"video/mp4",reserved_id=archive_id)
                    q.require(created.get("id")==archive_id,"archive_upload_unconfirmed")
                q.owner(drive,archive_id)
                saved,mime=drive.download_file(archive_id,timeout=90)
                q.require(q.sha(saved)==digest and str(mime).split(";")[0]=="video/mp4","archive_readback_changed")
                q.require(read(t)==(before,parent,approved),"canonical_revision_changed_after_stage")
                result.update(verified=True,original_sha256=original_digest,candidate_url=url,candidate_sha256=digest,candidate_seconds=30,candidate_frames=900,voice_seconds=seconds,original_audio_min_correlation=corr,scene_order_preserved=True,archive_drive_id=archive_id,archive_drive_url="https://drive.google.com/file/d/"+archive_id+"/view",approval_comment=APPROVAL_COMMENT,review_provenance="owner_chat_acceptance_not_authenticated_factory_submission",original_updated_at=before["updated_at"],verified_at=q.qualification_clock(),fresh_factory_review_required=False)
            except Exception as e:
                result["reason"]=str(e) if isinstance(e,(ValueError,RuntimeError,AssertionError)) and re.fullmatch("[a-z_]+",str(e)) else type(e).__name__
            results.append(result);print("ISSUE3096_NYC_ARCHIVE_OUTCOME="+json.dumps(result,separators=(",",":")),flush=True)
    print("ISSUE3096_NYC_ARCHIVES="+json.dumps(dict(outcomes=results,canonical_writes=0,provider_writes=0,schedule_writes=0,candidates_bound=False),separators=(",",":")),flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--qualifier");p.add_argument("--duration");p.add_argument("--audio");a=p.parse_args()
    selftest()
    if not a.self_test:main(a)
