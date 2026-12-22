#!/usr/bin/env python3
"""Exact read-only target denial evidence; no application/DB/provider calls."""
import json, os, re, sys, unittest
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError, URLError

SOURCE="chicagoshining-studio-api"
TARGET="studio-recovery-worker"
SOURCE_VERSION="7f423c11-5d2f-4c70-9514-be583ab61c99"
TARGET_VERSION="79a3b01b-09fb-46bb-8952-2471e736083e"
SLOT=29965655
START=SLOT*60000
END=START+119999
LIMIT=8
ALLOWED={"unavailable","ownership_uninitialized","stale_release","policy_conflict","transition_invalid","draining","contended","ownership_transferred","not_owner","unsettled","duplicate_or_stale_slot","claim_unverified","claim_unavailable","execution_unconfirmed","settlement_unconfirmed","returned","blocked_before_execution","binding_unavailable","unconfirmed"}
LANES=("past_due","asset_ready_ideas","stuck_production")
FLAG="STUDIO_PREDUE_READINESS_DISABLED"

class RejectRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs): return None

def eq(k,v):return {"key":k,"value":v,"operation":"eq","type":"string"}
def request_body():
    return {"queryId":"4874-predue-transfer-slot-29965655","timeframe":{"from":START,"to":END},
            "view":"events","dry":True,"limit":LIMIT,
            "parameters":{"filterCombination":"and","filters":[eq("$metadata.service",TARGET),eq("$metadata.type","cf-worker-log")]}}

def request(root,token,path,body=None,cap=524288):
    args={"headers":{"Authorization":"Bearer "+token,"Content-Type":"application/json"}}
    if body is not None:args.update(data=json.dumps(body).encode(),method="POST")
    with build_opener(RejectRedirect()).open(Request(root+path,**args),timeout=25) as response:
        data=response.read(cap+1)
    if len(data)>cap:raise ValueError("response_cap_exceeded")
    obj=json.loads(data)
    if obj.get("success") is not True:raise ValueError("cloudflare_unverified")
    return obj["result"]

def flag(bindings):
    bs=[x for x in bindings if x.get("name")==FLAG]
    if not bs:return "absent"
    if len(bs)!=1 or bs[0].get("type")!="plain_text":return "unverified"
    return "true" if bs[0].get("text")=="true" else "false" if bs[0].get("text")=="false" else "other"

def parse_message(value):
    if isinstance(value,list) and len(value)==2 and value[0]=="RECOVERY_SHADOW_4874":value="RECOVERY_SHADOW_4874 "+str(value[1])
    if not isinstance(value,str) or not value.startswith("RECOVERY_SHADOW_4874 ") or len(value)>65536:return None
    try:p=json.loads(value[len("RECOVERY_SHADOW_4874 "):])
    except (ValueError,TypeError):return None
    if not isinstance(p,dict) or not isinstance(p.get("interventions"),dict):return None
    return p

def log_summary(result):
    events=result.get("events",{})
    rows=events.get("events")
    if not isinstance(rows,list) or len(rows)>LIMIT:raise ValueError("target_log_shape_unverified")
    out=[]
    for row in rows:
        meta,worker=row.get("$metadata",{}),row.get("$workers",{})
        at=row.get("timestamp")
        if meta.get("service")!=TARGET or meta.get("type")!="cf-worker-log" or type(at) is not int or not START<=at<=END:
            raise ValueError("target_log_scope_unverified")
        version=(worker.get("scriptVersion") or {}).get("id")
        if version!=TARGET_VERSION:continue
        p=next((x for x in [parse_message(row.get("message")),parse_message(meta.get("message")),parse_message(row.get("logs"))] if x is not None),None)
        if p is None:continue
        ints={}
        for lane in LANES:
            v=p["interventions"].get(lane)
            if isinstance(v,dict) and v.get("status") in ALLOWED and type(v.get("startedAt")) is int and START<=v["startedAt"]<=END:
                ints[lane]={"status":v["status"],"owner":v.get("owner") if v.get("owner") in ("legacy","agent") else None,
                    "epoch":v.get("epoch") if v.get("epoch") in (1,2) else None,"startedAt":v["startedAt"],
                    "readinessRepaired":v.get("readinessRepaired") is True}
        out.append({"at":at,"interventions":ints})
    count=events.get("count")
    return {"matchedSanitizedReports":len(out),"returnedEvents":len(rows),"possibleTruncation":len(rows)==LIMIT or (type(count) is int and count>len(rows)),"reports":out}

def pin(root,token,script,version):
    d=request(root,token,"/workers/scripts/"+script+"/deployments")
    v=d.get("deployments",[{}])[0].get("versions")
    if not isinstance(v,list) or len(v)!=1 or v[0].get("version_id")!=version or v[0].get("percentage")!=100:raise ValueError("version_pin_mismatch")

class Tests(unittest.TestCase):
    def test_flag(self):
        self.assertEqual(flag([{"name":FLAG,"type":"plain_text","text":"true"}]),"true")
        self.assertEqual(flag([{"name":FLAG,"type":"secret_text","text":"PRIVATE"}]),"unverified")
        self.assertEqual(flag([]),"absent")
    def test_sanitized(self):
        p={"private":"secret","interventions":{"past_due":{"status":"unavailable","startedAt":START+20,"secret":"private"}}}
        row={"timestamp":START+1000,"$metadata":{"service":TARGET,"type":"cf-worker-log"},"$workers":{"scriptVersion":{"id":TARGET_VERSION}},"message":"RECOVERY_SHADOW_4874 "+json.dumps(p)}
        out=log_summary({"events":{"events":[row],"count":1}})
        self.assertEqual(out["reports"][0]["interventions"]["past_due"]["status"],"unavailable")
        self.assertNotIn("private",json.dumps(out))
        self.assertNotIn("secret",json.dumps(out))
        self.assertEqual(request_body()["timeframe"],{"from":1797939300000,"to":1797939419999})
        self.assertTrue(request_body()["dry"])

if __name__=="__main__":
    if sys.argv[1:]==["--self-test"]:unittest.main(argv=[sys.argv[0]])
    else:
        if os.environ.get("GITHUB_REF")!="refs/heads/main" or os.environ.get("GITHUB_EVENT_NAME")!="push":raise SystemExit("protected_context_required")
        account=os.environ["CLOUDFLARE_ACCOUNT_ID"];token=os.environ["CLOUDFLARE_API_TOKEN"]
        if not re.fullmatch(r"[a-fA-F0-9]{32}",account) or not token:raise SystemExit("protected_credentials_unavailable")
        root="https://api.cloudflare.com/client/v4/accounts/"+account
        pin(root,token,SOURCE,SOURCE_VERSION);pin(root,token,TARGET,TARGET_VERSION)
        source=request(root,token,"/workers/scripts/"+SOURCE+"/versions/"+SOURCE_VERSION,cap=1048576)
        state=flag(source.get("resources",{}).get("bindings",[]))
        try:
            result=log_summary(request(root,token,"/workers/observability/telemetry/query",request_body(),cap=262144))
        except (HTTPError,URLError,TimeoutError,ValueError,KeyError,TypeError,AttributeError):
            result={"status":"target_log_unverified"}
        pin(root,token,SOURCE,SOURCE_VERSION);pin(root,token,TARGET,TARGET_VERSION)
        out={"schema":1,"supabaseReads":0,"slot":SLOT,"sourceVersion":SOURCE_VERSION,"targetVersion":TARGET_VERSION,
             "sourceReadinessDisableFlag":state,"targetLog":result}
        with open("predue-transfer-denial-4874.json","w") as f:json.dump(out,f,sort_keys=True)
        print("PREDUE_TRANSFER_DENIAL_4874="+json.dumps(out,separators=(",",":")))
