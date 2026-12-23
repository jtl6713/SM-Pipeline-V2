"""Read-only exact #13273 cover provenance comparison. No Supabase, provider
media writes, new render, gallery mutation, approval, or scheduling. One exact
Drive metadata GET, one bounded Drive media GET and one exact CDN GET.
The canonical original cover IDs were pinned by the owner-directed exact
C2533 projection; byte comparison never authorizes choosing a source.
"""
import hashlib,io,json,math,os,re,sys
from pathlib import Path
ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
DRIVE="17A-ihGSY4GdfmHNsCkYbCtWoypbKZjm5"
CDN="https://media.chicagoshining.com/studio/previews/thumbnails/recvueaFScEYKtEoX/cover-4x5.png"
MAX=16*1024*1024
def need(ok,reason):
    if not ok: raise ValueError(reason)
def sha(b): return hashlib.sha256(b).hexdigest()
def metadata_valid(m):
    return (isinstance(m,dict) and m.get("id")==DRIVE and m.get("trashed") is False
            and str(m.get("mimeType","")).startswith("image/") and re.fullmatch(r"[0-9]{1,8}",str(m.get("size") or ""))
            and 0<int(m["size"])<=MAX and re.fullmatch(r"[0-9a-f]{32}",str(m.get("md5Checksum") or "")))
def compare(a,b,normalize):
    na,nb=normalize(a),normalize(b)
    return {"raw_equal":sha(a)==sha(b),"normalized_equal":sha(na)==sha(nb),"drive_sha256":sha(a),"cdn_sha256":sha(b),
            "normalized_drive_sha256":sha(na),"normalized_cdn_sha256":sha(nb)},na,nb
def selftest():
    m={"id":DRIVE,"trashed":False,"mimeType":"image/png","size":"12","md5Checksum":"a"*32}
    assert metadata_valid(m)
    for bad in (dict(m,id="other"),dict(m,trashed=True),dict(m,size=str(MAX+1)),dict(m,md5Checksum="")):
        assert not metadata_valid(bad)
    p,_,_=compare(b"a",b"b",lambda b:b"same")
    assert not p["raw_equal"] and p["normalized_equal"]
    assert not compare(b"a",b"b",lambda b:b)[0]["normalized_equal"]
    assert compare(b"a",b"a",lambda b:b)[0]["raw_equal"]
    print("C2533_COVER_SELFTEST=PASS")
def main():
    import requests
    from PIL import Image,ImageChops,ImageStat
    os.environ["PORT"]="3350"  # isolated diagnostic child only
    sys.path.insert(0,str(ROOT))
    from integrations.google_drive import GoogleDriveClient
    from studio_produce.native_gallery import _cover_jpeg
    drive=GoogleDriveClient()
    token=drive.access_token()
    s=requests.Session()
    s.trust_env=False
    base="https://www.googleapis.com/drive/v3/files/"+DRIVE
    calls=0
    def get(url,*,headers,params,bound,image=False):
        nonlocal calls
        need(calls<3,"call_budget")
        calls+=1
        with s.get(url,params=params,headers=headers,stream=True,timeout=(5,30),allow_redirects=False) as res:
            need(res.status_code==200,"http_"+str(res.status_code))
            need(not image or res.headers.get("Content-Type","").lower().startswith("image/"),"media_type")
            value=bytearray()
            for chunk in res.iter_content(65536):
                need(len(value)+len(chunk)<=bound,"response_bound")
                value.extend(chunk)
            return bytes(value)
    auth={"Authorization":"Bearer "+token}
    meta=json.loads(get(base,headers=auth,params={"fields":"id,name,mimeType,size,trashed,md5Checksum,sha256Checksum,modifiedTime","supportsAllDrives":"true"},bound=32768))
    need(metadata_valid(meta),"drive_metadata_invalid")
    a=get(base,headers=auth,params={"alt":"media","supportsAllDrives":"true"},bound=int(meta["size"]),image=True)
    need(len(a)==int(meta["size"]) and hashlib.md5(a).hexdigest()==meta["md5Checksum"],"drive_bytes_vs_metadata")
    if meta.get("sha256Checksum"):need(sha(a)==meta["sha256Checksum"],"drive_sha_mismatch")
    b=get(CDN,headers={"Accept":"image/*"},params=None,bound=MAX,image=True)
    def dims(raw):
        with Image.open(io.BytesIO(raw)) as img:
            need(img.width>0 and img.height>0 and img.width*img.height<=24_000_000,"image_pixel_budget")
            size=list(img.size); fmt=img.format
            img.verify()
        return {"size":size,"format":fmt}
    ad,bd=dims(a),dims(b)
    proof,na,nb=compare(a,b,_cover_jpeg)
    with Image.open(io.BytesIO(na)) as aa,Image.open(io.BytesIO(nb)) as bb:
        need(aa.size==bb.size==(1080,1350),"normalized_geometry")
        delta=ImageChops.difference(aa.convert("RGB"),bb.convert("RGB"))
        mean=ImageStat.Stat(delta).mean
    proof.update(output=13273,drive=ad,cdn=bd,drive_bytes=len(a),cdn_bytes=len(b),
                 normalized_mean_absolute_rgb=round(sum(mean)/3,4),
                 drive_checksum_verified=True,drive_name_mentions_parent=bool(re.search(r"(?i)(recvueaFScEYKtEoX|C2533)",str(meta.get("name") or ""))),
                 drive_modified=str(meta.get("modifiedTime") or ""),provider_gets=calls,supabase_calls=0,production_writes=0,media_writes=0)
    print("C2533_COVER_PROOF="+json.dumps(proof,separators=(",",":")),flush=True)
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc)
            print("C2533_COVER_STOP="+(reason if re.fullmatch(r"[a-z_0-9]{1,80}",reason) else type(exc).__name__),flush=True)
            sys.exit(1)
