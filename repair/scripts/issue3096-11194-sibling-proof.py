"""Read-only verify #11194 can reuse the already accepted #11195 correction."""
import argparse,importlib.util,json,os,sys,tempfile
from pathlib import Path

TARGET="recgtoz6TcTHKgg00"
SIBLING="recVBua7DyEmUQs8X"
ORIGINAL="acd446ff705f8718cdbfd74f25039487bef0559285beb702263703f71ecf4cea"
CANDIDATE="4c875a368d7035e6c119bb12a3893f32571c4e58355a9fb8269b8f93013706f1"
ORIGINAL_DRIVE="1JBTPOn0IcMZI6ycUREjRN6DFZlTY2U-u"
CANDIDATE_DRIVE="1tH1KPPe9l7dhExVVG_EX6lAB2RZGADu9"
ORIGINAL_URL="https://media.chicagoshining.com/studio/previews/recVBua7DyEmUQs8X/jobs/job-20261125013809-3f816b06.mp4"
CANDIDATE_URL="https://media.chicagoshining.com/studio/previews/repairs/issue3096/11195/candidate-"+CANDIDATE+".mp4"
def load(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def identity(clips):
    return [(c.get("order"),c.get("url") or c.get("src"),c.get("googleDriveFileId") or c.get("google_drive_file_id"),c.get("mediaAssetRecordId") or c.get("media_asset_record_id")) for c in clips]
def main(args):
    q=load("qualifier",args.qualifier); h=load("duration",args.original)
    from dotenv import load_dotenv
    load_dotenv(q.BASE/".env",override=False);q.bootstrap_port();sys.path.insert(0,str(q.BASE))
    from integrations.google_drive import GoogleDriveClient
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    import requests
    q.require(os.environ["SUPABASE_URL"].rstrip("/")==q.PROJECT and enabled() and not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
    health=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    q.require(health.get("ok") is True and health.get("studio_write_source")==health.get("studio_runner_output_read_source")=="supabase","canonical_runner_unverified")
    def read():
        return tuple(q.one("platform_outputs",{"airtable_record_id":"eq."+rid}) for rid in (TARGET,SIBLING))
    with resource_slot("recovery_media_stage",key="issue3096-11194-sibling-proof",limit=1,wait_seconds=0),tempfile.TemporaryDirectory() as td:
        before=read();a,b=before; e=a["error_messages"]; f=b["error_messages"]
        p=f["Studio_3096_Pre_Repair_Archive_v1"];v=f["Studio_3096_Reviewed_Repair_Candidate_v1"]
        q.require(a["output_number"]==11194 and b["output_number"]==11195 and a["platform_output_type"]=="Facebook Reel" and b["platform_output_type"]=="Instagram Reel" and a["content_item_id"]==b["content_item_id"] and a["content_profile_id"]==b["content_profile_id"] and a["output_title"]==b["output_title"] and a["output_caption"]==b["output_caption"],"sibling_identity_changed")
        q.require(a["review_status"]=="Approved" and a["output_status"]=="Approved for Publishing" and a["render_status"]=="Rendered" and a["publish_retry_eligible"] is False and a["auto_publish_enabled"] is True and a["publish_hold_reason"]=="Music duration not verified; repair before rendering." and a["do_not_publish"] is False and not any(a.get(k) for k in ("published_at","platform_post_url","platform_publish_response","platform_publish_response_text","test_run_id","publish_asset_url")),"target_protection_changed")
        q.require(e["SM_Factory_Supabase_Approval_Receipt"]["request_id"]=="870162cd-7e8c-44b8-9fce-3aecbb1cfe52" and e["SM_Factory_Supabase_Approval_Receipt"]["actor_provenance"]=="authenticated_factory_submission" and e["SM_Factory_Supabase_Approval_Receipt"]["output_number"]==11194,"original_approval_changed")
        q.require(a["final_file_url"]==p["prior_final_file_url"]=="https://drive.google.com/file/d/"+ORIGINAL_DRIVE+"/view" and a["studio_preview_url"]==p["prior_preview_url"]==ORIGINAL_URL and a["render_total_frames"]==p["prior_render_total_frames"]==1164,"original_shared_revision_changed")
        q.require(b["final_file_url"]=="https://drive.google.com/file/d/"+CANDIDATE_DRIVE+"/view" and b["publish_asset_url"]==b["studio_preview_url"]==CANDIDATE_URL and b["render_total_frames"]==900 and v["candidate_bound"] is True and v["review_accepted_in_owner_chat"] is True and v["candidate_sha256"]==CANDIDATE and v["original_sha256"]==ORIGINAL and v["candidate_drive_file_id"]==CANDIDATE_DRIVE and v["issue_comment_id"]=="7261295345","corrected_sibling_changed")
        q.require(len(a["render_clip_list"])==8 and identity(a["render_clip_list"])==identity(p["prior_render_clip_list"])==identity(b["render_clip_list"]) and all(e.get(k)==f.get(k) for k in ("Selected_Music_Media_Asset_ID","Voiceover_URL","Studio_Effective_Music_Start_Seconds","Studio_Effective_Video_Duration_Seconds")) and float(e["Studio_Effective_Video_Duration_Seconds"])==30,"original_scene_or_audio_plan_changed")
        g=GoogleDriveClient()
        for fid in (ORIGINAL_DRIVE,CANDIDATE_DRIVE):q.owner(g,fid)
        original,mime=g.download_file(ORIGINAL_DRIVE,timeout=90);candidate,mime2=g.download_file(CANDIDATE_DRIVE,timeout=90)
        q.require(str(mime).startswith("video/") and str(mime2).startswith("video/") and q.sha(original)==q.sha(q.cdn(ORIGINAL_URL))==ORIGINAL and q.sha(candidate)==q.sha(q.cdn(CANDIDATE_URL))==CANDIDATE,"archive_bytes_changed")
        src=Path(td)/"source.mp4";dst=Path(td)/"candidate.mp4";src.write_bytes(original);dst.write_bytes(candidate)
        h.check_media(src,1164,1080,1920);h.check_media(dst,900,1080,1920)
        h.run(["ffmpeg","-nostdin","-v","error","-xerror","-i",str(dst),"-f","null","-"],120)
        corr=h.verify_audio_retention(src,dst,30)
        q.require(read()==before and not recovery_read_only_active() and not circuit_open(),"canonical_revision_changed")
        print("ISSUE3096_11194_SIBLING_PROOF="+json.dumps({"output":11194,"sibling":11195,"verified":True,"original_sha256":ORIGINAL,"candidate_sha256":CANDIDATE,"candidate_url":CANDIDATE_URL,"archive_drive_id":CANDIDATE_DRIVE,"original_updated_at":a["updated_at"],"same_content_caption_and_scene_order":True,"same_audio_sources":True,"frames":900,"audio_min_correlation":corr,"owner_approval_scope":"11195_only","fresh_target_authorization_required":True,"verified_at":q.qualification_clock(),"canonical_writes":0,"provider_writes":0,"schedule_writes":0},separators=(",",":")),flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--qualifier");p.add_argument("--original");a=p.parse_args()
    if a.self_test:
        assert len(ORIGINAL)==len(CANDIDATE)==64 and ORIGINAL!=CANDIDATE
        assert identity([{"order":1,"src":"a","google_drive_file_id":"b","media_asset_record_id":"c"}])==[(1,"a","b","c")]
        print("ISSUE3096_11194_SELFTEST=PASS")
    else:main(a)
