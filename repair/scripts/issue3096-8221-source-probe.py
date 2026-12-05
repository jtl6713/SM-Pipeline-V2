"""Read-only #8221 source reconstruction evidence; never changes gallery or approval."""
import argparse,importlib.util,json,os,sys,io
from pathlib import Path
DRIVE=["1Ii6iYLxAg1Z49PMPFdJnMcJnrEzhKS3a","1PaXxdEUo_GgbkXL_inDop4X9J4lbSeAk","1QufdF8ArypoK7A6WQvrZuzVB6BkYCfKy","1xIhBjbI0rDTKIih1sul25_uL2vkW0H64"]
PUBLIC=[("rec8urJx5v32Mlm8o",i) for i in [0,2,3,4]]+[("rec4jXYgV10CwrM8f",i) for i in range(5)]
def selftest():
    assert len(DRIVE)==4 and len(set(DRIVE))==4 and len(PUBLIC)==9
    print("SOURCE8221_PREFLIGHT=PASS")
def main(a):
    from dotenv import load_dotenv
    base=Path.cwd()/"Services"/"pipeline-runner"/"service";load_dotenv(base/".env",override=False)
    if not os.getenv("PORT","").strip():os.environ["PORT"]="3350"
    sys.path.insert(0,str(base));spec=importlib.util.spec_from_file_location("q",a.qualifier);q=importlib.util.module_from_spec(spec);spec.loader.exec_module(q)
    from integrations.google_drive import GoogleDriveClient
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    from PIL import Image,ImageChops,ImageStat
    q.require(enabled() and not recovery_read_only_active() and not circuit_open() and os.environ["SUPABASE_URL"].rstrip("/")==q.PROJECT,"governor_unavailable")
    original=q.one("platform_outputs",{"output_number":"eq.8221"})
    sibling=q.one("platform_outputs",{"output_number":"eq.8222"})
    q.require(original["airtable_record_id"]=="rec8urJx5v32Mlm8o" and sibling["airtable_record_id"]=="rec4jXYgV10CwrM8f" and
      original["content_item_id"]==sibling["content_item_id"] and original["content_profile_id"]==sibling["content_profile_id"],"original_owner_changed")
    p=q.one("content_profiles",{"id":"eq."+original["content_profile_id"]},"airtable_record_id")
    def photo(raw):
        im=Image.open(io.BytesIO(raw));im.load();return im.convert("RGB")
    def normalized(im):
        return im.resize((216,270),Image.Resampling.LANCZOS).crop((8,32,208,242))
    sources=[];photos={};public=[];g=GoogleDriveClient()
    with resource_slot("recovery_media_stage",key="issue3096-8221-source-readonly",limit=1,wait_seconds=0):
        for fid in DRIVE:
            asset=q.one("media_assets",{"google_drive_file_id":"eq."+fid},"airtable_record_id,active,do_not_use,metadata")
            q.require(q.owned_asset(asset,p["airtable_record_id"]),"original_source_rights_unverified");q.owner(g,fid)
            raw,mime=g.download_file(fid,timeout=90);q.require(str(mime).startswith("image/"),"original_source_not_image")
            im=photo(raw);photos[fid]=normalized(im)
            sources.append({"drive_id":fid,"media_asset_id":asset["airtable_record_id"],"sha256":q.sha(raw),"width":im.width,"height":im.height})
        for rid,index in PUBLIC:
            url="https://media.chicagoshining.com/studio/previews/lettered/"+rid+"/"+str(index)+".jpg"
            raw=q.cdn(url);im=photo(raw);normalized_public=normalized(im)
            comparisons=[]
            for fid,pixels in photos.items():
                stat=ImageStat.Stat(ImageChops.difference(normalized_public,pixels))
                comparisons.append({"drive_id":fid,"mean_abs_rgb_difference":round(sum(stat.mean)/3,6)})
            public.append({"record":rid,"index":index,"url":url,"sha256":q.sha(raw),"width":im.width,"height":im.height,"diagnostic_comparisons":sorted(comparisons,key=lambda x:x["mean_abs_rgb_difference"])})
        latest=q.one("platform_outputs",{"output_number":"eq.8221"})
        q.require(all(latest.get(k)==original.get(k) for k in q.CAS),"original_revision_changed")
    return {"verified":True,"sources":sources,"public":public,"canonical_writes":0,"provider_writes":0,"diagnostic_only":True}
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--qualifier");a=p.parse_args();selftest()
    if not a.self_test:
        try:result=main(a)
        except Exception as e:result={"verified":False,"reason":str(e) if isinstance(e,ValueError) else type(e).__name__,"canonical_writes":0,"provider_writes":0}
        print("ISSUE3096_8221_SOURCE_PROBE="+json.dumps(result,separators=(",",":")),flush=True)


