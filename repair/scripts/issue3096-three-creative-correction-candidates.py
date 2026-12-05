"""#3096 exact three creative review candidates; never bind or publish.
Correct the wrong-city/gallery content and the wrong Story render using owned
library images, not inferred old approval. Target-specific review is required.
"""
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
    from integrations.r2_upload import R2UploadClient
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    import requests
    def healthy():
        require(os.environ["SUPABASE_URL"].rstrip("/")==q.PROJECT and enabled() and not recovery_read_only_active() and not circuit_open(),"governor_or_project_unavailable")
    healthy()
    state=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    require(state.get("ok") is True and state.get("studio_write_source")==state.get("studio_runner_output_read_source")=="supabase","canonical_runner_unverified")
    g=GoogleDriveClient();r2=R2UploadClient()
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
    results=[]
    with resource_slot("recovery_media_stage",key="issue3096-three-creative-review",limit=1,wait_seconds=0),tempfile.TemporaryDirectory() as td:
        work=Path(td);gallery=None
        for t in TARGETS:
            n=t["output"];result=dict(output=n,verified=False,fresh_factory_review_required=True)
            try:
                healthy();before=preflight(t)
                if n==10666:
                    main=q.one("platform_outputs",{"airtable_record_id":"eq.recdWF4TeFQjPui5U"})
                    require(main["content_item_id"]==before["content_item_id"] and main["platform_output_type"]=="Instagram Reel" and any(c.get("googleDriveFileId")==STORY[1] for c in main["render_clip_list"]),"matching_main_source_unverified")
                    pic,source=image_source(STORY,t["profile"],"Lincoln Road")
                    pic=ImageOps.fit(pic,(1080,1920),method=Image.Resampling.LANCZOS);still=work/"morning.jpg";pic.save(still,quality=96)
                    overlay=work/"title.png";title_layer((1080,1920),["South Beach","Morning Moves"],"MiamiShining").save(overlay)
                    m=q.one("media_assets",{"airtable_record_id":"eq.recYjnGsspoRJue6C"})
                    require(m["active"] is True and m["do_not_use"] is False and m["asset_status"]=="Available" and m["google_drive_file_id"]==MUSIC and m["metadata"]["rights_status"]=="Licensed","music_license_unverified")
                    q.owner(g,MUSIC);raw,mime=g.download_file(MUSIC,timeout=90)
                    require(str(mime).startswith("audio/") and q.sha(raw)==MUSIC_SHA,"licensed_music_bytes_changed")
                    track=work/"music.mp3";track.write_bytes(raw);candidate=work/"story.mp4"
                    h.run(["ffmpeg","-hide_banner","-loglevel","error","-y","-i",str(still),"-i",str(overlay),"-i",str(track),"-filter_complex","[0:v]scale=2160:3840,zoompan=z='1+0.00025*on':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=300:s=1080x1920:fps=30[base];[base][1:v]overlay=0:0:format=auto[v];[2:a]atrim=duration=10,volume=0.6,afade=t=out:st=9.5:d=0.5[a]","-map","[v]","-map","[a]","-frames:v","300","-t","10","-c:v","libx264","-pix_fmt","yuv420p","-preset","fast","-crf","19","-c:a","aac","-b:a","192k","-movflags","+faststart",str(candidate)],180)
                    h.check_media(candidate,300,1080,1920);h.run(["ffmpeg","-v","error","-xerror","-nostdin","-i",str(candidate),"-f","null","-"],120)
                    require(audio.stem_evidence(audio.pcm(candidate),audio.pcm(track))["proven"],"candidate_music_unverified")
                    require(preflight(t)==before,"canonical_revision_changed")
                    stage=upload(candidate.read_bytes(),"mp4","10666-morning-story")
                    result.update(verified=True,candidate=stage,source=source,duration_seconds=10,frames=300,geometry="1080x1920",music_signal_proven=True,voiceover=False,title="South Beach Morning Moves",main_output=10676,main_link_dependency=True,main_creative_review_required=True)
                else:
                    if gallery is None:
                        items=[]
                        for i,spec in enumerate(ARCH,1):
                            im,source=image_source(spec,t["profile"],"Washington Square Park")
                            canvas=Image.new("RGB",(1080,1350),(20,22,24))
                            im=ImageOps.contain(im,(1080,1350),Image.Resampling.LANCZOS);canvas.paste(im,((1080-im.width)//2,(1350-im.height)//2))
                            layer=title_layer((1080,1350),["Washington Square Arch","Dawn to Dusk"] if i==1 else [],"NewYorkShining")
                            canvas=Image.alpha_composite(canvas.convert("RGBA"),layer).convert("RGB")
                            data=io.BytesIO();canvas.save(data,format="JPEG",quality=94,optimize=True);payload=data.getvalue()
                            with Image.open(io.BytesIO(payload)) as verified:
                                require(verified.size==(1080,1350) and verified.format=="JPEG","candidate_geometry_invalid");verified.verify()
                            items.append(dict(order=i,payload=payload,source=source))
                        require(preflight(t)==before,"canonical_revision_changed")
                        gallery=[dict(order=x["order"],source=x["source"],**upload(x["payload"],"jpg","washington-arch/slide-"+str(x["order"]))) for x in items]
                        require(len({x["sha256"] for x in gallery})==4,"candidate_slides_not_unique")
                    result.update(verified=True,slides=gallery,geometry="1080x1350",title=TITLE,caption=CAPTION,hashtags=TAGS)
                require(preflight(t)==before,"canonical_revision_changed_after_stage")
            except Exception as e:
                result["verified"]=False;result["reason"]=str(e) if isinstance(e,(ValueError,RuntimeError,AssertionError)) and re.fullmatch("[a-z_0-9]+",str(e)) else type(e).__name__
            results.append(result)
            print("ISSUE3096_CREATIVE_CANDIDATE="+json.dumps(result,separators=(",",":")),flush=True)
    print("ISSUE3096_CREATIVE_CANDIDATES="+json.dumps(dict(outcomes=results,canonical_writes=0,provider_writes=0,schedule_writes=0,candidates_bound=False),separators=(",",":")),flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--qualifier");p.add_argument("--duration");p.add_argument("--audio");a=p.parse_args()
    selftest()
    if not a.self_test:main(a)
