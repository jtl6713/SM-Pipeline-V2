"""Four exact overdue videos: stage independent review candidates; preserve original approval and bytes."""
import argparse, importlib.util, json, os, re, sys, tempfile
from pathlib import Path
ROWS=[
    {
        "output": 1792,
        "record_id": "recNcPJ2XnzJq7Zo2",
        "platform": "Instagram",
        "profile_id": "recpNlNn6U6eq0M9r",
        "drive": "1iGC4sEJ5sWQxQsJpVbuw5GuTf51GxkY8",
        "approval": "2026-10-06T18:52:25.277Z",
        "url": "https://media.chicagoshining.com/studio/previews/recNcPJ2XnzJq7Zo2/current.mp4",
        "target": 45.325,
        "voice": True,
        "type": "Instagram Reel"
    },
    {
        "output": 1810,
        "record_id": "rec7tq3Oi80e8EDv0",
        "platform": "Instagram",
        "profile_id": "recpNlNn6U6eq0M9r",
        "drive": "1sx6MroKPWbFenLLFQVYIzDAo52CWcZbl",
        "approval": "2026-10-06T18:56:39.863Z",
        "url": "https://media.chicagoshining.com/studio/previews/rec7tq3Oi80e8EDv0/current.mp4",
        "target": 52.756,
        "voice": True,
        "type": "Instagram Reel"
    },
    {
        "output": 9697,
        "record_id": "rechzj3ciSq5yPR47",
        "platform": "Instagram",
        "profile_id": "recT2rbKX3MF7cVFU",
        "drive": "118w2Rq3ldZHdsyLrfefiCfl3erEnaJHD",
        "approval": "2026-11-03T00:22:01.384Z",
        "url": "https://media.chicagoshining.com/studio/previews/rechzj3ciSq5yPR47/jobs/job-20261101212634-f93569e0.mp4",
        "target": 15,
        "voice": False,
        "type": "Instagram Reel"
    },
    {
        "output": 9698,
        "record_id": "reckXdYRLQwD7TIRh",
        "platform": "Instagram",
        "profile_id": "recT2rbKX3MF7cVFU",
        "drive": "19LXJNcYbe1j3PRQ-EQcudCRGhfVyo9n_",
        "approval": "2026-11-03T00:23:31.508Z",
        "url": "https://media.chicagoshining.com/studio/previews/reckXdYRLQwD7TIRh/jobs/job-20261101214549-8bf58aff.mp4",
        "target": 10,
        "voice": False,
        "type": "Instagram Story"
    }
]
def module(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def selftest():
    assert {r["output"] for r in ROWS}=={1792,1810,9697,9698}
    assert len({r["record_id"] for r in ROWS})==len({r["drive"] for r in ROWS})==4
    assert all(r["profile_id"] in {"recpNlNn6U6eq0M9r","recT2rbKX3MF7cVFU"} and re.fullmatch(r"rec[A-Za-z0-9]{14}",r["record_id"]) for r in ROWS)
    assert {r["output"]:round(r["target"]*30) for r in ROWS}=={1792:1360,1810:1583,9697:450,9698:300}
    assert {r["output"] for r in ROWS if r["voice"]}=={1792,1810}
    print("ISSUE3096_FOUR_DURATION_SCOPE=PASS")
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
        q.require(r["platform_output_type"]==t["type"] and float(q.planned_seconds(r,parent,30))==t["target"],"original_target_changed")
        ex=parent["extras"]
        q.require(ex.get("Include_Voiceover")==("Yes" if t["voice"] else "No") and ex.get("Include_Background_Music")=="Yes" and bool(ex.get("Voiceover_URL"))==t["voice"],"original_audio_plan_changed")
        q.require(r.get("studio_effective_voiceover_mode") is None and r.get("studio_effective_background_music_mode") is None,"output_audio_override_changed")
        return r,parent,approval
    with resource_slot("recovery_media_stage",key="issue3096-four-duration-batch",limit=1,wait_seconds=0),tempfile.TemporaryDirectory() as td:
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
                target_frames=round(t["target"]*30);target=target_frames/30
                q.require(frames>target_frames,"original_plan_rerender_required_source_not_longer")
                h.check_media(source,frames,1080,1920)
                h.run(["ffmpeg","-v","error","-xerror","-nostdin","-i",str(source),"-f","null","-"],120)
                seconds=0
                if t["voice"]:
                    voice_id=q.drive_id(parent["extras"]["Voiceover_URL"]);q.owner(drive,voice_id,approved)
                    voice,mime=drive.download_file(voice_id,timeout=90)
                    q.require(str(mime).startswith("audio/") and 0<len(voice)<40*1024*1024,"voice_source_invalid")
                    voice_path=Path(td)/(str(n)+"-voice.audio");voice_path.write_bytes(voice)
                    v=audio.pcm(voice_path);seconds=len(v)/audio.RATE
                    q.require(2<=seconds<=target-1,"narration_exceeds_safe_target_candidate")
                    evidence=audio.stem_evidence(audio.pcm(source),v)
                    q.require(evidence["proven"] and abs(evidence["lag_samples"]/audio.RATE)<=.25 and max(w["seconds"]+2 for w in evidence["windows"])>=seconds-2,"original_narration_alignment_unverified")
                candidate=Path(td)/(str(n)+"-candidate.mp4")
                h.retime(source,candidate,frames,target_frames);h.check_media(candidate,target_frames,1080,1920)
                corr=h.verify_audio_retention(source,candidate,target)
                payload=candidate.read_bytes();q.require(0<len(payload)<100*1024*1024,"candidate_size")
                healthy();q.require(read(t)==(before,parent,approved),"canonical_revision_changed")
                digest=q.sha(payload);key="studio/previews/repairs/issue3096/four-duration-batch/"+str(n)+"-"+digest+".mp4"
                url="https://media.chicagoshining.com/"+key
                r2.put_object(key,payload,"video/mp4")
                q.require(q.sha(q.cdn(url))==digest,"candidate_readback_mismatch")
                q.require(read(t)==(before,parent,approved),"canonical_revision_changed_after_stage")
                result.update(verified=True,original_sha256=q.sha(raw),candidate_url=url,candidate_sha256=digest,candidate_seconds=target,candidate_frames=target_frames,voice_seconds=seconds,original_audio_min_correlation=corr,scene_order_preserved=True)
            except Exception as e:
                result["reason"]=str(e) if isinstance(e,(ValueError,RuntimeError,AssertionError)) and re.fullmatch("[a-z_]+",str(e)) else type(e).__name__
            results.append(result);print("ISSUE3096_FOUR_DURATION_CANDIDATE="+json.dumps(result,separators=(",",":")),flush=True)
    print("ISSUE3096_FOUR_DURATION_CANDIDATES="+json.dumps(dict(outcomes=results,canonical_writes=0,provider_writes=0,schedule_writes=0,candidates_bound=False),separators=(",",":")),flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--qualifier");p.add_argument("--duration");p.add_argument("--audio");a=p.parse_args()
    selftest()
    if not a.self_test:main(a)
