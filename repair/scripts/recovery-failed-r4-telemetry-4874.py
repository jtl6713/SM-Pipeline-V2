#!/usr/bin/env python3
"""Read-only scoped Cloudflare minute refill receipt query; no app invocation."""
import json, os, re, sys, time, importlib.util
from pathlib import Path
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError
SOURCE="chicagoshining-studio-api";VERSION="c08b4b71-ddac-4446-963c-23d0086d3243";LIMIT=8
MARK="4403 minute render refill"
class RejectRedirect(HTTPRedirectHandler):
    def redirect_request(self,*a,**k):return None
def load_helpers():
    p=Path(__file__).with_name("recovery-failed-r4-admission-observe-4874.py")
    spec=importlib.util.spec_from_file_location("observation",p)
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def event_message(v):
    if isinstance(v,list) and len(v)==2 and v[0]==MARK:
        try:r=json.loads(v[1]) if isinstance(v[1],str) else v[1]
        except ValueError:return None
    elif isinstance(v,str) and v.startswith(MARK+" "):
        if v==MARK+" deferred":return {"reason":"deferred","admitted_count":0}
        try:r=json.loads(v[len(MARK)+1:])
        except ValueError:return None
    else:return None
    if not isinstance(r,dict) or type(r.get("admitted_count")) is not int or not 0<=r["admitted_count"]<=3:return None
    h=load_helpers()
    return {"admitted_count":r["admitted_count"],**{x:h.safe_reason(r.get(x)) for x in ("reason","capacity_reason","refill_stop")}}
def extract(result,start,end):
    ev=result.get("events",{});rows=ev.get("events")
    if not isinstance(rows,list) or len(rows)>LIMIT:raise ValueError("telemetry_shape")
    out=[]
    for row in rows:
        md=row.get("$metadata") or {};w=row.get("$workers") or {};at=row.get("timestamp")
        if md.get("service")!=SOURCE or md.get("type")!="cf-worker-log" or type(at) is not int or not start<=at<=end:
            raise ValueError("telemetry_scope")
        if (w.get("scriptVersion") or {}).get("id")!=VERSION:continue
        p=next((x for x in (event_message(row.get("message")),event_message(md.get("message")),event_message(row.get("logs"))) if x is not None),None)
        if p is not None:out.append({"at":at,**p})
    return {"returned_events":len(rows),"possible_truncation":len(rows)==LIMIT,"receipts":out}
def run():
    token=os.environ["CLOUDFLARE_API_TOKEN"];acc=os.environ["CLOUDFLARE_ACCOUNT_ID"]
    if not token or not re.fullmatch(r"[a-f0-9]{32}",acc,re.I):raise ValueError("credential_unavailable")
    root="https://api.cloudflare.com/client/v4/accounts/"+acc
    def call(path,body=None):
        k={"headers":{"Authorization":"Bearer "+token,"Content-Type":"application/json"},"method":"GET"}
        if body is not None:k.update(data=json.dumps(body).encode(),method="POST")
        with build_opener(RejectRedirect()).open(Request(root+path,**k),timeout=25) as r:raw=r.read(262145)
        if len(raw)>262144:raise ValueError("telemetry_budget")
        x=json.loads(raw)
        if x.get("success") is not True:raise ValueError("telemetry_unverified")
        return x["result"]
    def pin():
        d=call("/workers/scripts/"+SOURCE+"/deployments")
        v=d.get("deployments",[{}])[0].get("versions",[])
        if len(v)!=1 or v[0].get("percentage")!=100 or v[0].get("version_id")!=VERSION:raise ValueError("source_pin_changed")
    pin();end=(int(time.time())//60-1)*60000;start=end-4*60000
    def f(k,v,op="eq"):return {"key":k,"value":v,"operation":op,"type":"string"}
    req={"queryId":"4874-native-r4-refill-exact","timeframe":{"from":start,"to":end},"view":"events","dry":True,"limit":LIMIT,
        "parameters":{"filterCombination":"and","filters":[f("$metadata.service",SOURCE),f("$metadata.type","cf-worker-log"),f("$metadata.message",MARK,"includes")]}}
    try:result=extract(call("/workers/observability/telemetry/query",req),start,end)
    except HTTPError as e:result={"status":"telemetry_http_"+str(e.code)}
    except ValueError:result={"status":"telemetry_shape_unverified"}
    pin()
    out={"source_version":VERSION,"start":start,"end":end,"telemetry":result,"supabase_calls":0,"render_requests":0}
    Path("failed-r4-native-telemetry-4874.json").write_text(json.dumps(out,separators=(",",":")))
    print("FAILED4874_R4_TELEMETRY="+json.dumps(out,separators=(",",":")))
def fixture():
    p=event_message(MARK+' {"admitted_count":0,"reason":"render_capacity_unavailable","capacity_reason":"runner_health_http_403","sensitive":"do not return"}')
    assert p["capacity_reason"]=="runner_health_http_403" and "sensitive" not in p
    e={"events":{"events":[{"timestamp":100,"$metadata":{"service":SOURCE,"type":"cf-worker-log"},"$workers":{"scriptVersion":{"id":VERSION}},"message":[MARK,json.dumps({"admitted_count":1,"reason":"started_head"})]}]}}
    assert extract(e,90,120)["receipts"][0]["admitted_count"]==1
    print("FAILED4874_R4_TELEMETRY_FIXTURE_PASS")
if __name__=="__main__":
    if sys.argv[1:]==["--self-test"]:fixture()
    elif sys.argv[1:]==["--observe"]:run()
    else:raise SystemExit("invalid_arguments")
