"""Read-only origin check for the exact 20 legacy carousel packages.
No downloads, writes, database queries, approvals, or provider operations.
"""
import os,re,sys,json,importlib.util
from urllib.request import Request,urlopen
from urllib.parse import urlencode,quote
from urllib.error import HTTPError
from pathlib import Path
from datetime import datetime,timezone

SPEC=importlib.util.spec_from_file_location("prior",Path(__file__).with_name("legacy-carousel-r2-metadata-4874.py"))
prior=importlib.util.module_from_spec(SPEC);SPEC.loader.exec_module(prior)
DOMAIN="media.chicagoshining.com"
BUCKET=re.compile(r"[a-z0-9][a-z0-9-]{0,62}")
VERSION=re.compile(r"[a-f0-9-]{36}")

def domain_owner(buckets, domains):
    if not isinstance(buckets,list) or not 1<=len(buckets)<=12 or len(set(buckets))!=len(buckets):return None
    matches=[]
    for name in buckets:
        values=domains.get(name)
        if not isinstance(values,list) or len(values)>20:return None
        for d in values:
            if d.get("domain")==DOMAIN and d.get("enabled") is True and (d.get("status") or {}).get("ownership")=="active":
                matches.append(name)
    return matches[0] if len(matches)==1 else None

def selftest():
    buckets=["studio-media","legacy-media"]
    dom={"studio-media":[],"legacy-media":[{"domain":DOMAIN,"enabled":True,"status":{"ownership":"active"}}]}
    assert domain_owner(buckets,dom)=="legacy-media"
    assert domain_owner(buckets,{**dom,"studio-media":dom["legacy-media"]}) is None
    assert domain_owner(buckets,{"legacy-media":dom["legacy-media"]}) is None
    prior.selftest()
    print("LEGACY_R2_ORIGIN_FIXTURE=PASS")

def main():
    if os.environ.get("GITHUB_REF")!="refs/heads/main" or os.environ.get("GITHUB_EVENT_NAME")!="push":raise ValueError("protected_context_required")
    account=os.environ.get("CLOUDFLARE_ACCOUNT_ID","");token=os.environ.get("CLOUDFLARE_API_TOKEN","")
    if not re.fullmatch(r"[a-f0-9]{32}",account,re.I) or not token:raise ValueError("credentials_unavailable")
    root="https://api.cloudflare.com/client/v4/accounts/"+account
    calls=0
    def get(path,cap=65536):
        nonlocal calls
        calls+=1
        if calls>38:raise ValueError("read_budget")
        try:
            with urlopen(Request(root+path,headers={"Authorization":"Bearer "+token},method="GET"),timeout=15) as r:
                raw=r.read(cap+1)
                if len(raw)>cap:raise ValueError("response_cap")
                d=json.loads(raw)
                if d.get("success") is not True:raise ValueError("api_unverified")
                return d
        except HTTPError as e:raise ValueError("cloudflare_http_"+str(e.code)) from None
    def active():
        d=get("/workers/scripts/"+prior.SOURCE+"/deployments")
        deployments=d.get("result",{}).get("deployments",[])
        v=deployments[0].get("versions",[]) if deployments else []
        if len(v)!=1 or v[0].get("percentage")!=100 or not VERSION.fullmatch(v[0].get("version_id","")):raise ValueError("active_version_unverified")
        return v[0]["version_id"]
    version=active()
    b=get("/workers/scripts/"+prior.SOURCE+"/versions/"+version,1048576)
    bindings=[x for x in b.get("result",{}).get("resources",{}).get("bindings",[]) if x.get("name")=="STUDIO_MEDIA" and x.get("type")=="r2_bucket"]
    if len(bindings)!=1 or not BUCKET.fullmatch(bindings[0].get("bucket_name","")):raise ValueError("binding_unverified")
    bound=bindings[0]["bucket_name"]
    d=get("/r2/buckets?per_page=12")
    rows=d.get("result",{}).get("buckets",[])
    names=[x.get("name") for x in rows]
    if not names or len(names)>12 or any(not BUCKET.fullmatch(str(x or "")) for x in names) or bound not in names or (d.get("result_info") or {}).get("cursor"):raise ValueError("bucket_inventory_incomplete")
    domains={}
    for name in names:
        try:domains[name]=get("/r2/buckets/"+name+"/domains/custom").get("result",{}).get("domains")
        except ValueError:domains[name]=None
    owner=domain_owner(names,domains)
    qa=[x for x in b.get("result",{}).get("resources",{}).get("bindings",[]) if x.get("name")=="QA_RENDER_PREVIEWS" and x.get("type")=="r2_bucket"]
    qa_origin_verified=len(qa)==1 and bool(owner) and qa[0].get("bucket_name")==owner
    # Only the exact independently registered public origin may be examined.
    # Never scan unrelated buckets or treat an absent domain as a known source.
    results=[]
    if owner and os.environ.get("LEGACY_ORIGIN_BINDING_ONLY")!="1":
        for f in prior.PUBLIC:
            prefix="studio/previews/lettered/"+f["record"]+"/"
            try:results.append(prior.compare(f,get("/r2/buckets/"+owner+"/objects?"+urlencode({"prefix":prefix,"per_page":11}),32768)))
            except ValueError as e:results.append({"number":f["number"],"status":str(e)})
    if active()!=version:raise ValueError("active_version_changed")
    report={"observed_at":datetime.now(timezone.utc).isoformat(),"active_source_version":version,"bucket_count":len(names),
       "domain_inventory_complete":all(isinstance(v,list) for v in domains.values()),"public_origin_registered":bool(owner),
       "public_origin_is_worker_binding":owner==bound if owner else None,"public_origin_is_qa_preview_binding":qa_origin_verified,"binding_only":os.environ.get("LEGACY_ORIGIN_BINDING_ONLY")=="1","family_count":len(prior.PUBLIC),
       "families_all_match":sum(x["status"]=="all_match" for x in results),"matched_objects":sum(x.get("matched",0) for x in results),
       "metadata_calls":calls,"supabase_reads":0,"media_downloads":0,"writes":0,
       "results":[{"number":x["number"],"status":x["status"],"matched":x.get("matched",0)} for x in results]}
    print("LEGACY_R2_ORIGIN="+json.dumps(report,separators=(",",":")))

if __name__=="__main__":
    if sys.argv[1:]==["--self-test"]:selftest()
    elif not sys.argv[1:]:main()
    else:raise SystemExit("invalid_scope")
