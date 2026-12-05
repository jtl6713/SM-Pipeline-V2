"""Exact #10676 separate creative candidate. Never bind, schedule or publish."""
import argparse,importlib.util,io,json,os,re,sys,tempfile
from pathlib import Path
RID="recdWF4TeFQjPui5U"
PROFILE="recpNlNn6U6eq0M9r"
PARENT="recKaL0AZjd9ykK1r"
MUSIC="16tmvjlenqczNiHZQidOi4yspLwZeXVLw"
MUSIC_SHA="9a75c528f5a2184fdfe03242ba39adbdec0d749556ed9a964382c9f1e33ae614"
APPROVAL="2026-11-17T18:38:06.249Z"
SOURCES=[
 (("recpNQEsN8VdW5DnY","18sabpQbYAR9ARiHVXQEH1pKwvlX_g_-C","Morning"),"Miami Beach coastline",["Miami Beach","Morning light"]),
 (("recqtOky6pyq9OGkz","16fjHtsZ1K9RBYtTVenC1ZJ-IBABHxxUO","Morning"),"Art Deco Historic District",["Pastel Art Deco","South Beach"]),
 (("recQENjPmuJ71N0wg","1VPwKc6Bn5T-iquifkRozMahQ5Ucua81E","Morning"),"Lincoln Road",["Lincoln Road","A slower start"]),
 (("recblICJNfjjRGK2x","192PVQtdrN6F3CELEYiabhgHYyhSq63Se","Midday"),"South Pointe Park",["South Pointe Park","By the water"]),
 (("recaYwrP9efv162xj","14tVlQT8_wOtMkgTK0Zl4xU26r8wd1mHE","Midday"),"Ocean Drive",["Ocean Drive","Classic Miami Beach"]),
 (("recMIJuBaH8vKEqN8","1ETZxb2XTRa1mEtJ-ZT6U-GdaJJVJpsJN","Sunset"),"Miami Beach",["Miami Beach","Save for your next walk"]),
]
TITLE="Miami Beach: Morning to Golden Hour"
CAPTION="Start with the coast, enjoy South Beach's pastel Art Deco and Lincoln Road, then explore South Pointe Park and Ocean Drive. Save these Miami Beach views for your next visit."
TAGS="#MiamiBeach #SouthBeach #OceanDrive #LincolnRoad #MiamiShining"
def load(name,path):
    spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def require(ok,reason):
    if not ok:raise ValueError(reason)
def selftest():
    assert len(SOURCES)==6 and len({x[0][1] for x in SOURCES})==6 and 6*150==900
    assert SOURCES[0][0][2]=="Morning" and SOURCES[-1][0][2]=="Sunset"
    assert RID=="recdWF4TeFQjPui5U"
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
    from integrations.r2_upload import R2UploadClient
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    import requests
    def healthy():
        require(os.environ["SUPABASE_URL"].rstrip("/")==q.PROJECT and enabled() and not recovery_read_only_active() and not circuit_open(),"governor_or_project_unavailable")
    healthy()
    state=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    require(state.get("ok") is True and state.get("studio_write_source")==state.get("studio_runner_output_read_source")=="supabase","canonical_runner_unverified")
    g=GoogleDriveClient();r2=R2UploadClient()
    def preflight():
        r=q.one("platform_outputs",{"airtable_record_id":"eq."+RID})
        p=q.one("content_profiles",{"id":"eq."+r["content_profile_id"]},"id,airtable_record_id")
        b=r["error_messages"]
        require(r["output_number"]==10676 and r["content_item_airtable_id"]==PARENT and p["airtable_record_id"]==PROFILE and r["platform_output_type"]=="Instagram Reel" and r["platform"]=="Instagram","target_identity_changed")
        require(b["Review_Decision_At"]==APPROVAL and r["review_status"]=="Approved" and r["output_status"]=="Approved for Publishing" and r["publish_status"]=="Ready to Schedule" and r["do_not_publish"] is False and r["auto_publish_enabled"] is True and not any(r.get(k) for k in ("test_run_id","published_at","platform_post_url","publish_hold_reason","platform_publish_response","platform_publish_response_text","studio_scheduled_at")),"target_approval_or_protection_changed")
        require(r["render_total_frames"]==1452 and r["selected_assets"]["target_total_frames"]==1452 and str(b["Studio_Effective_Video_Duration_Seconds"])=="30" and r["studio_effective_voiceover_mode"]=="No" and r["studio_effective_background_music_mode"]=="No" and r["final_file_url"]=="https://drive.google.com/file/d/1ZRe61lYwzeJ4PlGmdrPafAUB1SEqKQYh/view" and q.stamp(r["scheduled_post_date"])==q.stamp("2027-01-07T10:30:00Z"),"original_plan_changed")
        require(b.get("Studio_Publish_Dispatch_Note")=="held until 2027-01-07T10:30:00.000Z" and not any(b.get(k) for k in (q.KEY,"Studio_3096_Historical_MAE_Receipt","SM_3159_Outage_MAE_Receipt","Platform_Post_ID","Platform_Media_ID","Instagram_Reel_Container_ID","Publish_Locked_By","Publish_Locked_At","Studio_Render_Review_Hold_Active")),"provider_or_schedule_state_changed")
        story=q.one("platform_outputs",{"airtable_record_id":"eq.recEKHTkZGNeZcPQl"})
        require(story["content_item_id"]==r["content_item_id"] and story["render_total_frames"]==300 and story["error_messages"].get(q.KEY),"companion_changed")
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
    def font(size):
        path=Path(os.environ.get("WINDIR","C:/Windows"))/"Fonts"/"arialbd.ttf"
        require(path.is_file(),"render_font_unavailable")
        return ImageFont.truetype(str(path),size)
    def title_layer(size,lines,brand):
        im=Image.new("RGBA",size,(0,0,0,0));d=ImageDraw.Draw(im);w,hh=size
        if lines:
            d.rounded_rectangle((54,int(hh*.76),w-54,int(hh*.90)),radius=18,fill=(0,0,0,170))
            for i,line in enumerate(lines):
                d.text((w//2,int(hh*.785)+i*54),line,font=font(48),fill="white",anchor="mt",stroke_width=1,stroke_fill=(0,0,0,255))
        d.text((w-45,hh-40),brand,font=font(30),fill="white",anchor="rs",stroke_width=2,stroke_fill=(0,0,0,255))
        return im
    def upload(payload,ext,path):
        digest=q.sha(payload);key="studio/previews/repairs/issue3096/"+path+"/"+digest+"."+ext
        url="https://media.chicagoshining.com/"+key
        healthy();r2.put_object(key,payload,{"jpg":"image/jpeg","mp4":"video/mp4"}[ext])
        require(q.sha(q.cdn(url))==digest,"candidate_readback_mismatch")
        return dict(url=url,sha256=digest)

    result=dict(output=10676,verified=False,fresh_factory_review_required=True)
    with resource_slot("recovery_media_stage",key="issue3096-10676-companion-candidate",limit=1,wait_seconds=0),tempfile.TemporaryDirectory() as td:
        try:
            work=Path(td);before=preflight();sources=[];segments=[]
            for i,(spec,location,lines) in enumerate(SOURCES):
                im,proof=image_source(spec,PROFILE,location)
                canvas=ImageOps.fit(im,(1080,1920),method=Image.Resampling.LANCZOS)
                canvas=Image.alpha_composite(canvas.convert("RGBA"),title_layer((1080,1920),lines,"MiamiShining")).convert("RGB")
                still=work/("scene-%d.jpg"%i);canvas.save(still,quality=96)
                segment=work/("segment-%d.mp4"%i)
                h.run(["ffmpeg","-hide_banner","-loglevel","error","-y","-loop","1","-i",str(still),"-vf","fps=30","-frames:v","150","-c:v","libx264","-preset","fast","-crf","19","-pix_fmt","yuv420p","-an",str(segment)],180)
                segments.append(segment);sources.append(dict(**proof,location=location,seconds=5))
            require(len({x["source_sha256"] for x in sources})==6,"duplicate_source_bytes")
            m=q.one("media_assets",{"airtable_record_id":"eq.recYjnGsspoRJue6C"})
            require(m["active"] is True and m["do_not_use"] is False and m["asset_status"]=="Available" and m["google_drive_file_id"]==MUSIC and m["metadata"]["rights_status"]=="Licensed","music_license_unverified")
            q.owner(g,MUSIC);raw,mime=g.download_file(MUSIC,timeout=90)
            require(str(mime).startswith("audio/") and q.sha(raw)==MUSIC_SHA,"licensed_music_bytes_changed")
            track=work/"music.mp3";track.write_bytes(raw)
            manifest=work/"concat.txt";manifest.write_text("".join("file '"+p.name+"'\n" for p in segments),encoding="utf-8")
            candidate=work/"reel.mp4"
            h.run(["ffmpeg","-hide_banner","-loglevel","error","-y","-f","concat","-safe","0","-i",str(manifest),"-i",str(track),"-map","0:v:0","-map","1:a:0","-c:v","copy","-af","atrim=duration=30,volume=0.6,afade=t=out:st=29.5:d=0.5","-t","30","-c:a","aac","-b:a","192k","-movflags","+faststart",str(candidate)],180)
            h.check_media(candidate,900,1080,1920)
            h.run(["ffmpeg","-v","error","-xerror","-nostdin","-i",str(candidate),"-f","null","-"],120)
            require(audio.stem_evidence(audio.pcm(candidate),audio.pcm(track))["proven"],"candidate_music_unverified")
            require(preflight()==before,"canonical_revision_changed")
            stage=upload(candidate.read_bytes(),"mp4","10676-companion-reel")
            require(preflight()==before,"canonical_revision_changed_after_stage")
            result.update(verified=True,candidate=stage,sources=sources,duration_seconds=30,frames=900,geometry="1080x1920",music_signal_proven=True,voiceover=False,title=TITLE,caption=CAPTION,hashtags=TAGS,companion_story=10666)
        except Exception as e:
            result["reason"]=str(e) if isinstance(e,(ValueError,RuntimeError,AssertionError)) and re.fullmatch("[a-z_0-9]+",str(e)) else type(e).__name__
    print("ISSUE3096_10676_CANDIDATES="+json.dumps(dict(outcomes=[result],canonical_writes=0,provider_writes=0,schedule_writes=0,candidates_bound=False),separators=(",",":")),flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--qualifier");p.add_argument("--duration");p.add_argument("--audio");a=p.parse_args()
    selftest()
    if not a.self_test:main(a)
