#!/usr/bin/env python3
"""Exact read-only independent proof of the #6091 Efficiency/Judy natural cron.
No SQL, Drive access, mutation, dispatch, provider deletion or renderer control."""
import json, os, re, sys, time, unittest
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen

SOURCE="chicagoshining-studio-api"
KEY="studio/state/efficiency-agent-6091/"
def integer(v):
    return type(v) is int and v>=0

def verify(e,j,now,minimum):
    if not isinstance(e,dict) or not isinstance(j,dict): return None
    if e.get("schema")!=1 or e.get("owner")!="Efficiency Agent" or e.get("scope")!="renderer_private_temp_evidence" or e.get("deletion_authority") is not False or e.get("historical_release")!="pending_protected_authority": return None
    if j.get("schema")!=1 or j.get("owner")!="Judy" or j.get("subject")!="Efficiency Agent" or j.get("status")!="autonomous_receipt_observed" or j.get("independent_provider_deletion_verified") is not False: return None
    s,f,js,jc=e.get("scheduled_ms"),e.get("finished_ms"),j.get("scheduled_ms"),j.get("checked_ms")
    if not all(map(integer,(s,f,js,jc,now,minimum))): return None
    if not (minimum<=s<=f<=jc<=now and f-s<120000 and js<=jc and jc-js<120000 and now-jc<420000 and j.get("efficiency_scheduled_ms")==s and s//60000%5==1 and js//60000%5==2): return None
    n=e.get("native_status"); physical=e.get("physical_cleanup_verified")
    if not isinstance(n,str) or n!=j.get("native_status") or type(physical) is not bool or j.get("native_physical_cleanup_reported") is not physical: return None
    counts={k:e.get(k) for k in ("examined","released","blocked","files_removed","bytes_removed")}
    if not all(map(integer,counts.values())): return None
    if type(e.get("observed_sweep")) is not bool or (physical and (n!="private_temp_sweep_verified" or not e["observed_sweep"] or counts["files_removed"]<=0)): return None
    return {"autonomous_execution_verified":True,"efficiency_scheduled_ms":s,"judy_checked_ms":jc,
            "native_status":n,"native_physical_cleanup_reported":physical,
            "historical_release_verified":False,"independent_provider_deletion_verified":False,**counts}

class Tests(unittest.TestCase):
    def test_fresh(self):
        s=300000*6000000+60000; e={"schema":1,"owner":"Efficiency Agent","scope":"renderer_private_temp_evidence","deletion_authority":False,"historical_release":"pending_protected_authority","scheduled_ms":s,"finished_ms":s+100,"native_status":"private_temp_idle_no_release_evidence","physical_cleanup_verified":False,"observed_sweep":True,**dict.fromkeys(("examined","released","blocked","files_removed","bytes_removed"),0)}
        j={"schema":1,"owner":"Judy","subject":"Efficiency Agent","status":"autonomous_receipt_observed","independent_provider_deletion_verified":False,"scheduled_ms":s+60000,"checked_ms":s+60100,"efficiency_scheduled_ms":s,"native_status":e["native_status"],"native_physical_cleanup_reported":False}
        self.assertTrue(verify(e,j,s+60200,s)["autonomous_execution_verified"])
        self.assertIsNone(verify(e,j,s+900000,s))
        self.assertIsNone(verify(e,{**j,"efficiency_scheduled_ms":s-60000},s+60200,s))
        self.assertIsNone(verify(e,j,s+60200,s+1))
        self.assertIsNone(verify({**e,"physical_cleanup_verified":True},{**j,"native_physical_cleanup_reported":True},s+60200,s))

def main():
    if os.getenv("GITHUB_REF")!="refs/heads/main" or os.getenv("GITHUB_EVENT_NAME")!="push": raise ValueError("protected_context_required")
    version=os.environ["VERIFIED_SOURCE_VERSION"]; minimum=int(os.environ["VERIFIED_MIN_MS"])
    account=os.environ["CLOUDFLARE_ACCOUNT_ID"]; token=os.environ["CLOUDFLARE_API_TOKEN"]
    if not re.fullmatch(r"[0-9a-f-]{36}",version) or not re.fullmatch(r"[a-f0-9]{32}",account,re.I) or not token: raise ValueError("invalid_release_or_credentials")
    root="https://api.cloudflare.com/client/v4/accounts/"+account
    def get(path,limit,missing=False):
        try:
            with urlopen(Request(root+path,headers={"Authorization":"Bearer "+token},method="GET"),timeout=10) as r:
                b=r.read(limit+1)
                if len(b)>limit: raise ValueError("response_too_large")
                return json.loads(b)
        except HTTPError as ex:
            if missing and ex.code==404: return None
            raise ValueError("cloudflare_read_http_"+str(ex.code)) from None
    def pin():
        ds=get("/workers/scripts/"+SOURCE+"/deployments",65536).get("result",{}).get("deployments",[])
        vs=ds[0].get("versions",[]) if ds else []
        if len(vs)!=1 or vs[0].get("version_id")!=version or vs[0].get("percentage")!=100: raise ValueError("active_version_changed")
    pin()
    raw=get("/workers/scripts/"+SOURCE+"/versions/"+version,1048576)
    bindings=[b for b in raw.get("result",{}).get("resources",{}).get("bindings",[]) if b.get("name")=="STUDIO_MEDIA" and b.get("type")=="r2_bucket"]
    if len(bindings)!=1 or not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,62}",bindings[0].get("bucket_name","")): raise ValueError("media_binding_mismatch")
    prefix="/r2/buckets/"+bindings[0]["bucket_name"]+"/objects/"
    # Wait until the next natural Efficiency :1/Judy :2 cycle after verified
    # deployment completion. No synthetic triggers or repeated SQL.
    now=int(time.time()*1000); next_e=((max(now,minimum)//60000-1)//5+1)*5+1
    target=(next_e+1)*60000+35000
    time.sleep(max(0,(target-now)/1000))
    # A second bounded read only if first pair is missing/stale.
    for attempt in range(2):
        pin()
        e=get(prefix+quote(KEY+"latest.json",safe=""),4096,True)
        j=get(prefix+quote(KEY+"judy.json",safe=""),4096,True)
        report=verify(e,j,int(time.time()*1000),minimum)
        if report:
            pin()
            report["source_version"]=version
            print("EFFICIENCY_6091_READBACK="+json.dumps(report,separators=(",",":")))
            with open("efficiency-agent-readback-6091-result.json","w") as f: json.dump(report,f)
            return
        if attempt==0: time.sleep(60)
    raise ValueError("natural_linked_receipts_not_verified")
if __name__=="__main__":
    if sys.argv[1:]==["--self-test"]: unittest.main(argv=[sys.argv[0]])
    else: main()
