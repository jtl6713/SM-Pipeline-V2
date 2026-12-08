"""Read-only independent media and exact saved-provider-session evidence."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
from urllib.parse import urlparse

import requests
from dotenv import load_dotenv

PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
STORIES = {11450:"rectBRLlkmxDkFj3c",11451:"recqhGzajTJynqu1p"}
CHICAGO = {11510:"recdUCDGkHQiMey8l",11513:"recvUC1XSLaINo2fI"}
LA = "aa4b857d-e588-46aa-97ba-77cdd3c25dff"
CHI = "3d0d5221-9e53-4513-972c-67b70963a97d"
LOCATION = "Griffith Observatory, Griffith Park, Los Angeles, California, USA"
TEXT = "Visit Griffith Observatory in Griffith Park, Los Angeles."
ASSET = "rec0ZRyROW5ooKmfg"
PARENT = "15cf463e-8958-4bbe-9be6-51a1bef5a80e"

def obj(value):
    return json.loads(value) if isinstance(value,str) else value or {}

def check(ok,reason):
    if not ok:
        raise ValueError(reason)

def run():
    base=Path.cwd()/"Services"/"pipeline-runner"/"service"
    load_dotenv(base/".env",override=False)
    check(os.environ.get("SUPABASE_URL","").rstrip("/")==PROJECT,"project_unverified")
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    headers={"apikey":key,"Authorization":"Bearer "+key}
    def get(url,**kw):
        r=requests.get(url,timeout=30,allow_redirects=False,**kw)
        r.raise_for_status()
        return r.json()
    def rows(table,**query):
        r=get(PROJECT+"/rest/v1/"+table,headers=headers,params={"select":"*",**query})
        check(isinstance(r,list),"canonical_read_unverified")
        return r
    def one(table,**query):
        r=rows(table,limit=2,**query)
        check(len(r)==1,"canonical_identity_unverified")
        return r[0]
    def output(n,rid,profile):
        row=one("platform_outputs",output_number="eq."+str(n))
        check(row["airtable_record_id"]==rid and row["content_profile_id"]==profile
              and not row.get("test_run_id"),"output_identity_changed")
        return row
    def download(url,path,max_bytes):
        u=urlparse(url)
        check(u.scheme=="https" and u.netloc=="media.chicagoshining.com"
              and not u.query and not u.fragment,"cdn_identity_invalid")
        h=hashlib.sha256(); size=0
        with requests.get(url,headers={"User-Agent":"chicagoshining-studio-api/publish-dispatch"},
                          stream=True,timeout=(10,45),allow_redirects=False) as response:
            check(response.status_code==200,"cdn_download_unavailable")
            with open(path,"wb") as f:
                for chunk in response.iter_content(128*1024):
                    size+=len(chunk)
                    check(size<=max_bytes,"cdn_byte_budget_exceeded")
                    h.update(chunk);f.write(chunk)
        return size,h.hexdigest()
    def process(args):
        r=subprocess.run(args,capture_output=True,text=True,timeout=90,check=False)
        check(r.returncode==0,"decoder_failed")
        return r.stdout,r.stderr
    parent=one("content_items",id="eq."+PARENT)
    profile=one("content_profiles",id="eq."+LA)
    asset=one("media_assets",airtable_record_id="eq."+ASSET)
    m=asset.get("metadata") or {}
    check(parent["content_profile_id"]==LA and parent["content_number"]==2355,"parent_changed")
    check(asset["active"] is True and asset["do_not_use"] is False and
          m.get("rights_status")=="Owned" and m.get("location")==LOCATION and
          m.get("content_profile_airtable_id")=="recF7UAn0LkMZZrWZ","source_rights_or_location_unverified")
    voice=(profile.get("platform_setup") or {}).get("Default_Narration_Voice_ID")
    check(bool(voice),"profile_voice_missing")
    for n,rid in STORIES.items():
        report={"output":n,"technical":"unverified","creative":"verification_required",
                "publish_authorized":False,"human_approval":False}
        try:
            row=output(n,rid,LA)
            b=obj(row.get("error_messages"))
            p=obj(b.get("Studio_Media_Contract_Receipt_JSON"))
            v=obj(b.get("Studio_Story_Voiceover_Receipt_JSON"))
            claim=one("studio_story_narration_claims",claim_token="eq."+v["claim_token"])
            clip=row["render_clip_list"]
            check(row["content_item_id"]==PARENT and row["output_status"]=="Ready for Review"
                  and row["render_status"]=="Rendered" and row.get("review_status") not in ("Approved",)
                  and not row.get("published_at") and not row.get("auto_publish_enabled")
                  and row["remotion_job_id"]==p["job_id"] and row["studio_preview_url"]==p["preview_url"]
                  and p["r2_preview_proof"]["sha256"]==p["sha256"]
                  and p["r2_preview_proof"]["size_bytes"]==p["size_bytes"],"render_identity_changed")
            check(len(clip)==1 and clip[0]["mediaAssetRecordId"]==ASSET and
                  clip[0]["durationFrames"]==300 and clip[0]["caption"]==LOCATION,
                  "render_source_unverified")
            check(v["state"]=="verified" and v["text"]==TEXT and v["profile_id"]==LA and
                  v["voice_id"]==voice and v["provider_receipt"]["requested_voice_id"]==voice
                  and v["url"]==b["Voiceover_URL"] and claim["state"]=="verified"
                  and claim["profile_id"]==LA and claim["voice_id"]==voice
                  and claim["fingerprint"]==v["fingerprint"] and
                  claim["normalized_sha256"]==v["sha256"] and claim["timeline_frames"]==300
                  and claim["script_sha256"]==v["script_sha256"],"voice_claim_unverified")
            private_source="http://127.0.0.1:3350/internal/story-audio/"+parent["airtable_record_id"]+"/"+v["fingerprint"]+"/"+v["sha256"]+".mp3"
            check(hashlib.sha256(private_source.encode()).hexdigest()==p["contract"]["input_source_hashes"]["voiceover"],
                  "encoded_voice_source_unverified")
            with tempfile.TemporaryDirectory(prefix="studio-independent-qa-") as folder:
                video=str(Path(folder)/"story.mp4"); audio=str(Path(folder)/"voice.mp3")
                size,digest=download(row["studio_preview_url"],video,32*1024*1024)
                check(size==p["size_bytes"] and digest==p["sha256"],"video_checksum_mismatch")
                _,voice_digest=download(v["url"],audio,4*1024*1024)
                check(voice_digest==v["sha256"],"narration_checksum_mismatch")
                probe=json.loads(process(["ffprobe","-v","error","-count_frames","-show_streams","-show_format","-of","json",video])[0])
                streams=probe["streams"]; vs=[s for s in streams if s["codec_type"]=="video"]; aus=[s for s in streams if s["codec_type"]=="audio"]
                check(len(vs)==1 and len(aus)==1 and vs[0]["width"]==1080 and vs[0]["height"]==1920
                      and int(vs[0]["nb_read_frames"])==300 and abs(float(probe["format"]["duration"])-10)<.1,
                      "story_timeline_geometry_mismatch")
                process(["ffmpeg","-v","error","-xerror","-i",video,"-map","0:v:0","-map","0:a:0","-f","null","-"])
                process(["ffmpeg","-v","error","-xerror","-i",audio,"-f","null","-"])
                seconds=float(json.loads(process(["ffprobe","-v","error","-show_format","-of","json",audio])[0])["format"]["duration"])
                check(2<=seconds<9.9 and abs(seconds-float(v["seconds"]))<.25,"voice_duration_unverified")
                peak=process(["ffmpeg","-hide_banner","-i",audio,"-af","volumedetect","-f","null","-"])[1]
                match=re.search(r"max_volume:\s*(-?\d+(?:\.\d+)?) dB",peak)
                check(match and float(match.group(1))>=-18,"voice_not_audible")
                mix=process(["ffmpeg","-hide_banner","-i",video,"-vn","-af","volumedetect","-f","null","-"])[1]
                match=re.search(r"max_volume:\s*(-?\d+(?:\.\d+)?) dB",mix)
                check(match and float(match.group(1))>-35,"encoded_mix_silent")
            check(output(n,rid,LA)==row,"revision_changed_during_observation")
            tags=(row.get("output_hashtags") or "")+" "+(row.get("output_caption") or "")
            report.update(technical="verified",bytes=size,sha256=digest,voice_seconds=round(seconds,3),
                source_location="verified",source_image_rights="owned",
                job_id=row["remotion_job_id"],frames=300,aspect="9:16",
                creative="fail" if re.search(r"(?i)(?<!\w)#Chicago\b",tags) else "verification_required",
                creative_reason="foreign_city_hashtag" if re.search(r"(?i)(?<!\w)#Chicago\b",tags) else "visual_branding_and_stems_not_independently_observed",
                individual_stems_verified=False,branding_verified=False)
        except Exception as e:
            report["reason"]=str(e) if isinstance(e,ValueError) and re.fullmatch(r"[a-z_]+",str(e)) else type(e).__name__
        print("GRIFFITH_DEEP_QA="+json.dumps(report),flush=True)
    tt=output(11510,CHICAGO[11510],CHI)
    tb=obj(tt.get("error_messages"))
    print("STREETERVILLE_TIKTOK="+json.dumps({"output":11510,"publish_status":tt["publish_status"],
        "draft_status":tt.get("tiktok_draft_status"),"has_inbox_id":bool(tb.get("TikTok_Draft_Publish_ID")),
        "published":bool(tt.get("published_at")),"new_send":False}),flush=True)
    fb=output(11513,CHICAGO[11513],CHI)
    fb_bag=obj(fb.get("error_messages")); mid=str(fb_bag.get("Platform_Media_ID") or "")
    result={"output":11513,"verdict":"unknown","provider_writes":0}
    try:
        check(re.fullmatch(r"\d{6,30}",mid) is not None,"saved_media_id_unavailable")
        # Exact Chicago provider credentials only, no other profile fallback.
        settings={}
        for n in ("FACEBOOK_PAGE_ID","FACEBOOK_PAGE_ACCESS_TOKEN","FACEBOOK_GRAPH_API_VERSION"):
            rs=rows("engagement_settings",**{"payload->>Setting_Name":"eq."+n,"payload->>source":"eq.pipeline"},limit=5)
            active=[x["payload"] for x in rs if str(x["payload"].get("Active")).lower()=="true"]
            check(len(active)==1,"provider_config_unverified")
            settings[n]=str(active[0]["Setting_Value"])
        page=settings["FACEBOOK_PAGE_ID"]; token=settings["FACEBOOK_PAGE_ACCESS_TOKEN"]; version=settings["FACEBOOK_GRAPH_API_VERSION"]
        check(re.fullmatch(r"\d{6,30}",page) and re.fullmatch(r"v\d{1,2}\.\d",version),"provider_config_invalid")
        gh={"Authorization":"Bearer "+token,"Accept":"application/json"}
        graph="https://graph.facebook.com/"+version
        check(str(get(graph+"/me",headers=gh,params={"fields":"id"}).get("id"))==page,"provider_owner_unverified")
        cursor=None; seen=set(); hits=[]; exhausted=False
        for _ in range(4):
            params={"fields":"post_id,media_id,status,url,creation_time","limit":100}
            if cursor: params["after"]=cursor
            data=get(graph+"/"+page+"/stories",headers=gh,params=params)
            check(isinstance(data.get("data"),list),"provider_history_invalid")
            hits.extend(x for x in data["data"] if str(x.get("media_id"))==mid)
            paging=data.get("paging") or {}
            if not paging.get("next"): exhausted=True;break
            cursor=(paging.get("cursors") or {}).get("after")
            check(cursor and cursor not in seen and len(cursor)<=1000,"provider_cursor_invalid")
            seen.add(cursor)
        check(output(11513,CHICAGO[11513],CHI)==fb,"provider_revision_changed")
        if exhausted and len(hits)==1 and str(hits[0].get("status")).upper() in ("PUBLISHED","ARCHIVED") and re.fullmatch(r"\d{6,30}",str(hits[0].get("post_id") or "")):
            result.update(verdict="verified_published",exact_media_id=mid,post_id=str(hits[0]["post_id"]),remote_status=hits[0]["status"])
        else:
            result.update(reason="no_unique_published_match_not_proof_of_absence",complete=exhausted,matches=len(hits))
        try:
            remote=get(graph+"/"+mid,headers=gh,params={"fields":"id,status"})
            if str(remote.get("id"))==mid and isinstance(remote.get("status"),dict):
                status=remote["status"]
                result["video_status"]={k:status.get(k) for k in ("video_status","uploading_phase","processing_phase","publishing_phase") if k in status}
        except Exception:
            result["video_status"]="unavailable"
    except Exception as e:
        result["reason"]=str(e) if isinstance(e,ValueError) and re.fullmatch(r"[a-z_]+",str(e)) else type(e).__name__
    print("STREETERVILLE_FB="+json.dumps(result),flush=True)

if __name__=="__main__":
    run()
