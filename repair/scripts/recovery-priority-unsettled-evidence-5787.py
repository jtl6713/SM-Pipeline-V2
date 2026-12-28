#!/usr/bin/env python3
"""One-time, read-only Cloudflare invocation evidence for two exact #5787 unsettled native slots.
No application/DB/provider request or state mutation; absence is not proof.
Do not return raw messages, URLs, headers, or event payloads.
"""
import json, os, re, sys, unittest
from urllib.error import HTTPError, URLError
from urllib.request import Request, build_opener, HTTPRedirectHandler

WINDOWS={"ideas":29973750,"past_due":29973800}

def time_bounds(slot):
    if slot not in WINDOWS.values():raise ValueError("unexpected_slot")
    return slot*60000,slot*60000+299999
LIMIT=25
MAX_BYTES=262144
SOURCE="chicagoshining-studio-api"
TARGET="studio-recovery-worker"

def eq(key,value):
    return {"key":key,"value":value,"operation":"eq","type":"string"}

def request_body(service,slot):
    start,end=time_bounds(slot)
    if service not in (SOURCE,TARGET):
        raise ValueError("unexpected_service")
    filters=[eq("$metadata.service",service),eq("$metadata.type","cf-worker-event")]
    filters.append(eq("$workers.entrypoint","RecoveryPriorityIntervention") if service==SOURCE else eq("$workers.eventType","scheduled"))
    return {"queryId":"5787-unsettled-slot-"+str(slot)+"-"+("source" if service==SOURCE else "target"),
            "timeframe":{"from":start,"to":end},"view":"events","dry":True,"limit":LIMIT,
            "parameters":{"filterCombination":"and","filters":filters}}

def safe_id(value):
    return value if isinstance(value,str) and re.fullmatch(r"[A-Za-z0-9_-]{1,100}",value) else None

def summarize(payload,service,slot):
    start,end=time_bounds(slot)
    if payload.get("success") is not True:
        return {"service":service,"status":"query_unverified"}
    result=payload.get("result",{})
    events=result.get("events",{})
    rows=events.get("events")
    if not isinstance(rows,list) or len(rows)>LIMIT:
        return {"service":service,"status":"shape_unverified"}
    out=[]
    for row in rows:
        meta,worker=row.get("$metadata",{}),row.get("$workers",{})
        if meta.get("service")!=service or meta.get("type")!="cf-worker-event":
            return {"service":service,"status":"scope_unverified"}
        if service==SOURCE and worker.get("entrypoint")!="RecoveryPriorityIntervention":
            return {"service":service,"status":"scope_unverified"}
        if service==TARGET and worker.get("eventType")!="scheduled":
            return {"service":service,"status":"scope_unverified"}
        event=worker.get("event",{})
        if not isinstance(event,dict): event={}
        method=next((x for x in (event.get("rpcMethod"),event.get("method"),event.get("rpcMethodName"),meta.get("trigger")) if isinstance(x,str) and x in ("runIdeas","runProduction","runPreDue","runPastDue","runFailed")),None)
        time=row.get("timestamp")
        if type(time) is not int or not start<=time<=end:
            return {"service":service,"status":"scope_unverified"}
        outcome=worker.get("outcome")
        version=worker.get("scriptVersion") or {}
        scheduled=event.get("scheduledTime")
        out.append({"timestamp":time,"requestId":safe_id(meta.get("requestId") or worker.get("requestId")),
                    "eventId":safe_id(meta.get("id")),"traceId":safe_id(meta.get("traceId")),
                    "version":safe_id(version.get("id")),"eventType":safe_id(worker.get("eventType")),
                    "outcome":outcome if outcome in ("ok","exception","exceededMemory","exceededCpu","canceled","unknown","scriptNotFound","responseStreamDisconnected") else None,
                    "method":method,"scheduledTime":scheduled if type(scheduled) is int else None,
                    "wallTimeMs":worker.get("wallTimeMs") if type(worker.get("wallTimeMs")) is int else None,
                    "truncated":worker.get("truncated") is True})
    count=events.get("count")
    stat=result.get("run",{}).get("statistics",{})
    return {"service":service,"status":"observed","count":count if type(count) is int else None,
            "returned":len(out),"possibleTruncation":len(out)==LIMIT or (type(count) is int and count>len(out)),
            "bytesRead":stat.get("bytes_read") if type(stat.get("bytes_read")) is int else None,"events":out}

class RejectRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs): return None

def query(service,slot,account,token):
    url="https://api.cloudflare.com/client/v4/accounts/"+account+"/workers/observability/telemetry/query"
    req=Request(url,data=json.dumps(request_body(service,slot)).encode(),headers={"Authorization":"Bearer "+token,"Content-Type":"application/json"},method="POST")
    try:
        with build_opener(RejectRedirect()).open(req,timeout=25) as response:
            data=response.read(MAX_BYTES+1)
        if len(data)>MAX_BYTES:return {"service":service,"status":"response_cap_exceeded"}
        return summarize(json.loads(data),service,slot)
    except HTTPError as exc:return {"service":service,"status":"http_error","httpStatus":exc.code}
    except (URLError,TimeoutError,ValueError,TypeError,KeyError,AttributeError):return {"service":service,"status":"unavailable"}

class Tests(unittest.TestCase):
    def test_request_scope(self):
        for service in (SOURCE,TARGET):
            q=request_body(service,WINDOWS["ideas"])
            self.assertTrue(q["dry"])
            self.assertEqual(q["timeframe"],{"from":1798425000000,"to":1798425299999})
            self.assertEqual(q["limit"],25)
            self.assertIn(eq("$metadata.service",service),q["parameters"]["filters"])
        with self.assertRaises(ValueError):request_body("other",WINDOWS["ideas"])
        with self.assertRaises(ValueError):request_body(SOURCE,0)
        self.assertEqual(time_bounds(WINDOWS["past_due"]),(1798428000000,1798428299999))
        self.assertEqual(request_body(TARGET,WINDOWS["past_due"])["timeframe"],{"from":1798428000000,"to":1798428299999})
    def test_redaction(self):
        start,_=time_bounds(WINDOWS["ideas"])
        row={"timestamp":start+39717,"$metadata":{"service":SOURCE,"type":"cf-worker-event","requestId":"event-1","message":"PRIVATE"},"$workers":{"entrypoint":"RecoveryPriorityIntervention","outcome":"exceededMemory","event":{"rpcMethod":"runIdeas","request":{"headers":{"Authorization":"SECRET"}}}}}
        p={"success":True,"result":{"events":{"count":1,"events":[row]}}}
        result=summarize(p,SOURCE,WINDOWS["ideas"])
        self.assertEqual(result["events"][0]["method"],"runIdeas")
        self.assertEqual(result["events"][0]["outcome"],"exceededMemory")
        self.assertNotIn("PRIVATE",json.dumps(result))
        self.assertNotIn("SECRET",json.dumps(result))
        self.assertEqual(summarize(p,TARGET,WINDOWS["ideas"])["status"],"scope_unverified")
        self.assertEqual(summarize({"success":True,"result":{"events":{"events":[],"count":0}}},SOURCE,WINDOWS["ideas"])["returned"],0)

if __name__=="__main__":
    if sys.argv[1:]==["--self-test"]:
        unittest.main(argv=[sys.argv[0]])
    else:
        account=os.environ["CLOUDFLARE_ACCOUNT_ID"]
        token=os.environ["CLOUDFLARE_API_TOKEN"]
        if not re.fullmatch(r"[a-fA-F0-9]{32}",account) or not token:raise SystemExit("protected_credentials_unavailable")
        result={"schema":1,"operation":"read_only_exact_unsettled_invocation_evidence","supabaseReads":0,"windows":[{"lane":lane,"slot":slot,"observations":[query(service,slot,account,token) for service in (SOURCE,TARGET)]} for lane,slot in WINDOWS.items()]}
        with open("unsettled-invocation-evidence-5787.json","w") as f:json.dump(result,f,sort_keys=True)
        print("UNSETTLED_INVOCATION_EVIDENCE_5787="+json.dumps(result,separators=(",",":")))
        if not all(x["status"]=="observed" for w in result["windows"] for x in w["observations"]):raise SystemExit("invocation_evidence_unavailable")
