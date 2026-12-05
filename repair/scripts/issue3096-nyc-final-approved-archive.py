"""Archive exact owner-approved NYC video candidates. Never bind, schedule or publish."""
import argparse, importlib.util, json, os, re, sys, tempfile
from pathlib import Path
ROWS=[
 {
  "output": 7841,
  "record_id": "recZ4N4wlmbX4AIOa",
  "platform": "Instagram",
  "kind": "Instagram Reel",
  "parent": "recERUh2cykIOpXrY",
  "profile_id": "recgtK8Z7eNADNtVy",
  "drive": "1QFchjA2EFeq5rIEf6biVTlDLMue1Ls3w",
  "approval": "2026-10-20T17:20:03.476Z",
  "url": "https://media.chicagoshining.com/studio/previews/recZ4N4wlmbX4AIOa/jobs/job-20261020062402-2762397c.mp4",
  "candidate": "https://media.chicagoshining.com/studio/previews/repairs/issue3096/nyc-three-duration/7843-2958d0d97a4fdaa5911ed6a96590df68f43ba10fc8396a6f9962b3e6f8c21738.mp4",
  "original": "e580a0cc081c529b0f51bae72c6a4b7bc8dfc21e172aa06c74f3eeca2e94bb64",
  "digest": "2958d0d97a4fdaa5911ed6a96590df68f43ba10fc8396a6f9962b3e6f8c21738"
 },
 {
  "output": 7849,
  "record_id": "recb8w8x9xnZSeSIp",
  "platform": "Instagram",
  "kind": "Instagram Reel",
  "parent": "rec9WOj2HBB0WSE5A",
  "profile_id": "recgtK8Z7eNADNtVy",
  "drive": "1rb1DpaHZQOSANzyLiANFTV-24czm5HHV",
  "approval": "2026-10-20T17:17:14.073Z",
  "url": "https://media.chicagoshining.com/studio/previews/recb8w8x9xnZSeSIp/jobs/job-20261020062704-a3e709f5.mp4",
  "candidate": "https://media.chicagoshining.com/studio/previews/repairs/issue3096/7851-duration/7851-2cbcc10fea7f69ef8931893e35eba16322d281e929be28eb1cc9f4a004c9e11b.mp4",
  "original": "368965acaf3953bc5d6e63a7f6200666354761cc0704519eb2406bdec5650231",
  "digest": "2cbcc10fea7f69ef8931893e35eba16322d281e929be28eb1cc9f4a004c9e11b"
 },
 {
  "output": 7869,
  "record_id": "reckGYeM93u3vGchi",
  "platform": "Facebook",
  "kind": "Facebook Reel",
  "parent": "recBy944iD464It3Q",
  "profile_id": "recgtK8Z7eNADNtVy",
  "drive": "1Nk2yo9lMOlWStGSMo1sIk9xfLJdsC3nl",
  "approval": "2026-10-20T17:21:00.938Z",
  "url": "https://media.chicagoshining.com/studio/previews/reckGYeM93u3vGchi/jobs/job-20261020063652-6ec603f8.mp4",
  "candidate": "https://media.chicagoshining.com/studio/previews/repairs/issue3096/7869-duration/7869-499bdf9f9c91f585935e66e842d2a8b1d3b11d21df59da04383225efaa5684a7.mp4",
  "original": "08bc86ec6c36e5c1dce2348d5dbf3662caf5487b47cff746579a23d6f4cb8b15",
  "digest": "499bdf9f9c91f585935e66e842d2a8b1d3b11d21df59da04383225efaa5684a7"
 }
]
APPROVED={t["output"]:(t["original"],t["digest"]) for t in ROWS}
APPROVAL_COMMENT="7439302205"
def module(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def selftest():
    assert {r["output"] for r in ROWS}=={7841,7849,7869}
    assert len({r["record_id"] for r in ROWS})==len({r["drive"] for r in ROWS})==3
    assert all(r["profile_id"]=="recgtK8Z7eNADNtVy" and re.fullmatch(r"rec[A-Za-z0-9]{14}",r["record_id"]) for r in ROWS)
    assert set(APPROVED)=={7841,7849,7869} and all(re.fullmatch("[a-f0-9]{64}",h) for hashes in APPROVED.values() for h in hashes)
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
    def preflight(t):
        r=q.one("platform_outputs",{"airtable_record_id":"eq."+t["record_id"]})
        p=q.one("content_profiles",{"id":"eq."+r["content_profile_id"]},"id,airtable_record_id")
        # Archive-only verification permits either original overdue clock or a committed
        # schedule-only recovery. No lifecycle changes are made by this script.
        b=r.get("error_messages") or {}
        approval=b.get("Review_Decision_At")
        q.require(r["output_number"]==t["output"] and r["airtable_record_id"]==t["record_id"] and r["content_item_airtable_id"]==t["parent"] and r["platform"]==t["platform"] and r["platform_output_type"]==t["kind"] and p["airtable_record_id"]==t["profile_id"],"target_identity_changed")
        q.require(r["review_status"]=="Approved" and r["output_status"]=="Approved for Publishing" and r["publish_status"] in ("Ready to Schedule","Ready to Publish") and r["publish_method"]=="Automated" and r["auto_publish_enabled"] is True and r["do_not_publish"] is False and r.get("publish_retry_eligible") is not False and not any(r.get(k) for k in ("published_at","platform_post_url","test_run_id","publish_hold_reason","platform_publish_response","platform_publish_response_text")),"target_protection_changed")
        q.require(not any(b.get(k) for k in ("Platform_Post_ID","Platform_Media_ID","Instagram_Reel_Container_ID","FB_Post_ID","FB_Video_ID","Publish_Locked_By","Publish_Locked_At","Studio_Render_Review_Hold_Active","Studio_3096_Historical_Qualification","Studio_3096_Historical_MAE_Receipt","Studio_3096_Owner_Reviewed_Media_v1")) and not b.get("Publish_Attempt_Count"),"provider_or_media_state_changed")
        receipt=b.get("Studio_NYC_Ambiguous_Dispatch_MAE_Receipt_v1")
        if receipt:
            q.require(receipt.get("state")=="committed" and receipt.get("output_record_id")==t["record_id"] and receipt.get("final_file_url")==r["final_file_url"] and q.stamp(receipt["scheduled_for"])==q.stamp(r["scheduled_post_date"])==q.stamp(r["studio_scheduled_at"]),"schedule_only_receipt_changed")
        else:
            q.require(q.stamp(r["scheduled_post_date"])<q.stamp(q.qualification_clock()) and not r.get("studio_scheduled_at"),"original_clock_changed")
        q.require(q.stamp(approval)==q.stamp(t["approval"]) and q.drive_id(r["final_file_url"])==t["drive"] and (r.get("publish_asset_url") or r.get("studio_preview_url"))==t["url"] and r["aspect_ratio"]=="9:16","original_approved_identity_changed")
        parent=q.one("content_items",{"id":"eq."+r["content_item_id"]},"id,extras")
        q.require(float(parent["extras"]["Content_Duration"])==30 and parent["extras"].get("Include_Voiceover")=="Yes" and parent["extras"].get("Include_Background_Music")=="Yes","original_target_changed")
        return r,parent,approval
    with resource_slot("recovery_media_stage",key="issue3096-nyc-final-approved-archive",limit=1,wait_seconds=0),tempfile.TemporaryDirectory() as td:
        for t in ROWS:
            n=t["output"];result={"output":n,"verified":False,"fresh_factory_review_required":True}
            try:
                healthy();before,parent,approved=preflight(t)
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
                url=t["candidate"]
                payload=q.cdn(url);q.require(q.sha(payload)==digest and 0<len(payload)<100*1024*1024,"approved_candidate_hash_changed")
                candidate=Path(td)/(str(n)+"-approved.mp4");candidate.write_bytes(payload)
                h.check_media(candidate,900,1080,1920)
                h.run(["ffmpeg","-v","error","-xerror","-nostdin","-i",str(candidate),"-f","null","-"],120)
                corr=h.verify_audio_retention(source,candidate,30)
                healthy();q.require(preflight(t)==(before,parent,approved),"canonical_revision_changed")
                meta=drive.get_file(t["drive"],fields="id,parents,mimeType,trashed")
                q.require(meta.get("id")==t["drive"] and not meta.get("trashed") and len(meta.get("parents",[]))==1,"source_folder_unverified")
                folder=meta["parents"][0]
                q.require(re.fullmatch(r"[A-Za-z0-9_-]+",folder),"archive_folder_invalid")
                filename="issue3096-owner-approved-"+digest+".mp4"
                found=drive.list_files(query="'"+folder+"' in parents and name = '"+filename+"' and trashed = false",page_size=2,fields="files(id,name,mimeType)")
                q.require(len(found)<=1,"archive_identity_ambiguous")
                healthy();q.require(preflight(t)==(before,parent,approved),"canonical_revision_changed")
                if found:archive_id=found[0]["id"]
                else:
                    archive_id=drive.generate_file_id()
                    print("ISSUE3096_NYC_ARCHIVE_RESERVED="+json.dumps({"output":n,"file_id":archive_id,"sha256":digest}),flush=True)
                    created=drive.upload_file(folder,filename,payload,"video/mp4",reserved_id=archive_id)
                    q.require(created.get("id")==archive_id,"archive_upload_unconfirmed")
                q.owner(drive,archive_id)
                saved,mime=drive.download_file(archive_id,timeout=90)
                q.require(q.sha(saved)==digest and str(mime).split(";")[0]=="video/mp4","archive_readback_changed")
                q.require(preflight(t)==(before,parent,approved),"canonical_revision_changed_after_stage")
                result.update(verified=True,original_sha256=original_digest,candidate_url=url,candidate_sha256=digest,candidate_seconds=30,candidate_frames=900,voice_seconds=seconds,original_audio_min_correlation=corr,scene_order_preserved=True,archive_drive_id=archive_id,archive_drive_url="https://drive.google.com/file/d/"+archive_id+"/view",approval_comment=APPROVAL_COMMENT,review_provenance="owner_chat_acceptance_not_authenticated_factory_submission",original_updated_at=before["updated_at"],verified_at=q.qualification_clock(),fresh_factory_review_required=False)
            except Exception as e:
                result["reason"]=str(e) if isinstance(e,(ValueError,RuntimeError,AssertionError)) and re.fullmatch("[a-z_]+",str(e)) else type(e).__name__
            results.append(result);print("ISSUE3096_NYC_ARCHIVE_OUTCOME="+json.dumps(result,separators=(",",":")),flush=True)
    print("ISSUE3096_NYC_ARCHIVES="+json.dumps(dict(outcomes=results,canonical_writes=0,provider_writes=0,schedule_writes=0,candidates_bound=False),separators=(",",":")),flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--qualifier");p.add_argument("--duration");p.add_argument("--audio");a=p.parse_args()
    selftest()
    if not a.self_test:main(a)
