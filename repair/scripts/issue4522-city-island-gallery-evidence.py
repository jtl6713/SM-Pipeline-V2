"""Read-only protected evidence for the original City Island photo set.
No admission, fanout, database writes, media writes, approval or publishing.
"""
import hashlib, io, json, os, re, sqlite3, sys
from pathlib import Path
from urllib.parse import urlsplit

RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
REQUEST="recJ0BBYDZLaHt6G0"
JOB="spj-ab503b18e497"
OUTPUTS={"recoo8bWtLko8elOf":(11909,1080,1350),"rec4wxLKQ0VtZjAo5":(12002,1080,1350),"rec9OpzooM8plOWAg":(12004,1080,1920)}
SOURCES=["e8f77b9c00c8414081","ec80efc6234c439594","ce114157d13e496daa","3ce788bca777474fae","04e53f56ab2c4cd3a8","941fc65dcabb4d2c99","48e59366f37f48e49e","70efaebe4690496fbd"]
MAX_BYTES=20*1024*1024
def need(ok,reason):
    if not ok: raise RuntimeError(reason)
def safe_url(url):
    p=urlsplit(str(url))
    return p.scheme=="https" and p.netloc=="media.chicagoshining.com" and p.path.startswith("/studio/previews/") and ".." not in p.path and not p.query and not p.fragment
def parse(value):
    return json.loads(value) if isinstance(value,str) else value
def clips_of(fields):
    selected=parse(fields.get("Selected_Assets_JSON"))
    need(isinstance(selected,dict),"selection_absent")
    clips=selected.get("selected_clips")
    need(isinstance(clips,list) and len(clips)==8,"selection_count")
    need([int(c.get("order",0)) for c in clips]==list(range(1,9)),"selection_order")
    need(selected.get("authority")=="studio_owner_uploaded_exact_source" and selected.get("production_request_record_id")==REQUEST,"selection_authority")
    need([c.get("source_asset_id") for c in clips]==SOURCES and all(c.get("media_kind")=="photo" for c in clips),"source_identity")
    urls=[c.get("url") or c.get("src") for c in clips]
    need(all(safe_url(u) for u in urls) and len(set(urls))==8,"selection_url")
    return clips,urls
def selftest():
    clips=[{"order":i,"source_asset_id":SOURCES[i-1],"media_kind":"photo","url":f"https://media.chicagoshining.com/studio/previews/a/{i}.jpg"} for i in range(1,9)]
    def fixture(cs):return {"Selected_Assets_JSON":{"authority":"studio_owner_uploaded_exact_source","production_request_record_id":REQUEST,"selected_clips":cs}}
    assert len(clips_of(fixture(clips))[1])==8
    for bad in (clips[:-1],list(reversed(clips)),[dict(c,url="https://other.example/a.jpg") for c in clips]):
        try:clips_of(fixture(bad))
        except RuntimeError:pass
        else:raise AssertionError("invalid selection accepted")
    print("CITY_ISLAND_FIXTURE=PASS")
def main():
    import requests
    from dotenv import load_dotenv
    from PIL import Image
    need((RUNNER/".env").is_file(),"runner_env_missing")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False);os.environ["PORT"]="3350"
    need(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    from config import PIPELINE_RUNNER_CODE_VERSION
    from airtable.client import AirtableClient
    from studio_produce import workload_governor as g
    from studio_produce.context import load_request,load_parent,load_outputs,read_job
    from studio_produce.constants import PLATFORM_OUTPUTS_TABLE
    from supabase_pipeline import studio_write_source
    client=AirtableClient();need(studio_write_source(client._settings)=="supabase","canonical_authority")
    with requests.Session() as session:
        session.trust_env=False
        headers={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
        def local_get(path):
            res=session.get("http://127.0.0.1:3350"+path,headers=headers,timeout=25,allow_redirects=False)
            res.raise_for_status();return res.json()
        h=local_get("/health");w=local_get("/admin/workload")
        need(h.get("version")==PIPELINE_RUNNER_CODE_VERSION and h.get("ok") is True and h.get("studio_write_source")=="supabase" and h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True and h.get("airtable_activity",{}).get("any_activity") is False and w.get("coordination_store_id")==g.coordination_store_id(),"live_authority")
        path=g.database_path();need(path.is_file(),"coordination_store_missing")
        with sqlite3.connect(path.resolve().as_uri()+"?mode=ro",uri=True,timeout=5) as db:
            row=db.execute("SELECT state,token,lease_until,consecutive_yields FROM producer_jobs WHERE request_id=?",(REQUEST,)).fetchone()
        req=load_request(client,REQUEST);job=read_job(req);parent=load_parent(client,req)
        need(job.get("job_id")==JOB and parent and parent.get("id")=="recAXUfUCbt9VWvhp","original_identity_changed")
        rows=load_outputs(client,REQUEST,parent)
        need({x.get("id") for x in rows}==set(OUTPUTS),"family_changed")
        report={"state":str(row[0]) if row else "absent","claimed":bool(row and row[1]),"lease_present":bool(row and row[2] is not None),"yields":int(row[3] or 0) if row else 0,"checkpoint":str(job.get("step")),"route":str(job.get("route")),"fence":str(w.get("exact_preparation_wait_reason") or "none"),"media":[]}
        cache={}
        for oid,(num,width,height) in OUTPUTS.items():
            f=client.get_record(PLATFORM_OUTPUTS_TABLE,oid)["fields"]
            clips,urls=clips_of(f)
            checks=[]
            for u in urls:
                if u not in cache:
                    with session.get(u,stream=True,timeout=(15,30),allow_redirects=False) as response:
                        response.raise_for_status()
                        need(response.status_code==200,"media_http")
                        data=bytearray()
                        for chunk in response.iter_content(65536):
                            data.extend(chunk);need(len(data)<=MAX_BYTES,"media_too_large")
                    with Image.open(io.BytesIO(data)) as im:
                        im.load();dimensions=im.size;fmt=im.format
                    cache[u]=(dimensions,fmt,hashlib.sha256(data).hexdigest())
                checks.append(cache[u])
            report["media"].append({"number":num,"decoded":len(checks),"distinct_bytes":len({x[2] for x in checks}),"geometry_matches":sum(x[0]==(width,height) for x in checks),"jpeg_or_png":sum(x[1] in ("JPEG","PNG") for x in checks),"lettered":sum(c.get("lettered") is True for c in clips),"watermarked":sum(c.get("watermarked") is True for c in clips)})
        print("CITY_ISLAND_EVIDENCE="+json.dumps(report,separators=(",",":")),flush=True)
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z0-9_]+",str(exc)) else type(exc).__name__
            print("CITY_ISLAND_BLOCKED="+reason,flush=True);sys.exit(1)
