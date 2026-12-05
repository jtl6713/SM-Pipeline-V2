"""#3096 separate human-review candidates. Never bind, approve, schedule or publish."""
import argparse,hashlib,importlib.util,io,json,os,re,sys,tempfile,subprocess
from pathlib import Path
ROWS=[{"output":4669,"record_id":"recIFzIuWSMYa0PpM","sha256":"eee735d3f0fc611e0b36f7aeebdd7804a4facdd9f23c2a12f48af32c6f66981a","frames":1248,"drive_id":"1ZCXg3cs1DQaW5UDniYMhyIOx8VOkeN_m"},{"output":4671,"record_id":"rec75nNjbFn830TjM","sha256":"eee735d3f0fc611e0b36f7aeebdd7804a4facdd9f23c2a12f48af32c6f66981a","frames":1248,"drive_id":"1ZCXg3cs1DQaW5UDniYMhyIOx8VOkeN_m"},{"output":6083,"record_id":"recxkDg70lshRpi4Z","sha256":"c8e07871bb54ea9ec3611da77bba0460e895d2d2d609176cae56066b40737c21","frames":1440,"drive_id":"1D2hcKlQIO7o9sZCbXBRgo5aAq6LPyNIG"},{"output":6095,"record_id":"recRVepu5OMSOxdOu","sha256":"bbad4b26197afef381534d50d9b6999fec0d06fe8053e26857b5a9114f248188","frames":1200,"drive_id":"1dwz4mRNz7NXn-AsEQvRvh7SEhPDMutU1"},{"output":6096,"record_id":"recqtFaNF31vpwVDg","sha256":"bbad4b26197afef381534d50d9b6999fec0d06fe8053e26857b5a9114f248188","frames":1200,"drive_id":"1dwz4mRNz7NXn-AsEQvRvh7SEhPDMutU1"}]
GALLERIES={10573:"recNuAx5D4vF5Df88",10574:"rec4mFjnWYzj1rLI0"}
def module(name,path):
    s=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
def selftest():
    assert {r["output"] for r in ROWS}=={4669,4671,6083,6095,6096}
    assert len({r["sha256"] for r in ROWS})==3 and len(GALLERIES)==2
    assert all(re.fullmatch(r"rec[A-Za-z0-9]{14}",r["record_id"]) and re.fullmatch(r"[a-f0-9]{64}",r["sha256"]) and r["frames"]>900 for r in ROWS)
    print("ISSUE3096_REVIEW_CANDIDATES_SELFTEST=PASS")
def main(a):
    from dotenv import load_dotenv
    base=Path.cwd()/"Services"/"pipeline-runner"/"service"
    load_dotenv(base/".env",override=False)
    if not os.getenv("PORT","").strip():os.environ["PORT"]="3350"
    sys.path.insert(0,str(base))
    q=module("qualification",a.qualifier);h=module("duration",a.duration);audio=module("audio",a.audio)
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    import requests
    from PIL import Image,ImageOps,ImageDraw
    q.require(os.environ["SUPABASE_URL"].rstrip("/")==q.PROJECT and enabled() and not recovery_read_only_active() and not circuit_open(),"governor_or_project_unavailable")
    health=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    q.require(health.get("ok") is True and health.get("studio_write_source")=="supabase","canonical_runner_unverified")
    manifest=json.loads(Path(a.manifest).read_text())["targets"]
    targets={r["output"]:r for r in manifest}
    g=GoogleDriveClient();r2=R2UploadClient();results=[];cache={}
    def read(n,rid):
        q.require(n in targets and targets[n]["record_id"]==rid,"frozen_identity_changed")
        r=q.one("platform_outputs",{"airtable_record_id":"eq."+rid})
        p=q.one("content_profiles",{"id":"eq."+r["content_profile_id"]},"id,airtable_record_id")
        approval=q.preflight(r,targets[n],p["airtable_record_id"],q.stamp(q.qualification_clock()))
        return r,p,approval
    def unchanged(n,rid,original):
        q.require(not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
        now=q.one("platform_outputs",{"airtable_record_id":"eq."+rid})
        q.require(all(now.get(k)==original.get(k) for k in q.CAS),"canonical_revision_changed")
    def stage(key,data,mime):
        r2.put_object(key,data,mime);url="https://media.chicagoshining.com/"+key
        q.require(q.sha(q.cdn(url))==q.sha(data),"candidate_readback_mismatch")
        return url
    with resource_slot("recovery_media_stage",key="issue3096-separate-review-candidates",limit=1,wait_seconds=0),tempfile.TemporaryDirectory() as td:
        for target in ROWS:
            n=target["output"];rid=target["record_id"];result={"output":n,"verified":False,"fresh_factory_review_required":True}
            try:
                r,p,approved=read(n,rid)
                q.require(q.drive_id(r["final_file_url"])==target["drive_id"],"original_master_changed")
                parent=q.one("content_items",{"id":"eq."+r["content_item_id"]},"id,extras")
                q.require(float(parent["extras"]["Content_Duration"])==30,"original_target_changed")
                if target["sha256"] not in cache:
                    q.owner(g,target["drive_id"],approved)
                    raw,mime=g.download_file(target["drive_id"],timeout=90)
                    q.require(str(mime).startswith("video/") and q.sha(raw)==target["sha256"],"original_master_hash_changed")
                    source=Path(td)/(str(n)+"-source.mp4");source.write_bytes(raw)
                    h.check_media(source,target["frames"],1080,1920)
                    voice_id=q.drive_id(parent["extras"]["Voiceover_URL"]);q.owner(g,voice_id,approved)
                    voice,vmime=g.download_file(voice_id,timeout=90)
                    q.require(str(vmime).startswith("audio/") and 0<len(voice)<40*1024*1024,"voice_source_invalid")
                    voice_path=Path(td)/(str(n)+"-voice.audio");voice_path.write_bytes(voice)
                    v=audio.pcm(voice_path);seconds=len(v)/audio.RATE
                    q.require(2<=seconds<=29,"narration_exceeds_safe_30_second_candidate")
                    evidence=audio.stem_evidence(audio.pcm(source),v)
                    q.require(evidence["proven"] and abs(evidence["lag_samples"]/audio.RATE)<=.25 and
                        max(w["seconds"]+2 for w in evidence["windows"])>=seconds-2,"original_narration_alignment_unverified")
                    candidate=Path(td)/(str(n)+"-candidate.mp4")
                    h.retime(source,candidate,target["frames"],900);h.check_media(candidate,900,1080,1920)
                    correlation=h.verify_audio_retention(source,candidate,30)
                    payload=candidate.read_bytes();digest=q.sha(payload)
                    unchanged(n,rid,r)
                    url=stage("studio/previews/repairs/issue3096/review-duration/"+digest+".mp4",payload,"video/mp4")
                    cache[target["sha256"]]={"candidate_url":url,"candidate_sha256":digest,"candidate_seconds":30,"candidate_frames":900,
                        "voice_source_id":voice_id,"voice_source_sha256":q.sha(voice),"voice_seconds":seconds,
                        "original_audio_min_correlation":correlation,"scene_order_preserved":True}
                q.require(q.drive_id(parent["extras"]["Voiceover_URL"])==cache[target["sha256"]]["voice_source_id"],"shared_original_voice_changed")
                unchanged(n,rid,r);result.update(cache[target["sha256"]],original_sha256=target["sha256"],verified=True)
            except Exception as e:
                result["reason"]=str(e) if isinstance(e,(ValueError,RuntimeError,AssertionError)) and re.fullmatch("[a-z_]+",str(e)) else type(e).__name__
            results.append(result);print("ISSUE3096_REVIEW_CANDIDATE="+json.dumps(result,separators=(",",":")),flush=True)
        for n,rid in GALLERIES.items():
            result={"output":n,"verified":False,"fresh_factory_review_required":True}
            try:
                r,p,approved=read(n,rid);clips=r["selected_assets"]["selected_clips"]
                q.require(len(clips)==11 and r["selected_clip_count"]==11 and r["image_count"]==10,"original_count_plan_changed")
                photos=[];assets=[];original_geometry=[]
                # Preserve the cover and first nine original photos in the separate
                # proposed ten-image package. The eleventh is explicitly reported.
                for index,c in enumerate(clips,1):
                    family=c.get("media_asset_record_id") or c.get("mediaAssetRecordId")
                    fid=c.get("google_drive_file_id") or c.get("googleDriveFileId")
                    asset=q.one("media_assets",{"airtable_record_id":"eq."+family},"airtable_record_id,active,do_not_use,google_drive_file_id,metadata")
                    q.require(q.owned_asset(asset,p["airtable_record_id"]),"source_rights_unverified")
                    if asset["google_drive_file_id"]!=fid:
                        variant=q.one("media_assets",{"google_drive_file_id":"eq."+fid},"airtable_record_id,active,do_not_use,google_drive_file_id,metadata")
                        q.require(q.original_variant(c,variant,p["airtable_record_id"]),"variant_lineage_unverified")
                    q.owner(g,fid,approved);raw=q.cdn(c.get("url") or c.get("src"))
                    with Image.open(io.BytesIO(raw)) as image:
                        image.load();original_geometry.append([image.width,image.height])
                        if index>10:continue
                        canvas=ImageOps.pad(image.convert("RGB"),(1080,1350),method=Image.Resampling.LANCZOS,color=(0,0,0))
                        out=io.BytesIO();canvas.save(out,format="JPEG",quality=95,subsampling=0);payload=out.getvalue()
                        photos.append(canvas.copy());digest=q.sha(payload)
                    unchanged(n,rid,r)
                    url=stage("studio/previews/repairs/issue3096/review-gallery/"+rid+"/slide-"+str(index)+"-"+digest+".jpg",payload,"image/jpeg")
                    assets.append({"order":index,"source_url":c.get("url") or c.get("src"),"source_sha256":q.sha(raw),"source_drive_id":fid,
                        "media_asset_record_id":family,"candidate_url":url,"candidate_sha256":digest,"geometry":"1080x1350","entire_original_image_retained":True})
                sheet=Image.new("RGB",(1080,580),"white");draw=ImageDraw.Draw(sheet)
                for index,image in enumerate(photos):
                    x=(index%5)*216;y=(index//5)*290
                    sheet.paste(ImageOps.contain(image,(216,270)),(x,y));draw.text((x+8,y+272),str(index+1),fill="black")
                out=io.BytesIO();sheet.save(out,format="JPEG",quality=90);payload=out.getvalue();digest=q.sha(payload)
                unchanged(n,rid,r)
                contact=stage("studio/previews/repairs/issue3096/review-gallery/"+rid+"/contact-"+digest+".jpg",payload,"image/jpeg")
                result.update(verified=True,assets=assets,contact_sheet_url=contact,original_geometry=original_geometry,
                    original_slide_count=11,proposed_slide_count=10,omitted_original_order=11,omitted_original_url=clips[10].get("url") or clips[10].get("src"),original_approval_at=approved)
                unchanged(n,rid,r)
            except Exception as e:
                result["reason"]=str(e) if isinstance(e,(ValueError,RuntimeError,AssertionError)) and re.fullmatch("[a-z_]+",str(e)) else type(e).__name__
            results.append(result);print("ISSUE3096_REVIEW_CANDIDATE="+json.dumps(result,separators=(",",":")),flush=True)
    print("ISSUE3096_REVIEW_CANDIDATES="+json.dumps({"outcomes":results,"canonical_writes":0,"provider_writes":0,"schedule_writes":0,"candidates_bound":False},separators=(",",":")),flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--qualifier");p.add_argument("--duration");p.add_argument("--audio");p.add_argument("--manifest");a=p.parse_args()
    selftest()
    if not a.self_test:main(a)


