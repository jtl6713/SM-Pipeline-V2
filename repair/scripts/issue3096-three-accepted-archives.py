"""Archive exact owner-accepted #3973 media. No output binding or scheduling writes."""
import argparse, importlib.util, io, json, os, re, sys, tempfile
from pathlib import Path

TARGETS=[
 dict(output=10666,rid="recEKHTkZGNeZcPQl",parent="recKaL0AZjd9ykK1r",profile="recpNlNn6U6eq0M9r",platform="Instagram",kind="Instagram Story",approval="2026-11-17T18:43:34.011Z"),
 dict(output=10893,rid="recHe3uCIGGgfmXPm",parent="rectp0jb1zdYGoKgw",profile="recgtK8Z7eNADNtVy",platform="Instagram",kind="Instagram Carousel",approval="2026-11-21T16:00:27.501Z"),
 dict(output=10894,rid="rechJwIvt5D2tTySi",parent="rectp0jb1zdYGoKgw",profile="recgtK8Z7eNADNtVy",platform="Facebook",kind="Facebook Photo Set",approval="2026-11-21T16:00:26.968Z"),
]
ARCH=[
 ("recfyKYhT12AfSfAh","1HUurPJr5e0dlVXuC1JbKJQpj_EaWfxau","Sunrise"),
 ("recVPS1Uypd2WnDXM","1ke27WHUFnDpi46Py38ZV69O-tMZjPApB","Afternoon"),
 ("rec3agIcXtgIJXf0k","15g5VHKNKFWtolM7amld7OCojsGhY68Py","Afternoon"),
 ("rec9aStOfmFh2rlbY","1TrNLb35oE9YRtt-GjHSB2U44tYzoqkDr","Night"),
]
STORY=("recUPYDsmj2I1KTLo","11SNlcx6EgZCtdeXR68Q6zdOXMVZMBR0G","Morning")
MUSIC="16tmvjlenqczNiHZQidOi4yspLwZeXVLw"
MUSIC_SHA="9a75c528f5a2184fdfe03242ba39adbdec0d749556ed9a964382c9f1e33ae614"
TITLE="Washington Square Arch: Dawn to Dusk"
CAPTION="From sunrise light to the glow after dark, Washington Square Arch gives Greenwich Village a different mood throughout the day. Which view is your favorite? Save this for your next NYC walk."
TAGS="#NYC #WashingtonSquarePark #GreenwichVillage #NewYorkCity #NYCPhotography"
def load(name,path):
    spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def require(ok,reason):
    if not ok:raise ValueError(reason)
def selftest():
    assert {t["output"] for t in TARGETS}=={10666,10893,10894}
    assert len({t["rid"] for t in TARGETS})==3 and len({x[1] for x in ARCH})==4
    assert "Chicago" not in CAPTION+TAGS and "then-and-now" not in CAPTION
    print("ISSUE3096_THREE_CREATIVE_SCOPE=PASS")
def main(a):
    from dotenv import load_dotenv
    from PIL import Image,ImageDraw,ImageFont,ImageOps
    base=Path.cwd()/"Services"/"pipeline-runner"/"service"
    load_dotenv(base/".env",override=False)
    if not os.getenv("PORT","").strip():os.environ["PORT"]="3350"
    sys.path.insert(0,str(base))
    q=load("qualifier",a.qualifier);h=load("duration",a.duration);audio=load("audio",a.audio)
    from integrations.google_drive import GoogleDriveClient
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    import requests
    def healthy():
        require(os.environ["SUPABASE_URL"].rstrip("/")==q.PROJECT and enabled() and not recovery_read_only_active() and not circuit_open(),"governor_or_project_unavailable")
    healthy()
    state=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    require(state.get("ok") is True and state.get("studio_write_source")==state.get("studio_runner_output_read_source")=="supabase","canonical_runner_unverified")
    g=GoogleDriveClient()
    def preflight(t):
        r=q.one("platform_outputs",{"airtable_record_id":"eq."+t["rid"]})
        p=q.one("content_profiles",{"id":"eq."+r["content_profile_id"]},"id,airtable_record_id")
        b=r["error_messages"]
        require(r["output_number"]==t["output"] and r["content_item_airtable_id"]==t["parent"] and r["platform_output_type"]==t["kind"] and r["platform"]==t["platform"] and p["airtable_record_id"]==t["profile"],"target_identity_changed")
        require(b["Review_Decision_At"]==t["approval"] and r["review_status"]=="Approved" and r["output_status"]=="Approved for Publishing" and r["publish_status"]=="Ready to Schedule" and r["do_not_publish"] is False and r["auto_publish_enabled"] is True and not any(r.get(k) for k in ("test_run_id","published_at","platform_post_url","publish_hold_reason","platform_publish_response","platform_publish_response_text")),"target_approval_or_protection_changed")
        require(q.stamp(r["scheduled_post_date"])<q.stamp(q.qualification_clock()) and not any(b.get(k) for k in (q.KEY,"Studio_3096_Historical_MAE_Receipt","SM_3159_Outage_MAE_Receipt","Platform_Post_ID","Platform_Media_ID","IG_Story_Container_ID","IG_Carousel_Parent_Container_ID","FB_Post_ID","Publish_Locked_By","Publish_Locked_At","Studio_Render_Review_Hold_Active")),"provider_or_schedule_state_changed")
        if t["output"]==10666:
            require(r["render_total_frames"]==1452 and r["aspect_ratio"] is None and r["selected_assets"]["target_total_frames"]==300 and r["render_clip_list"][0]["googleDriveFileId"]=="1pyALKlYw786UiZwYDls-rfIgHjgwAj9U" and "Companion 10-second Story teaser" in b["Output_Notes"],"story_original_plan_changed")
        else:
            require(r["render_status"]=="Native Photo Route" and r["aspect_ratio"]=="4:5" and r["selected_assets"] is None and len(r["render_clip_list"])==4 and "Chicago landmark" in r["output_caption"],"gallery_original_defect_changed")
        return r
    def image_source(spec,profile,location):
        rid,fid,period=spec
        v=q.one("media_assets",{"airtable_record_id":"eq."+rid})
        meta=v.get("metadata") or {}
        require(q.owned_asset(v,profile) and v["asset_status"]=="Available" and v["google_drive_file_id"]==fid and meta.get("time_of_day")==period and location in meta.get("location",""),"owned_source_identity_changed")
        q.owner(g,fid)
        raw,mime=g.download_file(fid,timeout=90)
        require(str(mime).startswith("image/") and 128<len(raw)<=128*1024*1024,"owned_image_bytes_unverified")
        with Image.open(io.BytesIO(raw)) as image:
            im=ImageOps.exif_transpose(image).convert("RGB");im.load()
        return im,dict(asset_record_id=rid,drive_file_id=fid,source_sha256=q.sha(raw),period=period)
    hashes=["9bf7aa9e0ebaa9cb36fc581f8bb43b4b28070e429e8893524d3947aea8f5d85c","8f5475274826e68b047d6d0c088148f1a13349bf982ebd2afbf136f4e926f944","a833d2b0f01ae3b1685c72e05c7218cf501abc77bc3c95c182980dc3a2ceeb0d","561a7eda0baab06c316b596ccba974f704fd2f41ce9edbbcd5c9041909d8c009"]
    story_sha="02e7f5908154390ec15627ea679056120ff2f6bccb1bbeba961ef363132915ba"
    prefix="https://media.chicagoshining.com/studio/previews/repairs/issue3096/"
    def archive(t,before,fid,digest,url,ext,mime):
        healthy();require(preflight(t)==before,"canonical_revision_changed")
        payload=q.cdn(url);require(q.sha(payload)==digest,"candidate_hash_changed")
        if ext=="jpg":
            with Image.open(io.BytesIO(payload)) as im:
                require(im.size==(1080,1350) and im.format=="JPEG","candidate_geometry_invalid");im.load()
        else:
            path=work/"accepted.mp4";path.write_bytes(payload)
            h.check_media(path,300,1080,1920)
            h.run(["ffmpeg","-v","error","-xerror","-nostdin","-i",str(path),"-f","null","-"],120)
            raw,typ=g.download_file(MUSIC,timeout=90)
            require(str(typ).startswith("audio/") and q.sha(raw)==MUSIC_SHA,"candidate_music_unverified")
            track=work/"music.mp3";track.write_bytes(raw)
            require(audio.stem_evidence(audio.pcm(path),audio.pcm(track))["proven"],"candidate_music_unverified")
        q.owner(g,fid)
        meta=g.get_file(fid,fields="id,parents,mimeType,trashed")
        require(meta.get("id")==fid and not meta.get("trashed") and len(meta.get("parents",[]))==1,"archive_folder_unverified")
        folder=meta["parents"][0];require(re.fullmatch(r"[A-Za-z0-9_-]+",folder) is not None,"archive_folder_invalid")
        name="issue3096-owner-approved-"+digest+"."+ext
        found=g.list_files(query="'"+folder+"' in parents and name = '"+name+"' and trashed = false",page_size=2,fields="files(id,name,mimeType)")
        require(len(found)<=1,"archive_identity_ambiguous")
        healthy();require(preflight(t)==before,"canonical_revision_changed")
        if found: aid=found[0]["id"]
        else:
            aid=g.generate_file_id()
            print("ISSUE3096_ARCHIVE_RESERVED="+json.dumps(dict(output=t["output"],file_id=aid,sha256=digest)),flush=True)
            created=g.upload_file(folder,name,payload,mime,reserved_id=aid)
            require(created.get("id")==aid,"archive_upload_unconfirmed")
        q.owner(g,aid);saved,typ=g.download_file(aid,timeout=90)
        require(q.sha(saved)==digest and str(typ).split(";")[0]==mime,"archive_readback_changed")
        require(preflight(t)==before,"canonical_revision_changed")
        return dict(file_id=aid,sha256=digest,url=url,verified_at=q.qualification_clock())
    results=[]
    with resource_slot("recovery_media_stage",key="issue3096-three-accepted-archives",limit=1,wait_seconds=0),tempfile.TemporaryDirectory() as td:
        work=Path(td)
        for t in TARGETS:
            n=t["output"];result=dict(output=n,verified=False,approval_comment="7438293999",review_provenance="owner_chat_acceptance_not_authenticated_factory_submission")
            try:
                healthy();before=preflight(t);archives=[]
                if n==10666:
                    _,source=image_source(STORY,t["profile"],"Lincoln Road")
                    require(source["source_sha256"]=="7cdf07635e31425bf82c21948e09bf540ac9d144b4a99ebb6eff65db5e9237da","source_changed")
                    archives.append(archive(t,before,q.drive_id(before["final_file_url"]),story_sha,prefix+"10666-morning-story/"+story_sha+".mp4","mp4","video/mp4"))
                else:
                    for i,(spec,digest) in enumerate(zip(ARCH,hashes),1):
                        _,source=image_source(spec,t["profile"],"Washington Square Park")
                        archives.append(archive(t,before,spec[1],digest,prefix+"washington-arch/slide-"+str(i)+"/"+digest+".jpg","jpg","image/jpeg"))
                require(preflight(t)==before,"canonical_revision_changed")
                result.update(verified=True,archives=archives)
            except Exception as e:
                result["reason"]=str(e) if isinstance(e,(ValueError,RuntimeError,AssertionError)) and re.fullmatch("[a-z_0-9]+",str(e)) else type(e).__name__
            results.append(result)
            print("ISSUE3096_CREATIVE_ARCHIVE="+json.dumps(result,separators=(",",":")),flush=True)
    print("ISSUE3096_CREATIVE_ARCHIVES="+json.dumps(dict(outcomes=results,canonical_writes=0,provider_writes=0,schedule_writes=0,candidates_bound=False),separators=(",",":")),flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--qualifier");p.add_argument("--duration");p.add_argument("--audio");a=p.parse_args()
    selftest()
    if not a.self_test:main(a)
