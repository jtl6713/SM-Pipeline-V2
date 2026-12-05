"""Read-only provider writer-discovery for the three-key R2 purge.

Discover all direct Worker bindings to the actual upload bucket. Never retrieve
secret values, download media, change a binding, revoke a token or delete data.
A complete Worker inventory alone does NOT exclude direct S3/API credentials,
older deployments, Workers for Platforms namespaces or external consumers.
"""
import hashlib,json,os,re,sys,time
from urllib.parse import quote
from urllib.request import Request,urlopen

UPLOAD="chicagoshining-r2-upload"
MAX_SCRIPTS=120
def require(ok,reason):
    if not ok:raise RuntimeError(reason)
def emit(kind,row):print("R2WRITER3498_"+kind+"="+json.dumps(row,separators=(",",":")),flush=True)

def discover(get):
    result=get("/workers/scripts")
    scripts=result.get("result")
    require(isinstance(scripts,list) and 0<len(scripts)<=MAX_SCRIPTS,"script_scope_unverified")
    names=[r.get("id") for r in scripts]
    require(all(isinstance(n,str) and re.fullmatch(r"[A-Za-z0-9_-]{1,128}",n) for n in names) and len(set(names))==len(names) and UPLOAD in names,"script_identity_unverified")
    info=result.get("result_info") or {}
    if "total_count" in info:require(info["total_count"]==len(names),"script_inventory_incomplete")
    require(not info.get("cursor") and not info.get("is_truncated") and int(info.get("total_pages",1))<=1,"script_inventory_incomplete")
    def settings(name):
        r=get("/workers/scripts/"+quote(name,safe="")+"/settings").get("result")
        require(isinstance(r,dict) and isinstance(r.get("bindings"),list),"binding_settings_unverified")
        # Never serialize settings or secret bindings.
        return r["bindings"]
    b=settings(UPLOAD)
    target=None
    for name in ("PUBLISH_BUCKET","STUDIO_MEDIA","MEDIA_BUCKET","BUCKET"):
        matches=[x.get("bucket_name") for x in b if x.get("type")=="r2_bucket" and x.get("name")==name]
        require(len(matches)<=1,"ambiguous_upload_binding")
        if matches:target=matches[0];break
    require(isinstance(target,str) and re.fullmatch(r"[a-z0-9][a-z0-9-]{1,62}[a-z0-9]",target),"target_binding_unverified")
    direct=[]
    for n in names:
        bindings=b if n==UPLOAD else settings(n)
        matches=[x for x in bindings if x.get("type")=="r2_bucket" and x.get("bucket_name")==target]
        if matches:
            direct.append({"worker":n,"matching_bindings":len(matches),"upload_worker":n==UPLOAD})
    require(any(x["upload_worker"] for x in direct),"upload_binding_missing")
    return {"script_inventory_complete":True,"scripts_examined":len(names),"bucket_identity_sha256":hashlib.sha256(target.encode()).hexdigest(),"direct_binding_workers":direct,"other_direct_binding_workers":sum(not x["upload_worker"] for x in direct),"direct_s3_api_writers_excluded":False,"external_cached_consumers_excluded":False,"prior_deployments_drained":False,"physical_removal":False,"deletion_authority":False,"read_only":True}

def self_test():
    def fixture(p):
        if p=="/workers/scripts":return {"result":[{"id":UPLOAD},{"id":"other"},{"id":"unrelated"}]}
        name=p.split("/")[-2]
        return {"result":{"bindings":[{"type":"r2_bucket","name":"PUBLISH_BUCKET","bucket_name":"target-bucket" if name!= "unrelated" else "separate-bucket"},{"type":"secret_text","name":"TOKEN"}]}}
    r=discover(fixture)
    assert r["scripts_examined"]==3 and r["other_direct_binding_workers"]==1 and not r["deletion_authority"]
    def incomplete(p):
        return {"result":[{"id":UPLOAD}],"result_info":{"total_count":2}} if p=="/workers/scripts" else fixture(p)
    try:discover(incomplete)
    except RuntimeError as e:assert str(e)=="script_inventory_incomplete"
    else:raise AssertionError("partial inventory accepted")
    print("writer discovery synthetic fixtures passed")

def main():
    account=os.environ.get("CLOUDFLARE_ACCOUNT_ID","")
    token=os.environ.get("CLOUDFLARE_API_TOKEN","")
    require(re.fullmatch(r"[a-fA-F0-9]{32}",account) and bool(token),"configuration_unavailable")
    deadline=time.monotonic()+360
    def get(p):
        require(time.monotonic()<deadline,"bounded_runtime")
        req=Request("https://api.cloudflare.com/client/v4/accounts/"+account+p,headers={"Authorization":"Bearer "+token,"Accept":"application/json"},method="GET")
        with urlopen(req,timeout=15) as response:body=response.read(8_000_001)
        require(len(body)<=8_000_000,"response_limit")
        result=json.loads(body)
        require(result.get("success") is True,"provider_readback_unverified")
        return result
    emit("PASS",discover(get))
if __name__=="__main__":
    try:
        if sys.argv[1:]==["--self-test"]:self_test()
        else:main()
    except Exception as e:
        reason=str(e) if isinstance(e,RuntimeError) and re.fullmatch(r"[a-z0-9_]{1,100}",str(e)) else type(e).__name__
        emit("ERROR",{"reason":reason,"deletion_authority":False})
        raise SystemExit(1)
