"""Exact two-output duration recovery: preserve original approval/hold; archive exact owner-accepted bytes only."""
import argparse, importlib.util, json, os, re, sys, tempfile
from pathlib import Path

ROWS=[
 dict(output=11190,record_id="recHAiu7VkP4VRiUI",platform="Instagram",profile_id="recF7UAn0LkMZZrWZ",content="recH2iWwVquEQUtia",number=2310,drive="1_pMg5ovXfXgiva1a5FLuavBEFm5HF2Iu",approval="2026-11-25T02:16:14.021Z",request="b4380e5d-5c5e-457b-a541-80d5cdc7868d",url="https://media.chicagoshining.com/studio/previews/recHAiu7VkP4VRiUI/jobs/job-20261125012722-4d5a57d7.mp4",sha="3a8d89caaad9186d176d2902b8f176f5ede10e52392724f0d54c5cb9c1610852",frames=1656,voice="1Z_uaszJJbrYHlwN3a_LUIEOqcwapLcBp"),
 dict(output=11194,record_id="recgtoz6TcTHKgg00",platform="Facebook",profile_id="recT2rbKX3MF7cVFU",content="rec9qS53G7HDoyCL5",number=2312,drive="1JBTPOn0IcMZI6ycUREjRN6DFZlTY2U-u",approval="2026-11-25T02:07:30.130Z",request="870162cd-7e8c-44b8-9fce-3aecbb1cfe52",url="https://media.chicagoshining.com/studio/previews/recVBua7DyEmUQs8X/jobs/job-20261125013809-3f816b06.mp4",sha="acd446ff705f8718cdbfd74f25039487bef0559285beb702263703f71ecf4cea",frames=1164,voice="1KWZMJAhTLP6G63UC27CpdxFWBE-ASNO6"),
]
MUSIC="1lPIWq8UD4x_3fBA0NkupYNLeEAxytK3p"
REUSE_SHA="4c875a368d7035e6c119bb12a3893f32571c4e58355a9fb8269b8f93013706f1"
REUSE_DRIVE="1tH1KPPe9l7dhExVVG_EX6lAB2RZGADu9"
REUSE_URL="https://media.chicagoshining.com/studio/previews/repairs/issue3096/11195/candidate-"+REUSE_SHA+".mp4"
def module(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def selftest():
    assert {r["output"] for r in ROWS}=={11190,11194}
    assert len({r["record_id"] for r in ROWS})==len({r["drive"] for r in ROWS})==2
    assert all(re.fullmatch(r"rec[A-Za-z0-9]{14}",r["record_id"]) and re.fullmatch("[a-f0-9]{64}",r["sha"]) and r["frames"]>900 for r in ROWS)
    print("ISSUE3096_TWO_REEL_SCOPE=PASS")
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
        parent=q.one("content_items",{"id":"eq."+r["content_item_id"]},"id,airtable_record_id,content_profile_id,extras")
        b=r["error_messages"];ap=b["SM_Factory_Supabase_Approval_Receipt"]
        receipt=json.loads(b["Studio_Media_Contract_Receipt_JSON"])
        q.require(r["output_number"]==t["output"] and r["content_number"]==t["number"] and p["airtable_record_id"]==t["profile_id"] and parent["airtable_record_id"]==t["content"] and parent["content_profile_id"]==p["id"] and r["platform"]==t["platform"] and r["platform_output_type"]==t["platform"]+" Reel" and r["aspect_ratio"]=="9:16","original_identity_changed")
        q.require(r["output_status"]=="Approved for Publishing" and r["review_status"]=="Approved" and r["render_status"]=="Rendered" and r["publish_status"] in ("Ready to Schedule","Ready to Publish") and r["auto_publish_enabled"] is True and r["do_not_publish"] is False and r["publish_retry_eligible"] is False and r["publish_hold_reason"]=="Music duration not verified; repair before rendering." and r["publish_hold_source"]=="pipeline" and r["publish_hold_actor"]=="system","original_protection_changed")
        q.require(ap["request_id"]==t["request"] and ap["output_record_id"]==t["record_id"] and ap["profile_record_id"]==t["profile_id"] and ap["actor_provenance"]=="authenticated_factory_submission" and ap["scheduled"] is True and ap["published"] is False and q.stamp(ap["approved_at"])==q.stamp(t["approval"]) and q.stamp(r["publish_hold_set_at"])<q.stamp(r["publish_hold_released_at"])<q.stamp(ap["approved_at"]),"original_approval_changed")
        q.require(not any(r.get(k) for k in ("published_at","platform_post_url","platform_publish_response","platform_publish_response_text","publish_asset_url","test_run_id")) and not any(v for k,v in b.items() if re.search(r"(^Publish_Locked_|^Studio_Publish_Dispatch_|^Publish_Attempt_Count$|^Last_Publish_Attempt_At$|^Platform_Post_ID$|^Platform_Media_ID$|^Instagram_Reel_Container_ID$|^FB_Post_ID$|^FB_Video_ID$|^Studio_Render_Review_Hold_Active$|^Studio_3096_Reviewed_Repair_Candidate)",k)),"provider_or_review_operation_present")
        q.require(q.drive_id(r["final_file_url"])==t["drive"] and r["studio_preview_url"]==t["url"] and r["render_total_frames"]==t["frames"] and receipt["sha256"]==t["sha"] and receipt["contract"]["frames"]==t["frames"] and float(b["Studio_Effective_Video_Duration_Seconds"])==30 and q.drive_id(b["Voiceover_URL"])==t["voice"] and q.drive_id(b["Selected_Music_URL"])==MUSIC and b["Selected_Music_Media_Asset_ID"]=="rec2Tv0guQNHkcACP" and q.drive_id(parent["extras"]["Voiceover_URL"])==t["voice"],"original_media_plan_changed")
        return r,parent,ap
    with resource_slot("recovery_media_stage",key="issue3096-two-owner-accepted-reel-archive",limit=1,wait_seconds=0),tempfile.TemporaryDirectory() as td:
        for t in ROWS:
            n=t["output"];result={"output":n,"verified":False,"fresh_factory_review_required":False}
            try:
                healthy();before,parent,ap=preflight(t);approved=ap["approved_at"]
                q.owner(drive,t["drive"],approved)
                raw,mime=drive.download_file(t["drive"],timeout=90)
                q.require(str(mime).startswith("video/") and 0<len(raw)<100*1024*1024 and q.sha(raw)==t["sha"]==q.sha(q.cdn(t["url"])),"original_bytes_changed")
                source=Path(td)/(str(n)+"-source.mp4");source.write_bytes(raw)
                h.check_media(source,t["frames"],1080,1920)
                h.run(["ffmpeg","-v","error","-xerror","-nostdin","-i",str(source),"-f","null","-"],120)
                stems=[]
                for label,fid in (("voice",t["voice"]),("music",MUSIC)):
                    q.owner(drive,fid,approved)
                    stem,mime=drive.download_file(fid,timeout=90)
                    q.require(str(mime).startswith("audio/") and 0<len(stem)<40*1024*1024,"original_stem_source_invalid")
                    path=Path(td)/(str(n)+"-"+label+".audio");path.write_bytes(stem);stems.append(audio.pcm(path))
                voice,music=stems
                seconds=len(voice)/audio.RATE
                q.require(2<=seconds<=29 and len(music)>=30*audio.RATE,"narration_or_music_duration_invalid")
                mix=audio.pcm(source)[:30*audio.RATE];v=audio.stem_evidence(mix,voice)
                q.require(v["proven"] and abs(v["lag_samples"]/audio.RATE)<=.25 and max(w["seconds"]+2 for w in v["windows"])>=seconds-2,"original_narration_alignment_unverified")
                m=audio.stem_evidence(audio.residual_after_voice(mix,voice,v),music)
                q.require(m["proven"],"original_music_unverified")
                candidate=Path(td)/(str(n)+"-candidate.mp4")
                if n==11194:
                    sib=q.one("platform_outputs",{"airtable_record_id":"eq.recVBua7DyEmUQs8X"})
                    proof=sib["error_messages"]["Studio_3096_Reviewed_Repair_Candidate_v1"]
                    q.require(sib["output_number"]==11195 and proof["original_sha256"]==t["sha"] and proof["candidate_sha256"]==REUSE_SHA and proof["candidate_drive_file_id"]==REUSE_DRIVE and proof["candidate_bound"] is True and sib["content_item_id"]==before["content_item_id"],"sibling_proof_changed")
                    payload,mime=drive.download_file(REUSE_DRIVE,timeout=90)
                    q.require(str(mime).startswith("video/") and 0<len(payload)<100*1024*1024 and q.sha(payload)==REUSE_SHA==q.sha(q.cdn(REUSE_URL)),"candidate_reuse_bytes_changed")
                    candidate.write_bytes(payload)
                else:
                    payload=q.cdn("https://media.chicagoshining.com/studio/previews/repairs/issue3096/11190-duration/8edcf0394c449b43ef7698b2679e71323c20fe9634aafd386a5764043222ea8e.mp4")
                    q.require(q.sha(payload)=="8edcf0394c449b43ef7698b2679e71323c20fe9634aafd386a5764043222ea8e","owner_accepted_hash_changed")
                    candidate.write_bytes(payload)
                h.check_media(candidate,900,1080,1920)
                h.run(["ffmpeg","-v","error","-xerror","-nostdin","-i",str(candidate),"-f","null","-"],120)
                corr=h.verify_audio_retention(source,candidate,30)
                mix2=audio.pcm(candidate);v2=audio.stem_evidence(mix2,voice)
                m2=audio.stem_evidence(audio.residual_after_voice(mix2,voice,v2),music)
                q.require(v2["proven"] and m2["proven"],"candidate_stems_unverified")
                payload=candidate.read_bytes();q.require(0<len(payload)<100*1024*1024,"candidate_size")
                healthy();q.require(preflight(t)==(before,parent,ap),"canonical_revision_changed")
                digest=q.sha(payload)
                if n==11194:
                    q.require(digest==REUSE_SHA,"reuse_digest_changed");url=REUSE_URL
                else:
                    key="studio/previews/repairs/issue3096/11190-duration/"+digest+".mp4"
                    url="https://media.chicagoshining.com/"+key
                    q.require(digest=="8edcf0394c449b43ef7698b2679e71323c20fe9634aafd386a5764043222ea8e","owner_accepted_hash_changed")
                q.require(q.sha(q.cdn(url))==digest,"candidate_readback_mismatch")
                if n==11194:
                    archive_id=REUSE_DRIVE
                else:
                    meta=drive.get_file(t["drive"],fields="id,parents,mimeType,trashed")
                    q.require(meta.get("id")==t["drive"] and not meta.get("trashed") and len(meta.get("parents",[]))==1,"original_folder_unverified")
                    folder=meta["parents"][0]
                    q.require(re.fullmatch(r"[A-Za-z0-9_-]+",folder) is not None,"archive_folder_invalid")
                    filename="issue3096-owner-approved-"+digest+".mp4"
                    found=drive.list_files(query="'"+folder+"' in parents and name = '"+filename+"' and trashed = false",page_size=2,fields="files(id,name,mimeType)")
                    q.require(len(found)<=1,"archive_identity_ambiguous")
                    q.require(preflight(t)==(before,parent,ap),"canonical_revision_changed")
                    if found:archive_id=found[0]["id"]
                    else:
                        archive_id=drive.generate_file_id()
                        print("ISSUE3096_TWO_REEL_ARCHIVE_RESERVED="+json.dumps(dict(output=n,file_id=archive_id,sha256=digest)),flush=True)
                        created=drive.upload_file(folder,filename,payload,"video/mp4",reserved_id=archive_id)
                        q.require(created.get("id")==archive_id,"archive_upload_unconfirmed")
                q.owner(drive,archive_id)
                saved,mime=drive.download_file(archive_id,timeout=90)
                q.require(q.sha(saved)==digest and str(mime).split(";")[0]=="video/mp4","archive_readback_changed")
                q.require(preflight(t)==(before,parent,ap),"canonical_revision_changed_after_stage")
                result.update(archive_drive_id=archive_id,archive_drive_url="https://drive.google.com/file/d/"+archive_id+"/view",verified_at=q.qualification_clock(),approval_comment="7432459593",review_provenance="owner_chat_acceptance_not_authenticated_factory_submission")
                result.update(verified=True,original_sha256=t["sha"],candidate_url=url,candidate_sha256=digest,candidate_seconds=30,candidate_frames=900,voice_seconds=seconds,original_audio_min_correlation=corr,voice_signal_proven=True,music_signal_proven=True,scene_order_preserved=True)
            except Exception as e:
                result["reason"]=str(e) if isinstance(e,(ValueError,RuntimeError,AssertionError)) and re.fullmatch("[a-z_]+",str(e)) else type(e).__name__
            results.append(result);print("ISSUE3096_TWO_REEL_ARCHIVE="+json.dumps(result,separators=(",",":")),flush=True)
    print("ISSUE3096_TWO_REEL_ARCHIVES="+json.dumps(dict(outcomes=results,canonical_writes=0,provider_writes=0,schedule_writes=0,candidates_bound=False),separators=(",",":")),flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--qualifier");p.add_argument("--duration");p.add_argument("--audio");a=p.parse_args()
    selftest()
    if not a.self_test:main(a)
