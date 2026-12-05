"""Separate creative review only: #10676 companion Reel, no canonical or schedule writes."""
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
    result=dict(output=10676,verified=False,fresh_factory_review_required=True)
    with resource_slot("recovery_media_stage",key="issue3096-10676-companion-review",limit=1,wait_seconds=0),tempfile.TemporaryDirectory() as td:
        work=Path(td)
        try:
            before=preflight()
            font_path=Path(os.environ.get("WINDIR","C:/Windows"))/"Fonts"/"arialbd.ttf"
            require(font_path.is_file(),"render_font_unavailable")
            def overlay(lines):
                im=Image.new("RGBA",(1080,1920),(0,0,0,0));d=ImageDraw.Draw(im)
                d.rounded_rectangle((100,1340,980,1590),radius=24,fill=(0,0,0,180))
                for i,line in enumerate(lines):
                    size=60 if i==0 else 42
                    font=ImageFont.truetype(str(font_path),size)
                    while d.textlength(line,font=font)>830 and size>28:
                        size-=2;font=ImageFont.truetype(str(font_path),size)
                    d.text((540,1400+i*74),line,font=font,fill="white",anchor="mm",stroke_width=1,stroke_fill="black")
                d.text((950,1660),"MiamiShining",font=ImageFont.truetype(str(font_path),36),fill="white",anchor="rs",stroke_width=2,stroke_fill="black")
                return im
            segments=[];evidence=[]
            for idx,spec in enumerate(SOURCES):
                healthy();im,ev=source(spec);evidence.append(ev)
                pic=work/f"source-{idx}.jpg";layer=work/f"overlay-{idx}.png";seg=work/f"segment-{idx}.mp4"
                # Preserve the complete source in a vertical canvas rather than
                # cropping away the geographical subject.
                canvas=Image.new("RGB",(1080,1920),(20,22,24))
                im=ImageOps.contain(im,(1080,1920),Image.Resampling.LANCZOS);canvas.paste(im,((1080-im.width)//2,(1920-im.height)//2));canvas.save(pic,quality=96)
                overlay(spec[4]).save(layer)
                h.run(["ffmpeg","-nostdin","-v","error","-y","-i",str(pic),"-i",str(layer),"-filter_complex","[0:v]scale=2160:3840,zoompan=z='1+0.00020*on':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=225:s=1080x1920:fps=30[base];[base][1:v]overlay=0:0:format=auto[v]","-map","[v]","-frames:v","225","-an","-c:v","libx264","-pix_fmt","yuv420p","-preset","fast","-crf","19","-threads","2",str(seg)],180)
                segments.append(seg)
            require(len({e["source_sha256"] for e in evidence})==4,"duplicate_visual_source")
            m=q.one("media_assets",{"airtable_record_id":"eq.recYjnGsspoRJue6C"})
            require(m["active"] is True and m["do_not_use"] is False and m["asset_status"]=="Available" and m["google_drive_file_id"]==MUSIC and m["metadata"]["rights_status"]=="Licensed","music_license_unverified")
            q.owner(g,MUSIC);raw,mime=g.download_file(MUSIC,timeout=90)
            require(str(mime).startswith("audio/") and q.sha(raw)==MUSIC_SHA,"licensed_music_bytes_changed")
            track=work/"music.mp3";track.write_bytes(raw)
            concat=work/"segments.txt";concat.write_text("".join("file '"+p.name+"'\n" for p in segments),encoding="utf-8")
            candidate=work/"candidate.mp4"
            h.run(["ffmpeg","-nostdin","-v","error","-y","-f","concat","-safe","0","-i",str(concat),"-i",str(track),"-map","0:v:0","-map","1:a:0","-c:v","copy","-af","atrim=duration=30,volume=0.6,afade=t=out:st=29.4:d=0.6","-c:a","aac","-b:a","192k","-t","30","-movflags","+faststart",str(candidate)],180)
            h.check_media(candidate,900,1080,1920)
            h.run(["ffmpeg","-v","error","-xerror","-nostdin","-i",str(candidate),"-f","null","-"],120)
            require(audio.stem_evidence(audio.pcm(candidate),audio.pcm(track))["proven"],"candidate_music_unverified")
            healthy();require(preflight()==before,"canonical_revision_changed")
            payload=candidate.read_bytes();digest=q.sha(payload)
            key="studio/previews/repairs/issue3096/10676-morning-reel/"+digest+".mp4";url="https://media.chicagoshining.com/"+key
            r2.put_object(key,payload,"video/mp4")
            require(q.sha(q.cdn(url))==digest,"candidate_readback_mismatch")
            require(preflight()==before,"canonical_revision_changed_after_stage")
            result.update(verified=True,candidate=dict(url=url,sha256=digest),sources=evidence,duration_seconds=30,frames=900,geometry="1080x1920",music_signal_proven=True,voiceover=False,voiceover_mode_conflict="output_No_parent_Yes_requires_owner_acceptance",title="South Beach Morning Moves",caption=CAPTION,hashtags=TAGS,companion_story=10666)
        except Exception as e:
            result["reason"]=str(e) if isinstance(e,(ValueError,RuntimeError,AssertionError)) and re.fullmatch("[a-z_0-9]+",str(e)) else type(e).__name__
    print("ISSUE3096_10676_REVIEW="+json.dumps(dict(outcomes=[result],canonical_writes=0,provider_writes=0,schedule_writes=0,candidates_bound=False),separators=(",",":")),flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--qualifier");p.add_argument("--duration");p.add_argument("--audio");a=p.parse_args()
    selftest()
    if not a.self_test:main(a)
