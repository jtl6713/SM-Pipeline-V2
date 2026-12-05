"""Exact three overdue NYC videos: stage separate review candidates, never bind or publish."""
import argparse, importlib.util, json, os, re, sys, tempfile
from pathlib import Path
ROWS=[
 dict(output=5769,record_id="recRcxOgEgGsGWZaL",platform="Instagram",profile_id="recgtK8Z7eNADNtVy",drive="1wGUnWZ1q5OWqMAmFq7z49BcYmL8MS92s",approval="2026-10-18T22:28:31.629Z",url="https://media.chicagoshining.com/studio/previews/recRcxOgEgGsGWZaL/jobs/job-20261018062618-7066abcc.mp4"),
 dict(output=7843,record_id="recvGSzv5KLcJJrNe",platform="YouTube",profile_id="recgtK8Z7eNADNtVy",drive="1QFchjA2EFeq5rIEf6biVTlDLMue1Ls3w",approval="2026-10-20T17:17:53.788Z",url="https://media.chicagoshining.com/studio/previews/recZ4N4wlmbX4AIOa/jobs/job-20261020062402-2762397c.mp4"),
 dict(output=7868,record_id="rec0fA7mO3IO3PqqP",platform="YouTube",profile_id="recgtK8Z7eNADNtVy",drive="19hRcyhdv9tlTO_NdTlKH1t55lGTESw2W",approval="2026-10-20T17:16:33.802Z",url="https://media.chicagoshining.com/studio/previews/rec0fA7mO3IO3PqqP/jobs/job-20261020063250-da2f1439.mp4"),
]
def module(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def selftest():
    assert {r["output"] for r in ROWS}=={5769,7843,7868}
    assert len({r["record_id"] for r in ROWS})==len({r["drive"] for r in ROWS})==3
    assert all(r["profile_id"]=="recgtK8Z7eNADNtVy" and re.fullmatch(r"rec[A-Za-z0-9]{14}",r["record_id"]) for r in ROWS)
    print("ISSUE3096_NYC_THREE_SCOPE=PASS")
def main(a):
    from dotenv import load_dotenv
    base=Path.cwd()/"Services"/"pipeline-runner"/"service"
    load_dotenv(base/".env",override=False)
    if not os.getenv("PORT","").strip():os.environ["PORT"]="3350"
    sys.path.insert(0,str(base))
    q=module("qualifier",a.qualifier);h=module("duration",a.duration);audio=module("audio",a.audio)
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    import requests
    def healthy():
        q.require(os.environ["SUPABASE_URL"].rstrip("/")==q.PROJECT and enabled() and not recovery_read_only_active() and not circuit_open(),"governor_or_project_unavailable")
    healthy()
    status=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    q.require(status.get("ok") is True and status.get("studio_write_source")=="supabase","canonical_runner_unverified")
    drive=GoogleDriveClient();r2=R2UploadClient();results=[]
    def read(t):
        r=q.one("platform_outputs",{"airtable_record_id":"eq."+t["record_id"]})
        p=q.one("content_profiles",{"id":"eq."+r["content_profile_id"]},"id,airtable_record_id")
        approval=q.preflight(r,t,p["airtable_record_id"],q.stamp(q.qualification_clock()))
        q.require(q.stamp(approval)==q.stamp(t["approval"]) and q.drive_id(r["final_file_url"])==t["drive"] and r["publish_asset_url"]==t["url"] and r["aspect_ratio"]=="9:16","original_approved_identity_changed")
        parent=q.one("content_items",{"id":"eq."+r["content_item_id"]},"id,extras")
        q.require(float(parent["extras"]["Content_Duration"])==30,"original_target_changed")
        return r,parent,approval
    with resource_slot("recovery_media_stage",key="issue3096-nyc-three-duration",limit=1,wait_seconds=0),tempfile.TemporaryDirectory() as td:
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
                candidate=Path(td)/(str(n)+"-candidate.mp4")
                h.retime(source,candidate,frames,900);h.check_media(candidate,900,1080,1920)
                corr=h.verify_audio_retention(source,candidate,30)
                payload=candidate.read_bytes();q.require(0<len(payload)<100*1024*1024,"candidate_size")
                healthy();q.require(read(t)==(before,parent,approved),"canonical_revision_changed")
                digest=q.sha(payload);key="studio/previews/repairs/issue3096/nyc-three-duration/"+str(n)+"-"+digest+".mp4"
                url="https://media.chicagoshining.com/"+key
                r2.put_object(key,payload,"video/mp4")
                q.require(q.sha(q.cdn(url))==digest,"candidate_readback_mismatch")
                q.require(read(t)==(before,parent,approved),"canonical_revision_changed_after_stage")
                result.update(verified=True,original_sha256=q.sha(raw),candidate_url=url,candidate_sha256=digest,candidate_seconds=30,candidate_frames=900,voice_seconds=seconds,original_audio_min_correlation=corr,scene_order_preserved=True)
            except Exception as e:
                result["reason"]=str(e) if isinstance(e,(ValueError,RuntimeError,AssertionError)) and re.fullmatch("[a-z_]+",str(e)) else type(e).__name__
            results.append(result);print("ISSUE3096_NYC_CANDIDATE="+json.dumps(result,separators=(",",":")),flush=True)
    print("ISSUE3096_NYC_CANDIDATES="+json.dumps(dict(outcomes=results,canonical_writes=0,provider_writes=0,schedule_writes=0,candidates_bound=False),separators=(",",":")),flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--qualifier");p.add_argument("--duration");p.add_argument("--audio");a=p.parse_args()
    selftest()
    if not a.self_test:main(a)
