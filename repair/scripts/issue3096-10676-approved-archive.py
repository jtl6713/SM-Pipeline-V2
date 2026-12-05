"""Archive exact owner-approved #10676 candidate; no canonical or schedule writes."""
import argparse, importlib.util, io, json, os, re, sys, tempfile
from pathlib import Path

RID="recdWF4TeFQjPui5U"
PROFILE="recpNlNn6U6eq0M9r"
PARENT="recKaL0AZjd9ykK1r"
APPROVAL="2026-11-17T18:38:06.249Z"
MUSIC="16tmvjlenqczNiHZQidOi4yspLwZeXVLw"
MUSIC_SHA="9a75c528f5a2184fdfe03242ba39adbdec0d749556ed9a964382c9f1e33ae614"
SOURCES=[
 ("recpNQEsN8VdW5DnY","18sabpQbYAR9ARiHVXQEH1pKwvlX_g_-C","Miami / Miami Beach coastline, Miami, Florida","Morning",["South Beach","Morning Moves"]),
 ("recqtOky6pyq9OGkz","16fjHtsZ1K9RBYtTVenC1ZJ-IBABHxxUO","Miami Beach, South Beach, Art Deco Historic District, Florida, USA","Morning",["Pastel Art Deco","in the morning light"]),
 ("rechxQdR41BT5naeG","12sJGbcbKjRnRwQzw4DtzyrO57O-b8jB_","Miami Beach, Miami","Golden Hour",["Look up","and notice the details"]),
 ("recQENjPmuJ71N0wg","1VPwKc6Bn5T-iquifkRozMahQ5Ucua81E","Lincoln Road, Miami Beach, Florida, USA","Morning",["Slow down on Lincoln Road","Save for your next Miami morning"])
]
CAPTION="A slower South Beach morning: coastal views, pastel Art Deco details and a palm-lined stroll along Lincoln Road. Take in the little things and save this for your next Miami Beach walk."
TAGS="#MiamiBeach #SouthBeach #ArtDeco #LincolnRoad #Miami"
def load(name,path):
    spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def require(ok,reason):
    if not ok:raise ValueError(reason)
def selftest():
    assert len(SOURCES)==4 and len({x[0] for x in SOURCES})==4 and len({x[1] for x in SOURCES})==4
    assert all("Miami Beach" in x[2] for x in SOURCES)
    assert 4*225==900
    assert len(TAGS.split())==5
    print("ISSUE3096_10676_SCOPE=PASS")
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
    def preflight():
        r=q.one("platform_outputs",{"airtable_record_id":"eq."+RID})
        p=q.one("content_profiles",{"id":"eq."+r["content_profile_id"]},"id,airtable_record_id")
        parent=q.one("content_items",{"id":"eq."+r["content_item_id"]},"id,airtable_record_id,extras")
        story=q.one("platform_outputs",{"airtable_record_id":"eq.recEKHTkZGNeZcPQl"})
        b=r["error_messages"]
        require(r["output_number"]==10676 and p["airtable_record_id"]==PROFILE and parent["airtable_record_id"]==r["content_item_airtable_id"]==PARENT and r["platform"]=="Instagram" and r["platform_output_type"]=="Instagram Reel" and story["content_item_id"]==r["content_item_id"],"target_identity_changed")
        require(b["Review_Decision_At"]==APPROVAL and r["review_status"]=="Approved" and r["output_status"]=="Approved for Publishing" and r["publish_status"]=="Ready to Schedule" and r["do_not_publish"] is False and r["auto_publish_enabled"] is True and not any(r.get(k) for k in ("test_run_id","published_at","platform_post_url","publish_hold_reason","platform_publish_response","platform_publish_response_text")),"target_approval_or_protection_changed")
        require(r["studio_scheduled_at"] is None and q.stamp(r["scheduled_post_date"])==q.stamp("2027-01-07T10:30:00Z") and not any(b.get(k) for k in (q.KEY,"Studio_3096_Historical_MAE_Receipt","SM_3159_Outage_MAE_Receipt","Platform_Post_ID","Platform_Media_ID","Instagram_Reel_Container_ID","Publish_Locked_By","Publish_Locked_At","Studio_Render_Review_Hold_Active","Publish_Attempt_Count")),"provider_or_schedule_state_changed")
        require(r["render_total_frames"]==1452 and r["selected_assets"]["target_total_frames"]==1452 and len(r["render_clip_list"])==10 and all(c.get("mediaKind")=="photo" for c in r["render_clip_list"]) and b.get("Studio_Effective_Video_Duration_Seconds")==30 and r["studio_effective_voiceover_mode"]=="No" and parent["extras"]["Include_Voiceover"]=="Yes","original_duration_or_audio_plan_changed")
        require(story["render_total_frames"]==300 and story["aspect_ratio"]=="9:16" and story["error_messages"]["Studio_3096_Owner_Reviewed_Media_v1"]["approval_comment"]=="7438293999","companion_story_revision_changed")
        return r,parent,story
    def source(spec):
        rid,fid,location,period,lines=spec
        v=q.one("media_assets",{"airtable_record_id":"eq."+rid})
        meta=v.get("metadata") or {}
        require(q.owned_asset(v,PROFILE) and v["asset_status"]=="Available" and v["google_drive_file_id"]==fid and meta.get("time_of_day")==period and meta.get("location")==location,"owned_source_identity_changed")
        q.owner(g,fid)
        raw,mime=g.download_file(fid,timeout=90)
        require(str(mime).startswith("image/") and 128<len(raw)<=128*1024*1024,"owned_image_bytes_unverified")
        with Image.open(io.BytesIO(raw)) as image:
            im=ImageOps.exif_transpose(image).convert("RGB");im.load()
        return im,dict(asset_record_id=rid,drive_file_id=fid,source_sha256=q.sha(raw),location=location,period=period,overlay=lines)
    digest="6948508ce434b20368b395ba1fec6e6472d27e892e17d16b9791f53c65c9e387"
    url="https://media.chicagoshining.com/studio/previews/repairs/issue3096/10676-morning-reel/"+digest+".mp4"
    result=dict(output=10676,verified=False,approval_comment="7438902101")
    with resource_slot("recovery_media_stage",key="issue3096-10676-approved-archive",limit=1,wait_seconds=0),tempfile.TemporaryDirectory() as td:
        try:
            work=Path(td);before=preflight()
            payload=q.cdn(url);require(q.sha(payload)==digest,"candidate_hash_changed")
            path=work/"approved.mp4";path.write_bytes(payload)
            h.check_media(path,900,1080,1920)
            h.run(["ffmpeg","-v","error","-xerror","-nostdin","-i",str(path),"-f","null","-"],120)
            m=q.one("media_assets",{"airtable_record_id":"eq.recYjnGsspoRJue6C"})
            require(m["active"] is True and m["do_not_use"] is False and m["asset_status"]=="Available" and m["google_drive_file_id"]==MUSIC and m["metadata"]["rights_status"]=="Licensed","music_license_unverified")
            q.owner(g,MUSIC);raw,typ=g.download_file(MUSIC,timeout=90)
            require(str(typ).startswith("audio/") and q.sha(raw)==MUSIC_SHA,"candidate_music_unverified")
            track=work/"music.mp3";track.write_bytes(raw)
            require(audio.stem_evidence(audio.pcm(path),audio.pcm(track))["proven"],"candidate_music_unverified")
            expected=["211837aab57afaf0ecdef04fd2b0ad7f2d3c70037fdddb3eee4f31b9c887a978","5c9947e7c29a55f6089347394514118d9b49bf5c9b36b9cfab9440a88b8d2f95","2bef367817523e20206d3626d3540f7d129140302961a7ef230d727780100762","25c4e53b6e2ef2dce682d0f48f5fb33588837a089207d0b520c4e706932ae55f"]
            for spec,sha in zip(SOURCES,expected):
                _,ev=source(spec);require(ev["source_sha256"]==sha,"owned_source_bytes_changed")
            fid=q.drive_id(before[0]["final_file_url"]);q.owner(g,fid)
            meta=g.get_file(fid,fields="id,parents,mimeType,trashed")
            require(meta.get("id")==fid and not meta.get("trashed") and len(meta.get("parents",[]))==1,"archive_folder_unverified")
            folder=meta["parents"][0];require(re.fullmatch(r"[A-Za-z0-9_-]+",folder) is not None,"archive_folder_invalid")
            name="issue3096-owner-approved-"+digest+".mp4"
            found=g.list_files(query="'"+folder+"' in parents and name = '"+name+"' and trashed = false",page_size=2,fields="files(id,name,mimeType)")
            require(len(found)<=1,"archive_identity_ambiguous")
            healthy();require(preflight()==before,"canonical_revision_changed")
            if found: aid=found[0]["id"]
            else:
                aid=g.generate_file_id()
                print("ISSUE3096_ARCHIVE_RESERVED="+json.dumps(dict(output=10676,file_id=aid,sha256=digest)),flush=True)
                created=g.upload_file(folder,name,payload,"video/mp4",reserved_id=aid)
                require(created.get("id")==aid,"archive_upload_unconfirmed")
            q.owner(g,aid);saved,typ=g.download_file(aid,timeout=90)
            require(q.sha(saved)==digest and str(typ).split(";")[0]=="video/mp4","archive_readback_changed")
            require(preflight()==before,"canonical_revision_changed")
            result.update(verified=True,archives=[dict(file_id=aid,sha256=digest,url=url,verified_at=q.qualification_clock())])
        except Exception as e:
            result["reason"]=str(e) if isinstance(e,(ValueError,RuntimeError,AssertionError)) and re.fullmatch("[a-z_0-9]+",str(e)) else type(e).__name__
    print("ISSUE3096_10676_ARCHIVES="+json.dumps(dict(outcomes=[result],canonical_writes=0,provider_writes=0,schedule_writes=0,candidates_bound=False),separators=(",",":")),flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--qualifier");p.add_argument("--duration");p.add_argument("--audio");a=p.parse_args()
    selftest()
    if not a.self_test:main(a)
