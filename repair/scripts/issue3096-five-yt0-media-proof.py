"""#3096 bounded technical qualification. Writes evidence only, never schedules or posts."""
import argparse,hashlib,json,math,os,re,subprocess,sys,tempfile,time
from datetime import datetime,timezone
from pathlib import Path
from urllib.parse import urlparse,parse_qs
KEY="Studio_3096_Historical_Qualification"
CAS=["id","airtable_record_id","content_profile_id","content_item_id","platform","platform_output_type","updated_at","output_status","review_status","publish_status","publish_method","do_not_publish","auto_publish_enabled","test_run_id","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url","platform_publish_response","publish_next_retry_at","asset_set_revision","error_messages","render_status","final_file_url","publish_asset_url","publish_hold_reason","publish_hold_released_at","publish_hold_set_at","output_number","content_item_airtable_id","studio_output_type","aspect_ratio","output_title","output_caption","studio_preview_url","selected_assets","render_clip_list","selected_clip_count","image_count","image_output_selected","studio_effective_voiceover_mode","studio_effective_background_music_mode","platform_publish_response_text","publish_retry_eligible","ig_carousel_status","fb_publish_status","tiktok_draft_status","youtube_stage","assets_ready_count"]
MEDIA=["id","airtable_record_id","output_number","content_profile_id","content_item_id","content_item_airtable_id","platform","platform_output_type","studio_output_type","aspect_ratio","output_title","output_caption","render_status","final_file_url","publish_asset_url","studio_preview_url","selected_assets","render_clip_list","asset_set_revision","selected_clip_count","image_count","image_output_selected","studio_effective_voiceover_mode","studio_effective_background_music_mode"]
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
BASE=Path.cwd()/"Services"/"pipeline-runner"/"service"
def require(ok,reason):
    if not ok: raise ValueError(reason)
def stamp(v):
    return datetime.fromisoformat(str(v).replace("Z","+00:00")).timestamp()
def iso(): return datetime.now(timezone.utc).isoformat().replace("+00:00","Z")
def sha(b): return hashlib.sha256(b).hexdigest()
def drive_id(url):
    u=urlparse(str(url));require(u.scheme=="https" and u.hostname in {"drive.google.com","www.googleapis.com"},"original_drive_authority_required")
    m=re.search(r"/(?:d|files)/([A-Za-z0-9_-]+)",u.path)
    fid=m.group(1) if m else (parse_qs(u.query).get("id") or [""])[0]
    require(bool(re.fullmatch(r"[A-Za-z0-9_-]{15,}",fid)),"drive_identity_invalid");return fid
def cdn(url):
    import requests
    u=urlparse(str(url));require(u.scheme=="https" and u.hostname=="media.chicagoshining.com" and not u.username and not u.password and not u.port,"exact_public_media_required")
    with requests.get(url,stream=True,allow_redirects=False,timeout=(15,30)) as res:
        require(res.status_code==200,"public_media_unavailable");data=bytearray()
        for block in res.iter_content(262144):
            data.extend(block);require(len(data)<=128*1024*1024,"media_size_budget")
    require(len(data)>128,"media_empty");return bytes(data)
def request(path):
    import requests
    k=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    res=requests.get(PROJECT+"/rest/v1/"+path,headers={"apikey":k,"Authorization":"Bearer "+k},timeout=35)
    require(res.ok,"canonical_read_failed")
    return res.json()
def one(table,filters,select="*"):
    from urllib.parse import urlencode
    rows=request(table+"?"+urlencode({**filters,"select":select,"limit":"2"}))
    require(isinstance(rows,list) and len(rows)==1,"canonical_identity_not_unique");return rows[0]
def owner(g,fid,approval=None):
    import requests
    meta=requests.get("https://www.googleapis.com/drive/v3/files/"+fid,params={"fields":"id,ownedByMe,trashed,modifiedTime,size","supportsAllDrives":"true"},
      headers={"Authorization":"Bearer "+g.access_token()},timeout=30)
    require(meta.ok,"drive_owner_unverified");v=meta.json()
    require(v.get("id")==fid and v.get("ownedByMe") is True and v.get("trashed") is False,"original_media_not_owned")
    if approval is not None:require(stamp(v["modifiedTime"])<=stamp(approval)+300,"media_modified_after_approval")
    require(0<int(v.get("size",0))<=128*1024*1024,"original_media_size_budget")
def qualification_clock():
    observed=request("rpc/studio_3096_historical_observation_time")
    require(isinstance(observed,str) and bool(re.search(r"(Z|[+]00:00)$",observed)) and stamp(observed)>0,
      "canonical_observation_time_unverified")
    return observed


def reviewed_media(r): return None

def planned_seconds(r,parent,fps):
    review=reviewed_media(r)
    if review and REVIEW_SCOPE["targets"][r["airtable_record_id"]]["seconds"] is not None:return REVIEW_SCOPE["targets"][r["airtable_record_id"]]["seconds"]
    frames=r.get("render_total_frames") or (r.get("selected_assets") or {}).get("target_total_frames")
    if frames:
        require(fps>0 and math.isfinite(float(frames)) and float(frames)>0,"approved_target_duration_invalid")
        return float(frames)/fps
    # Legacy companion Stories have their own explicit plan; the parent's
    # narration length belongs to the main video. Do not infer intent from
    # measured bytes or a generic renderer handoff note mentioning Stories.
    notes=(r.get("error_messages") or {}).get("Output_Notes","")
    if r.get("platform_output_type") in {"Instagram Story","Facebook Story"} and "Companion 10-second Story teaser from the first photo" in notes:
        return 10.0
    return (parent.get("extras") or {}).get("Content_Duration")

def owned_asset(a,profile):
    return a.get("active") is True and a.get("do_not_use") is False and (a.get("metadata") or {}).get("rights_status")=="Owned" and (a.get("metadata") or {}).get("content_profile_airtable_id")==profile

def original_variant(c,a,profile):
    source=c.get("source_asset_id")
    transfer=(a.get("metadata") or {}).get("studio_transfer_id","")
    return bool(owned_asset(a,profile) and c.get("source")=="studio_platform_variant" and c.get("aspect_ratio")=="4:5" and
      isinstance(source,str) and re.fullmatch(r"[a-f0-9]{18}",source) and transfer.startswith("ITEM4-VARIANT-") and transfer.endswith("-"+source+"-4x5"))

def video(r,parent,g,approved):
    review=reviewed_media(r)
    fid=drive_id(r["final_file_url"]);owner(g,fid,review["source_verified_at"] if review else approved)
    public=r.get("publish_asset_url") or r.get("studio_preview_url");data=cdn(public)
    raw,mime=g.download_file(fid,timeout=90)
    require(str(mime).startswith("video/") and sha(raw)==sha(data),"original_drive_public_bytes_differ")
    with tempfile.TemporaryDirectory() as td:
        path=Path(td)/"approved.mp4";path.write_bytes(data)
        p=json.loads(subprocess.run(["ffprobe","-v","error","-show_streams","-show_format","-of","json",str(path)],
             capture_output=True,check=True,timeout=30).stdout)
        vs=[s for s in p["streams"] if s["codec_type"]=="video"];au=[s for s in p["streams"] if s["codec_type"]=="audio"]
        ratio={"9:16":(9,16),"4:5":(4,5),"1:1":(1,1),"16:9":(16,9)}.get(r.get("aspect_ratio"))
        require(len(vs)==1 and ratio is not None and vs[0]["width"]*ratio[1]==vs[0]["height"]*ratio[0],"approved_geometry_invalid")
        duration=float(p["format"]["duration"]);require(3<=duration<=180,"approved_duration_invalid")
        if "Story" in r["platform_output_type"]:require(duration<=60.5,"story_duration_invalid")
        ex=parent.get("extras") or {}
        required=any(str(v).strip().lower() in {"yes","true","1","on","include","required"} for v in
          [r.get("studio_effective_voiceover_mode"),r.get("studio_effective_background_music_mode"),ex.get("Include_Voiceover"),ex.get("Include_Background_Music")])
        require(not required or len(au)==1,"required_audio_missing")
        rate=vs[0].get("avg_frame_rate","0/1").split("/");fps=float(rate[0])/float(rate[1])
        target=planned_seconds(r,parent,fps)
        if target is not None:
            require(math.isfinite(float(target)) and float(target)>0 and abs(float(target)-duration)<=.5,"approved_target_duration_mismatch")
        cmd=["ffmpeg","-v","info","-xerror","-nostdin","-i",str(path),"-map","0:v:0","-map","0:a?"]
        if au:cmd+=["-af","volumedetect"]
        decoded=subprocess.run(cmd+["-f","null","-"],capture_output=True,check=True,timeout=120)
        if required:
            v=re.search(rb"mean_volume:\s*(-?[0-9.]+) dB",decoded.stderr)
            require(v and float(v.group(1))>-60,"required_audio_silent_or_unverified")
    return {"sha256":sha(data),"seconds":duration,"width":vs[0]["width"],"height":vs[0]["height"],"audio_streams":len(au),"target":target,"bytes":len(data)}

EXACT={10569:("recHN7ouEz8n2OTGJ","832c334475dd65110656905235731942","recgtK8Z7eNADNtVy"),
10570:("recJrdtjZNWnvj0Em","0c45982764ccf223d5104fafe5bf07aa","recgtK8Z7eNADNtVy"),
10596:("recnk75ykuTlc1SmO","023fda4875df22f402167e524ac3d35c","recgtK8Z7eNADNtVy"),
10697:("recOGaGRhBKZ9cclA","806a96fec97931fd2afa34da85e5a13e","recpNlNn6U6eq0M9r"),
10737:("recGTC0HAh430jyob","b7894ed788d8b1b9fd84068683c12453","recF7UAn0LkMZZrWZ")}
def main():
    from dotenv import load_dotenv
    load_dotenv(BASE/".env",override=False)
    if not os.getenv("PORT","").strip(): os.environ["PORT"]="3350"
    sys.path.insert(0,str(BASE))
    require(os.environ["SUPABASE_URL"].rstrip("/")==PROJECT,"wrong_project")
    from integrations.google_drive import GoogleDriveClient
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    require(enabled() and not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
    import requests
    h=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    require(h.get("ok") is True and h.get("studio_write_source")=="supabase" and h.get("studio_runner_output_read_source")=="supabase","canonical_runner_unavailable")
    g=GoogleDriveClient();outcomes=[]
    with resource_slot("recovery_media_stage",key="issue3096-five-yt0-media-proof",limit=1,wait_seconds=0):
        for n,(rid,expected,profile) in EXACT.items():
            out={"output":n,"verified":False}
            try:
                require(not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
                r=one("platform_outputs",{"airtable_record_id":"eq."+rid})
                b=r["error_messages"];a=b["SM_Factory_Supabase_Approval_Receipt"]
                require(r["output_number"]==n and r["platform"]=="YouTube" and r["platform_output_type"]=="YouTube Short" and r["youtube_stage"]=="Terminal Error" and r["render_status"]=="Rendered" and r["review_status"]=="Approved" and r["output_status"]=="Approved for Publishing" and r["publish_status"]=="Ready to Schedule" and r["publish_method"]=="Automated" and r["auto_publish_enabled"] is False and r["publish_retry_eligible"] is False and r["do_not_publish"] is False and not any(r.get(k) for k in ("test_run_id","published_at","platform_post_url","platform_publish_response","platform_publish_response_text","publish_hold_reason")),"terminal_revision_changed")
                require(b.get("Publish_Error_Stage")=="YT0" and b.get("YouTube_Error_Message")=="YT0 requires Output_Title and a completed Final_File_URL or Public_Publish_Asset_URL." and b.get("YouTube_Package_Status")==b.get("YouTube_Upload_Status")=="Failed" and not any(b.get(k) for k in ("YouTube_Video_ID","YouTube_Upload_Job_ID","YouTube_Idempotency_Key","Platform_Post_ID","Publish_Locked_By")),"terminal_error_changed")
                require(a.get("output_record_id")==rid and a.get("profile_record_id")==profile and a.get("authority")=="supabase" and a.get("scheduled") is False and a.get("published") is False,"approval_lineage_changed")
                m=re.search(r"Studio Pipeline approved for publishing at ([0-9TZ:.+-]+Z)\.",b.get("Review_Notes",""))
                require(m is not None and stamp(m.group(1))<=stamp(a["approved_at"]),"original_approval_unverified")
                cp=one("content_profiles",{"id":"eq."+r["content_profile_id"]},"id,airtable_record_id")
                parent=one("content_items",{"id":"eq."+r["content_item_id"]},"id,airtable_record_id,extras")
                require(cp["airtable_record_id"]==profile and parent["airtable_record_id"]==r["content_item_airtable_id"],"owner_changed")
                pro=one("production_request_outputs",{"platform_output_id":"eq."+r["id"]})
                pr=one("production_requests",{"id":"eq."+pro["production_request_id"]})
                require(pro["content_item_id"]==r["content_item_id"] and pro["platform"]=="YouTube" and pro["aspect_ratio"]=="9:16" and pro["enabled"] is True and stamp(pr["created_at"])<stamp(m.group(1)) and any(i.get("platform")=="YouTube" and i.get("mapping_type")=="YouTube Short" and i.get("aspect_ratio")=="9:16" for i in pr["output_plan"]["items"]),"original_request_changed")
                # Legacy projection lacks aspect_ratio. Use two independent
                # original planning sources, never derive intent from decoded bytes.
                require(r.get("aspect_ratio") is None and (r.get("selected_assets") or {}).get("aspect_ratio")=="9:16" and pro["aspect_ratio"]=="9:16","original_ratio_lineage_changed")
                media=video({**r,"aspect_ratio":"9:16"},parent,g,m.group(1))
                media["ratio_provenance"]="original_selection_and_request_output_and_plan"
                media["canonical_ratio_missing"]=True
                require(r["publish_asset_url"]==r["studio_preview_url"] and r["output_title"] and r["output_caption"],"original_package_incomplete")
                require(one("platform_outputs",{"airtable_record_id":"eq."+rid})==r and one("production_request_outputs",{"platform_output_id":"eq."+r["id"]})==pro,"canonical_revision_changed")
                out.update(verified=True,media=media,record_id=rid,original_approval_at=m.group(1),later_approval_at=a["approved_at"],row_updated_at=r["updated_at"],expected_prior_row_hash=expected,source_request=pr["production_request_id"])
            except Exception as e:
                out["reason"]=str(e) if isinstance(e,ValueError) and re.fullmatch(r"[a-z0-9_]+",str(e)) else "bounded_media_probe_failed_"+type(e).__name__
            outcomes.append(out)
    print("ISSUE3096_FIVE_YT0_MEDIA="+json.dumps({"outcomes":outcomes,"production_writes":0,"provider_writes":0,"release_authorized":False},separators=(",",":")),flush=True)
if __name__=="__main__": main()
