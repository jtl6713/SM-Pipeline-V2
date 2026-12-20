#!/usr/bin/env python3
"""Verify naturally settled priority admission receipts via two exact R2 GETs.
No lease mutation, synthetic invocation, provider action, or ephemeral route."""
import json, os, re, sys, time, unittest
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen
from datetime import datetime

SOURCE = "chicagoshining-studio-api"
TARGET = "studio-recovery-worker"
PREFIX = "studio/state/recovery-4874/priority-admission-v1/"
LANES = ("asset_ready_ideas", "stuck_production")

def integer(v):
    return type(v) is int and v >= 0

def receipt(raw, lane, phase, now, min_at):
    owner, epoch = ("agent", 2) if lane == LANES[0] or phase == "both_active" else ("legacy", 1)
    if not isinstance(raw, dict) or raw.get("schema") != 1 or raw.get("owner") != owner or raw.get("epoch") != epoch or "inFlight" not in raw or raw["inFlight"] is not None:
        return None
    r = raw.get("lastReceipt")
    if not isinstance(r, dict) or r.get("owner") != owner or r.get("epoch") != epoch or r.get("outcome") != "returned":
        return None
    slot, at = r.get("slot"), r.get("at")
    if not integer(slot) or slot != raw.get("lastSlot") or not integer(at) or not min_at <= at <= now or now-at >= 600000 or not 0 <= at-slot*60000 < 180000:
        return None
    if owner == "agent" and slot % 5 != 0:
        return None
    n = r.get("native")
    if not isinstance(n, dict):
        return None
    if lane == LANES[0]:
        ks = ("examined", "queued", "errors")
        if n.get("status") != "returned" or not all(integer(n.get(k)) for k in ks) or n["examined"] > 500 or n["queued"] > 3 or n["errors"] != 0 or n["queued"] > n["examined"]:
            return None
    elif owner == "legacy":
        ks = ()
        if n.get("status") != "adapter_returned":
            return None
    else:
        ks = ("scanned", "examined", "attempted", "confirmedPromoted", "deferred", "scopeWithheld")
        if n.get("status") != "adapter_evaluated" or not all(integer(n.get(k)) for k in ks) or n.get("healthDeferred") is not False:
            return None
        if not (n["scanned"] <= 24 and n["examined"] <= n["scanned"] and n["attempted"] <= min(1,n["examined"]) and n["confirmedPromoted"] <= n["attempted"] and n["confirmedPromoted"]+n["deferred"]+n["scopeWithheld"] <= n["examined"]):
            return None
    return {"owner": owner, "epoch": epoch, "slot": slot, "at": at, "native": {"status": n["status"], **{k:n[k] for k in ks}, **({"healthDeferred":False} if lane == LANES[1] and owner == "agent" else {})}}

def safe_status(raw):
    if not isinstance(raw,dict):
        return {"state":"unavailable"}
    r = raw.get("lastReceipt") if isinstance(raw.get("lastReceipt"),dict) else {}
    n = r.get("native") if isinstance(r.get("native"),dict) else {}
    flight = raw.get("inFlight") if isinstance(raw.get("inFlight"),dict) else {}
    current = ("inFlight" in raw and raw["inFlight"] is None and
               r.get("owner") in ("agent","legacy") and r["owner"] == raw.get("owner") and
               all(integer(r.get(k)) and integer(raw.get(field)) and r[k] == raw[field]
                   for k,field in (("slot","lastSlot"),("epoch","epoch"))))
    status = n.get("status") if current else None
    return {"owner":raw.get("owner") if raw.get("owner") in ("agent","legacy") else None,
            "epoch":raw.get("epoch") if integer(raw.get("epoch")) else None,
            "inFlight":raw.get("inFlight") is not None,
            "lastSlot":raw.get("lastSlot") if integer(raw.get("lastSlot")) else None,
            "inFlightSlot":flight.get("slot") if integer(flight.get("slot")) else None,
            "startedAt":flight.get("startedAt") if integer(flight.get("startedAt")) else None,
            "receiptSlot":r.get("slot") if integer(r.get("slot")) else None,
            "receiptEpoch":r.get("epoch") if integer(r.get("epoch")) else None,
            "receiptOwner":r.get("owner") if r.get("owner") in ("agent","legacy") else None,
            "receiptOutcome":r.get("outcome") if r.get("outcome") in ("returned","blocked_before_execution") else None,
            "receiptMatchesSettledSlot":current,
            "nativeStatus":status if status in ("busy","unavailable","scope_or_health_unverified","unverified","returned","adapter_returned","adapter_evaluated","scan_unavailable","not_executed") else "unknown"}

class Tests(unittest.TestCase):
    def row(self, lane, slot=29959000, phase="ideas_active"):
        owner, epoch = ("agent",2) if lane == LANES[0] or phase=="both_active" else ("legacy",1)
        native = {"status":"returned","examined":2,"queued":0,"errors":0} if lane==LANES[0] else {"status":"adapter_returned"} if owner=="legacy" else {"status":"adapter_evaluated","scanned":3,"examined":3,"attempted":1,"confirmedPromoted":0,"deferred":1,"scopeWithheld":0,"healthDeferred":False}
        return {"schema":1,"owner":owner,"epoch":epoch,"lastSlot":slot,"inFlight":None,"lastReceipt":{"owner":owner,"epoch":epoch,"slot":slot,"at":slot*60000+15000,"outcome":"returned","native":native,"token":"private"}}
    def test_receipts(self):
        for phase in ("ideas_active","both_active"):
            for lane in LANES:
                raw=self.row(lane,phase=phase)
                at=raw["lastReceipt"]["at"]
                out=receipt(raw,lane,phase,at+1,at-1)
                self.assertIsNotNone(out)
                self.assertNotIn("private",json.dumps(out))
                self.assertIsNone(receipt(raw,lane,phase,at+600000,at-1))
                self.assertIsNone(receipt(raw,lane,phase,at+1,at+1))
                raw["inFlight"]={"token":"secret"}
                self.assertIsNone(receipt(raw,lane,phase,at+1,at-1))
                self.assertNotIn("secret",json.dumps(safe_status(raw)))
    def test_previous_receipt_cannot_explain_new_claim(self):
        raw=self.row(LANES[1])
        raw["lastSlot"]+=1
        raw["inFlight"]={"slot":raw["lastSlot"],"startedAt":123,"token":"secret"}
        out=safe_status(raw)
        self.assertEqual(out["receiptSlot"],out["inFlightSlot"]-1)
        self.assertEqual(out["startedAt"],123)
        self.assertEqual(out["nativeStatus"],"unknown")
        self.assertFalse(out["receiptMatchesSettledSlot"])
        self.assertNotIn("secret",json.dumps(out))
        self.assertNotIn("private",json.dumps(out))
        raw["inFlight"]=None
        self.assertEqual(safe_status(raw)["nativeStatus"],"unknown")
        raw["lastSlot"]-=1
        self.assertEqual(safe_status(raw)["nativeStatus"],"adapter_returned")
        for key,value in (("epoch",2),("owner","agent"),("slot",True)):
            stale=dict(raw,lastReceipt=dict(raw["lastReceipt"],**{key:value}))
            self.assertFalse(safe_status(stale)["receiptMatchesSettledSlot"])
    def test_busy_no_proof(self):
        raw=self.row(LANES[0]);at=raw["lastReceipt"]["at"]
        raw["lastReceipt"]["native"]={"status":"busy"}
        self.assertIsNone(receipt(raw,LANES[0],"ideas_active",at+1,at-1))
        self.assertEqual(safe_status(raw)["nativeStatus"],"busy")
    def test_prod_scan_unavailable_and_health_deferred(self):
        raw=self.row(LANES[1],phase="both_active");at=raw["lastReceipt"]["at"]
        raw["lastReceipt"]["native"]["healthDeferred"]=True
        self.assertIsNone(receipt(raw,LANES[1],"both_active",at+1,at-1))
        raw["lastReceipt"]["native"]={"status":"adapter_returned"}
        self.assertIsNone(receipt(raw,LANES[1],"both_active",at+1,at-1))

# One-time incident read, restricted to this release and the exact 33
# existing-media Ideas that did not have a Promoted request at diagnosis.
BATCH = {
    "2770": "reccUQ36v88RftELI",
    "2771": "recaLiomwDRC2CUhu",
    "2773": "recxPOuwFm28ZORpr",
    "2774": "recJ3vWAgY3lszW8e",
    "2775": "recoBWt2o8xyKE2mS",
    "2776": "recfmrWSYLHq3jAwZ",
    "2777": "recx81YRl0uEx2uMX",
    "2778": "recHexkEy3CGiU8f6",
    "2779": "recMQaDvhT3aRwdrO",
    "2782": "recERLXbZQWLS1NPv",
    "2787": "recQZfVolvcTBDf9K",
    "2789": "recMS469ckVds9JMa",
    "2790": "recjYXE5z02bNNjxw",
    "2792": "recj8gKeqBLhJZ2v2",
    "2794": "recnWmPeJG9nIE5nG",
    "2795": "recQTKphsS2iWFyZr",
    "2797": "recdcRdiCZscscxrU",
    "2798": "recZhDBLozxSM3HlS",
    "2800": "recbEwC9KhJAGptb6",
    "2801": "recsRD8KkPIw3R7tO",
    "2803": "recDtBao1IrwUhefb",
    "2804": "recfhAgPxOKJzkkzI",
    "2805": "recTsTfPk88hB6Y8z",
    "2806": "recdt8DCLLH6VdNVu",
    "2808": "recWOW615czMWTaMx",
    "2810": "reclWRgrGRtczbdia",
    "2811": "recbko4YomKWr2v3H",
    "2812": "recc6XfoJqcU4Y89W",
    "2813": "recxZ33qRrlO8khEs",
    "2814": "rec2MJ6CMWICqWkV2",
    "2815": "recZh0wqW7FihJ0QX",
    "2816": "rec2MDxRRzWgTllr7",
    "2817": "recb498kx8rAKPIco"
}

def batch_status(raw, expected):
    if not isinstance(raw,dict) or raw.get("idea_id") != expected:
        return {"state":"unverified"}
    out = {}
    for k in ("status","stage","pressure_reason","last_admission_denial","completed_reason"):
        value = raw.get(k)
        if isinstance(value,str) and re.fullmatch(r"[a-z_]{1,64}",value):
            out[k] = value
    for k in ("attempts","pressure_global","pressure_profile","next_attempt_ms","lease_expires_ms"):
        if integer(raw.get(k)):
            out[k] = raw[k]
    return out

class BatchTests(unittest.TestCase):
    def test_exact_non_sensitive(self):
        self.assertEqual(len(set(BATCH.values())),33)
        self.assertTrue(all(re.fullmatch(r"rec[A-Za-z0-9]{14}",v) for v in BATCH.values()))
        raw={"idea_id":"x","owner":"private","status":"queued","last_error":"private","stage":"untrusted!","attempts":3}
        self.assertEqual(batch_status(raw,"x"),{"status":"queued","attempts":3})
        self.assertEqual(batch_status(raw,"y"),{"state":"unverified"})

def main():
    if os.environ.get("GITHUB_REF")!="refs/heads/main" or os.environ.get("GITHUB_EVENT_NAME")!="push":
        raise ValueError("protected_context_required")
    m=json.load(open("deploy/recovery-priority-native-readback-4874.json",encoding="utf-8"))
    if m.get("schema")!=1 or m.get("operation")!="verify_native_priority_receipts_only" or m.get("phase") not in ("ideas_active","both_active") or m.get("required_cycles") not in (1,2):
        raise ValueError("invalid_marker")
    phase=m["phase"]; expected_source=m["expected_source_version"]; expected_target=m["expected_worker_version"]
    min_at=int(datetime.fromisoformat(m["source_min_observed_at"].replace("Z","+00:00")).timestamp()*1000)
    min_slot=m["previous_idea_slot"]
    if not integer(min_slot) or not all(re.fullmatch(r"[a-f0-9-]{36}",v) for v in (expected_source,expected_target)):
        raise ValueError("invalid_pin")
    account=os.environ["CLOUDFLARE_ACCOUNT_ID"]; token=os.environ["CLOUDFLARE_API_TOKEN"]
    if not re.fullmatch(r"[a-f0-9]{32}",account,re.I) or not token:
        raise ValueError("credential_unavailable")
    root="https://api.cloudflare.com/client/v4/accounts/"+account
    def get(path,read_limit=65536):
        try:
            with urlopen(Request(root+path,headers={"Authorization":"Bearer "+token},method="GET"),timeout=15) as resp:
                data=resp.read(read_limit+1)
                if len(data)>read_limit: raise ValueError("response_too_large")
                return json.loads(data)
        except HTTPError as e: raise ValueError("cloudflare_read_http_"+str(e.code)) from None
    def pin(script,expected):
        raw=get("/workers/scripts/"+script+"/deployments")
        ds=raw.get("result",{}).get("deployments",[])
        vs=ds[0].get("versions",[]) if ds else []
        if len(vs)!=1 or vs[0].get("percentage")!=100 or vs[0].get("version_id")!=expected:
            raise ValueError("active_version_mismatch")
    def pins():
        pin(SOURCE,expected_source);pin(TARGET,expected_target)
    def now_ms(): return int(time.time()*1000)
    pins()
    raw=get("/workers/scripts/"+SOURCE+"/versions/"+expected_source,1048576)
    bs=raw.get("result",{}).get("resources",{}).get("bindings",[])
    bs=[b for b in bs if b.get("name")=="STUDIO_MEDIA" and b.get("type")=="r2_bucket"]
    if len(bs)!=1 or not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,62}",bs[0].get("bucket_name","")):
        raise ValueError("media_binding_mismatch")
    prefix="/r2/buckets/"+bs[0]["bucket_name"]+"/objects/"
    if m["source_release_run"] == "50642305842":
        batch = {}
        for number, key in BATCH.items():
            try:
                job=get(prefix+quote("studio/state/ready-production/v1/jobs/"+key+".json",safe=""),16384)
                batch[number]=batch_status(job,key)
            except ValueError as e:
                if str(e)!="cloudflare_read_http_404":
                    raise
                batch[number]={"state":"missing"}
        pins()
        print("BATCH_4874="+json.dumps(batch,separators=(",",":")),flush=True)
    end=now_ms()+720000
    observations=[];last_slot=min_slot;cycles=[]
    while now_ms()<end:
        pins()
        raw={lane:get(prefix+quote(PREFIX+lane+".json",safe="")) for lane in LANES}
        at=now_ms();pins()
        good={lane:receipt(raw[lane],lane,phase,at,min_at) for lane in LANES}
        row={"observedAt":at,"lanes":{lane:safe_status(raw[lane]) for lane in LANES}}
        if all(good.values()) and good[LANES[0]]["slot"]>last_slot and (phase!="both_active" or good[LANES[1]]["slot"]==good[LANES[0]]["slot"]):
            slot=good[LANES[0]]["slot"]
            if cycles and slot!=last_slot+5: cycles=[]
            cycles.append({"observedAt":at,"receipts":good});last_slot=slot
            row["verifiedCycle"]=cycles[-1]
        observations.append(row)
        print(json.dumps(row,separators=(",",":")),flush=True)
        verified=len(cycles)>=m["required_cycles"]
        with open("recovery-priority-native-readback-4874.json","w",encoding="utf-8") as out:
            json.dump({"schema":1,"status":"verified" if verified else "awaiting_native_receipts","sourceVersion":expected_source,"targetVersion":expected_target,"phase":phase,"cycles":cycles,"observations":observations},out,indent=2)
        if verified: return
        time.sleep(15)
    raise ValueError("fresh_distinct_native_receipts_unverified")

if __name__=="__main__":
    if sys.argv[1:]==["--self-test"]:
        unittest.main(argv=[sys.argv[0]])
    else:
        try: main()
        except Exception as e:
            msg=str(e)
            print(msg if re.fullmatch(r"[a-z][a-z0-9_]{0,79}",msg) else "native_readback_unavailable",file=sys.stderr)
            sys.exit(1)
