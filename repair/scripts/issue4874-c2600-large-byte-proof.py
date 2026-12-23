"""Exact C2600 fifth crop: read-only provider byte and installed decoder evidence.
One projected two-receipt query <=32 KiB, two provider byte reads <=24 MiB
each. No media/DB writes, service changes or producer admission.
"""
import hashlib,io,json,os,re,sys
from pathlib import Path
ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
RID="recKaT7FSvWzttM5j"
SID="af3cf1480abc440e94"
DRIVE="10iF6Y4TmBcNMS1hN3RSBJKuK4CewYbvN"
CDN="https://media.chicagoshining.com/studio/previews/item4/recKaT7FSvWzttM5j/ITEM4-VARIANT-fill-crop-v2-recKaT7FSvWzttM5j-af3cf1480abc440e94-4x5-10iF6Y4TmBcNMS1hN3RSBJKuK4CewYbvN.jpg"
MAX=24*1024*1024
REASONS={
"Native gallery large crop byte receipt mismatch":"byte_receipt",
"Native gallery large crop geometry or orientation invalid":"geometry_orientation",
"Native gallery large crop decoder draft budget or geometry invalid":"decoder_draft",
"Native gallery large crop Drive metadata differs":"drive_metadata",
"Native gallery large crop Drive read failed":"drive_read",
"Native gallery large crop Drive receipt mismatch":"drive_receipt",
"Native gallery large crop byte budget exceeded":"drive_size",
"Native gallery image geometry mismatch":"output_geometry"}
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def receipt(rows):
    need(isinstance(rows,list) and len(rows)==2 and rows[0]==rows[1],"exact_receipt_pair_changed")
    r=rows[0];p=r.get("proof") or {}
    need(r["drive"]==DRIVE and r["url"]==CDN and p.get("source_drive_file_id")==DRIVE
         and p.get("provider")=="r2" and p.get("producer")=="item4.preview"
         and p.get("upload_receipt_verified") is True and p.get("production_request_record_id")==RID
         and p.get("content_type")=="image/jpeg" and type(p.get("output_bytes")) is int
         and 8*1024*1024<p["output_bytes"]<=MAX
         and re.fullmatch(r"[a-f0-9]{64}",str(p.get("output_sha256"))),"receipt_identity_changed")
    return p["output_bytes"],p["output_sha256"]
def selftest():
    x={"drive":DRIVE,"url":CDN,"proof":{"source_drive_file_id":DRIVE,"provider":"r2","producer":"item4.preview","upload_receipt_verified":True,"production_request_record_id":RID,"content_type":"image/jpeg","output_bytes":9*1024*1024,"output_sha256":"a"*64}}
    assert receipt([x,x])==(9*1024*1024,"a"*64)
    for rows in ([x],[x,dict(x,drive="bad")],[x,x,x]):
        try:receipt(rows)
        except RuntimeError:pass
        else:raise AssertionError("unsafe_receipt_accepted")
    print("C2600_LARGE_SELFTEST=PASS")
def main():
    import requests
    from dotenv import dotenv_values
    from PIL import Image
    os.environ["PORT"]="3350";sys.path.insert(0,str(ROOT))
    from studio_produce import native_gallery as ng
    from integrations.google_drive import GoogleDriveClient
    env=dotenv_values(ROOT/".env");key=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    need(str(env.get("SUPABASE_URL") or "").strip().rstrip("/")==PROJECT and bool(key),"canonical_authority_changed")
    s=requests.Session();s.trust_env=False
    with s.get(PROJECT+"/rest/v1/studio_media_transfer_queue",params={"payload->>production_request_record_id":"eq."+RID,
               "payload->>source_asset_id":"eq."+SID,"payload->>aspect_ratio":"eq.4:5","status":"eq.Ready",
               "select":"drive:payload->>drive_file_id,url:payload->>preview_url,proof:payload->preview_artifact_lifecycle_v1","limit":3},
               headers={"apikey":key,"Authorization":"Bearer "+key},timeout=(5,20),stream=True,allow_redirects=False) as res:
        need(res.status_code==200,"canonical_http_"+str(res.status_code));raw=bytearray()
        for b in res.iter_content(16384):need(len(raw)+len(b)<=32768,"db_byte_budget");raw.extend(b)
    size,sha=receipt(json.loads(raw));db_bytes=len(raw)
    def diagnose(data):
        p={"bytes":len(data),"sha256":hashlib.sha256(data).hexdigest(),"sha_match":len(data)==size and hashlib.sha256(data).hexdigest()==sha}
        try:
            with Image.open(io.BytesIO(data)) as img:
                p.update(format=img.format,dimensions=list(img.size),orientation=img.getexif().get(274,1))
                if img.width*img.height<=ng.LARGE_CROP_PIXELS:
                    img.draft("RGB",ng.SIZE);p["draft_dimensions"]=list(img.size)
        except Exception as exc:p["header_error"]=type(exc).__name__
        if p["sha_match"]:
            try:out=ng._prepare_verified_large_body_jpeg(data,size,sha);p.update(decoder="PASS",normalized_sha256=hashlib.sha256(out).hexdigest())
            except Exception as exc:p.update(decoder="STOP",decoder_reason=REASONS.get(str(exc),type(exc).__name__))
        return p
    with s.get(CDN,headers={"Accept":"image/jpeg"},stream=True,timeout=(5,60),allow_redirects=False) as res:
        need(res.status_code==200 and res.headers.get("Content-Type","").split(";")[0].lower()=="image/jpeg","preview_unavailable")
        b=bytearray()
        for chunk in res.iter_content(65536):need(len(b)+len(chunk)<=MAX,"preview_byte_budget");b.extend(chunk)
    result={"expected_bytes":size,"expected_sha256":sha,"cdn":diagnose(bytes(b)),"db_calls":1,"db_rows":2,"db_bytes":db_bytes,"production_writes":0,"media_writes":0}
    del b
    try:
        d=ng._download_verified_large_crop(GoogleDriveClient(),DRIVE,size,sha)
        result["drive"]=diagnose(d)
        del d
    except Exception as exc:result["drive"]={"read":"STOP","reason":REASONS.get(str(exc),type(exc).__name__)}
    print("C2600_LARGE_PROOF="+json.dumps(result,separators=(",",":")),flush=True)
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            t=str(exc);print("C2600_LARGE_STOP="+(t if re.fullmatch(r"[a-z_0-9]+",t) else type(exc).__name__),flush=True);sys.exit(1)
