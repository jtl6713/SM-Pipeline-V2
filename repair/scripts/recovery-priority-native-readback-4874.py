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

def restricted_production(raw):
    """Only the exact #5263 interrupted legacy slot can remain quarantined."""
    if not isinstance(raw,dict) or raw.get("schema") != 2:
        return False
    q = raw.get("quarantine")
    if not isinstance(q,dict) or q.get("event") != "01MA390B5Q000000000000009K":
        return False
    original = q.get("original")
    if not isinstance(original,dict) or "quarantine" in original or original.get("schema") != 1:
        return False
    flight, prior = original.get("inFlight"), original.get("lastReceipt")
    return (isinstance(flight,dict) and isinstance(prior,dict)
            and all(x.get("owner") == "legacy" and integer(x.get("epoch")) and x["epoch"] == 1
                    for x in (original,flight,prior))
            and integer(raw.get("epoch")) and (raw.get("owner"),raw["epoch"]) in (("legacy",1),("agent",2))
            and original.get("lastSlot") == flight.get("slot") == 29959231
            and flight.get("startedAt") == 1797553911578
            and isinstance(flight.get("token"),str) and bool(flight["token"])
            and prior.get("slot") == 29959226 and integer(prior.get("at"))
            and prior.get("outcome") == "returned" and isinstance(prior.get("native"),dict)
            and prior["native"].get("status") == "adapter_returned"
            and integer(raw.get("lastSlot")) and raw["lastSlot"] > 29959231)


def receipt(raw, lane, phase, now, min_at):
    owner, epoch = ("agent", 2) if lane == LANES[0] or phase == "both_active" else ("legacy", 1)
    restricted = lane == LANES[1] and restricted_production(raw)
    if not restricted and (not isinstance(raw,dict) or raw.get("schema") != 1 or "quarantine" in raw):
        return None
    if raw.get("owner") != owner or raw.get("epoch") != epoch or "inFlight" not in raw or raw["inFlight"] is not None:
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
    return {**({"quarantinedSlot":29959231} if restricted else {}), "owner": owner, "epoch": epoch, "slot": slot, "at": at, "native": {"status": n["status"], **{k:n[k] for k in ks}, **({"healthDeferred":False} if lane == LANES[1] and owner == "agent" else {})}}

def advance_cycle(cycles, good, at):
    if "quarantinedSlot" in good[LANES[1]] and good[LANES[1]]["slot"] != good[LANES[0]]["slot"]+(0 if good[LANES[1]].get("owner")=="agent" else 1):
        return False
    if cycles:
        previous=cycles[-1]["receipts"]
        if any(good[lane]["slot"] <= previous[lane]["slot"] for lane in LANES):
            return False
        if (any(good[lane]["slot"] != previous[lane]["slot"]+5 for lane in LANES)
                or good[LANES[1]].get("quarantinedSlot") != previous[LANES[1]].get("quarantinedSlot")):
            cycles.clear()
    cycles.append({"observedAt":at,"receipts":good})
    return True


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
            "nativeStatus":status if status in ("legacy_checked","no_verified_repair","readiness_repaired","busy","unavailable","scope_or_health_unverified","unverified","returned","adapter_returned","adapter_evaluated","scan_unavailable","not_executed") else "unknown"}

class Tests(unittest.TestCase):
    def row(self, lane, slot=29959000, phase="ideas_active"):
        owner, epoch = ("agent",2) if lane == LANES[0] or phase=="both_active" else ("legacy",1)
        native = {"status":"returned","examined":2,"queued":0,"errors":0} if lane==LANES[0] else {"status":"adapter_returned"} if owner=="legacy" else {"status":"adapter_evaluated","scanned":3,"examined":3,"attempted":1,"confirmedPromoted":0,"deferred":1,"scopeWithheld":0,"healthDeferred":False}
        return {"schema":1,"owner":owner,"epoch":epoch,"lastSlot":slot,"inFlight":None,"lastReceipt":{"owner":owner,"epoch":epoch,"slot":slot,"at":slot*60000+15000,"outcome":"returned","native":native,"token":"private"}}
    def test_restricted_legacy_cycles_only(self):
        original = self.row(LANES[1],29959226)
        original.update(lastSlot=29959231,inFlight=dict(slot=29959231,owner="legacy",epoch=1,
                        token="sensitive",startedAt=1797553911578))
        raw = self.row(LANES[1],29963066)
        raw.update(schema=2,quarantine=dict(event="01MA390B5Q000000000000009K",original=original))
        now = raw["lastReceipt"]["at"]
        def check(row, lane=LANES[1], phase="ideas_active"):
            return receipt(row,lane,phase,now,now-1000)
        result=check(raw)
        self.assertEqual(result["quarantinedSlot"],29959231)
        self.assertNotIn("sensitive",json.dumps(result))
        self.assertIsNone(check(raw,LANES[0]))
        self.assertIsNone(check(raw,phase="both_active"))
        active=self.row(LANES[1],29963070,phase="both_active")
        active.update(schema=2,quarantine=raw["quarantine"])
        stamp=active["lastReceipt"]["at"]
        verified=receipt(active,LANES[1],"both_active",stamp,stamp-1)
        self.assertEqual(verified["quarantinedSlot"],29959231)
        self.assertTrue(advance_cycle([],{LANES[0]:{"slot":29963070},LANES[1]:verified},stamp))
        self.assertIsNone(receipt(active,LANES[1],"ideas_active",stamp,stamp-1))
        for patch in (dict(schema=1),dict(inFlight={"slot":29963066}),dict(lastSlot=29963067),
                      dict(quarantine={}),dict(owner="agent"),dict(epoch=2)):
            self.assertIsNone(check({**raw,**patch}))
        for path in ("event","original.lastSlot","original.inFlight.token","original.inFlight.startedAt",
                     "original.lastReceipt.native.status","original.lastReceipt.slot"):
            bad=json.loads(json.dumps(raw))
            obj=bad["quarantine"]
            *keys,key=path.split(".")
            for k in keys:
                obj=obj[k]
            del obj[key]
            self.assertIsNone(check(bad),path)

    def test_both_lanes_must_advance(self):
        cycles=[]
        def add(a,b,restricted=True):
            return advance_cycle(cycles,{LANES[0]:{"slot":a},LANES[1]:{"slot":b,
                **({"quarantinedSlot":29959231} if restricted else {})}},123)
        self.assertFalse(add(10,6))
        self.assertTrue(add(10,11))
        self.assertFalse(add(15,11))
        self.assertFalse(add(10,16))
        self.assertTrue(add(15,16))
        self.assertEqual(len(cycles),2)
        self.assertTrue(add(25,26))
        self.assertEqual(len(cycles),1)
        self.assertTrue(add(30,31,False))
        self.assertEqual(len(cycles),1)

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

# Read once, only for the nine unresolved Ideas at #5274 release.
PENDING_5274 = {
    "2612": "rec8NSGmpRxgTJxg3",
    "2726": "recJzPmXMsh8v5CK7",
    "2730": "recjuTZF0yTuriG6R",
    "2731": "recIV4WRgXrVMDYlt",
    "2734": "recaqxmhGEcRY2RBw",
    "2770": "reccUQ36v88RftELI",
    "2776": "recfmrWSYLHq3jAwZ",
    "2794": "recnWmPeJG9nIE5nG",
    "2810": "reclWRgrGRtczbdia"
}

PHOTO_5300 = {k: {**BATCH, **PENDING_5274}[k] for k in ("2731","2734","2800","2806","2726","2779","2730")}

def batch_status(raw, expected):
    if not isinstance(raw,dict) or raw.get("idea_id") != expected:
        return {"state":"unverified"}
    out = {}
    error = raw.get("last_error")
    if isinstance(error, str) and error and raw.get("stage") == "retry":
        # Never expose messages, private media or provider data.
        classes = (("canonical supabase read","canonical_read"), ("supabase","database"),
                   ("timed out","timeout"), ("timeout","timeout"), ("bridge not ready","bridge"),
                   ("variant","variant"), ("source","source"), ("plan","plan"),
                   ("asset","asset"), ("promot","promotion"), ("held","hold"),
                   ("conflict","conflict"), ("caption","caption"), ("lease","lease"),
                   ("render","render"), ("429","rate_limit"), ("503","unavailable"))
        out["retry_class"] = next((code for marker,code in classes if marker in error.lower()), "other")
    for k in ("status","stage","pressure_reason","last_admission_denial","completed_reason","plan_check_reason","produce_step"):
        value = raw.get(k)
        if isinstance(value,str) and re.fullmatch(r"[a-z_]{1,64}",value):
            out[k] = value
    for k in ("attempts","consecutive_admission_deferrals","pressure_global","pressure_profile","next_attempt_ms","lease_expires_ms","output_count","expected_output_count"):
        if integer(raw.get(k)):
            out[k] = raw[k]
    return out

class BatchTests(unittest.TestCase):
    def test_classify_without_message(self):
        row=dict(idea_id="x",stage="retry",last_error="Canonical Supabase read unavailable: private")
        self.assertEqual(batch_status(row,"x"),dict(stage="retry",retry_class="canonical_read"))
        row["last_error"]="secret"
        self.assertEqual(batch_status(row,"x"),dict(stage="retry",retry_class="other"))

    def test_denials_do_not_count_as_attempts(self):
        row=dict(idea_id="x",attempts=1,consecutive_admission_deferrals=4,owner="private")
        self.assertEqual(batch_status(row,"x"),dict(attempts=1,consecutive_admission_deferrals=4))

    def test_monitor_progress_without_raw_payloads(self):
        row=dict(idea_id="x",plan_check_reason="planned_output_not_factory_ready",produce_step="stamp",
                 output_count=4,expected_output_count=4,last_error="private",owner="private",active=True)
        self.assertEqual(batch_status(row,"x"),dict(plan_check_reason="planned_output_not_factory_ready",
            produce_step="stamp",output_count=4,expected_output_count=4))
        row.update(idea_id="y")
        self.assertEqual(batch_status(row,"x"),{"state":"unverified"})


    def test_exact_non_sensitive(self):
        self.assertEqual(len(set(PHOTO_5300.values())),7)
        self.assertTrue(all(re.fullmatch(r"rec[A-Za-z0-9]{14}",v) for v in PHOTO_5300.values()))
        self.assertEqual(len(set(BATCH.values())),33)
        self.assertEqual(len(set(PENDING_5274.values())),9)
        self.assertTrue(all(re.fullmatch(r"rec[A-Za-z0-9]{14}",v) for v in PENDING_5274.values()))
        self.assertTrue(all(BATCH.get(k,v)==v for k,v in PENDING_5274.items()))
        self.assertTrue(all(re.fullmatch(r"rec[A-Za-z0-9]{14}",v) for v in BATCH.values()))
        raw={"idea_id":"x","owner":"private","status":"queued","last_error":"private","stage":"untrusted!","attempts":3}
        self.assertEqual(batch_status(raw,"x"),{"status":"queued","attempts":3})
        self.assertEqual(batch_status(raw,"y"),{"state":"unverified"})

PROFILES = sorted(["recT2rbKX3MF7cVFU","recF7UAn0LkMZZrWZ","recpNlNn6U6eq0M9r","recgtK8Z7eNADNtVy"])
HOME_SCOPE = ",".join(PROFILES)
METRICS = ("attention.failed","attention.past_due","production.total","factory.total","factory.approval","ideas.total")
TRACKED = {13324,13325,13326,13367,13365,13374,13375,13384,13385,13329,13351,13352}

def home_summary(head, index, now):
    if (any(r.get("schema")!=1 or r.get("scope")!=HOME_SCOPE for r in (head,index))
            or not head.get("base") or head["base"]!=index.get("base")
            or not integer(head.get("observedAt")) or head["observedAt"]!=index.get("observedAt")
            or not 0<=now-head["observedAt"]<600000):
        raise ValueError("home_generation_unverified")
    members=index["members"]
    summary={"observedAt":head["observedAt"],"counts":{},"outputs":{}}
    for key in METRICS:
        ids=members.get(key)
        if not isinstance(ids,list) or len(ids)>100 or len(ids)!=len(set(ids)):
            raise ValueError("home_members_unverified")
        summary["counts"][key]=len(ids)
        if key=="ideas.total":
            continue
        for ident in ids:
            row=index["records"][ident]
            if (row.get("entity")!="output" or row.get("id")!=ident or row.get("profileId") not in PROFILES
                    or not re.fullmatch(r"rec[A-Za-z0-9]{14}",ident)):
                raise ValueError("home_record_unverified")
            number=str(row.get("number"))
            if not number.isdigit() or len(number)>9:
                continue
            if int(number) not in TRACKED and not key.startswith("attention."):
                continue
            out=summary["outputs"].setdefault(number,{"id":ident,"members":[]})
            if out["id"]!=ident:
                raise ValueError("home_identity_conflict")
            out["members"].append(key)
            for field in ("platform","renderStatus","reviewStatus","publishStatus","status"):
                value=row.get(field)
                if isinstance(value,str) and re.fullmatch("[a-zA-Z0-9 _-]{1,48}",value):
                    out[field]=value
    if summary["counts"]["attention.past_due"]!=head.get("homePastDueCount"):
        raise ValueError("home_count_mismatch")
    return summary

class HomeTests(unittest.TestCase):
    def test_scoped_generation(self):
        head=dict(schema=1,scope=HOME_SCOPE,base="pinned",observedAt=123,homePastDueCount=0)
        key="rec00000000000001"
        row=dict(id=key,entity="output",number=13365,profileId=PROFILES[0],title="private",reason="private")
        index=dict(head,records={key:row},members={k:[] for k in METRICS})
        index["members"]["factory.total"]=[key]
        summary=home_summary(head,index,456)
        self.assertEqual(summary["outputs"]["13365"]["members"],["factory.total"])
        self.assertNotIn("private",json.dumps(summary))
        for patch in (dict(scope="other"),dict(base="old"),dict(observedAt=1)):
            with self.assertRaises(ValueError):
                home_summary(head,{**index,**patch},456)
        with self.assertRaises(ValueError):
            home_summary(head,index,600123)
        index["members"]["factory.total"].append(key)
        with self.assertRaises(ValueError):
            home_summary(head,index,456)


def head_counts(head,now):
    if (head.get("schema")!=1 or head.get("scope")!=HOME_SCOPE or not integer(head.get("observedAt"))
            or not 0<=now-head["observedAt"]<600000):
        raise ValueError("home_generation_unverified")
    points=[]
    for panel in head["aggregate"]["panels"]:
        points.extend([panel.get("total"),*(panel.get("points") or []),*(panel.get("segments") or []),*(panel.get("extras") or [])])
    counts={}
    for metric in ("attention.failed","attention.past_due","production.total","ideas.total"):
        values=[point.get("count") for point in points if isinstance(point,dict)
                and (point.get("drilldown") or {}).get("metricId")==metric]
        if len(values)!=1 or not integer(values[0]) or values[0]<0:
            raise ValueError("home_metric_unverified")
        counts[metric]=values[0]
    if counts["attention.past_due"]!=head.get("homePastDueCount"):
        raise ValueError("home_count_mismatch")
    return {"observedAt":head["observedAt"],"inventoryCounts":counts}

def readiness_evidence(snapshot,now):
    if (snapshot.get("status")!="structural_scan_only" or snapshot.get("publication_authorized") is not False
        or snapshot.get("output_writes")!=0 or snapshot.get("provider_writes")!=0):
        raise ValueError("readiness_contract_invalid")
    at=int(datetime.fromisoformat(snapshot["checked_at"].replace("Z","+00:00")).timestamp()*1000)
    items=snapshot["items"]
    if (not 0<=now-at<600000 or not isinstance(items,list) or len(items)>600 or len(items)!=snapshot["scanned"]
        or len({i["id"] for i in items})!=len(items)):
        raise ValueError("readiness_snapshot_unverified")
    due=set()
    for item in items:
        if item.get("platform")!="Facebook" or item.get("window")!="2h" or item.get("reasons")!=["ready_to_schedule_unarmed"]:
            continue
        clock=int(datetime.fromisoformat(item["due"].replace("Z","+00:00")).timestamp()*1000)
        if now<clock<=at+3600000 and integer(item["output"]) and item["output"]>0:
            due.add(item["output"])
    return {"observedAt":at,"matchingRiskCount":len(due),"firstOutputIds":sorted(due)[:6]}

class ReadinessTests(unittest.TestCase):
    def test_inventory(self):
        points=[{"count":1,"drilldown":{"metricId":key}} for key in METRICS]
        head=dict(schema=1,scope=HOME_SCOPE,observedAt=1000,homePastDueCount=1,aggregate={"panels":[{"points":points}]})
        self.assertEqual(head_counts(head,1001)["inventoryCounts"]["attention.failed"],1)
        points.append(points[0])
        with self.assertRaises(ValueError):
            head_counts(head,1001)

    def test_readiness(self):
        now=1800000000000
        row=dict(id="rec00000000000001",output=111,platform="Facebook",window="2h",
            reasons=["ready_to_schedule_unarmed"],due="2027-01-15T08:30:00Z")
        snapshot=dict(status="structural_scan_only",publication_authorized=False,output_writes=0,provider_writes=0,
            checked_at="2027-01-15T08:00:00Z",scanned=1,items=[row])
        self.assertEqual(readiness_evidence(snapshot,now)["firstOutputIds"],[111])
        for change in (dict(scanned=2),dict(publication_authorized=True),dict(scanned=2,items=[row,row])):
            with self.assertRaises(ValueError):
                readiness_evidence({**snapshot,**change},now)
        with self.assertRaises(ValueError):
            readiness_evidence(snapshot,now+600000)

def main():
    if os.environ.get("GITHUB_REF")!="refs/heads/main" or os.environ.get("GITHUB_EVENT_NAME")!="push":
        raise ValueError("protected_context_required")
    m=json.load(open("deploy/recovery-priority-native-readback-4874.json",encoding="utf-8"))
    if m.get("schema")!=1 or m.get("operation")!="verify_native_priority_receipts_only" or m.get("phase") not in ("ideas_active","both_active") or m.get("required_cycles") not in (1,2):
        raise ValueError("invalid_marker")
    phase=m["phase"]; expected_source=m["expected_source_version"]; expected_target=m["expected_worker_version"]
    if expected_source=="pinned_release_artifact":
        expected_source=os.environ.get("VERIFIED_SOURCE_VERSION","")
        if not re.fullmatch(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}",expected_source):
            raise ValueError("missing_verified_release")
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
    scope = {"50642305842": BATCH, "50657503412": PENDING_5274, "50690639939": PHOTO_5300, "50691718096": PHOTO_5300}.get(m["source_release_run"])
    def queue_snapshot(scope):
        batch = {}
        for number, key in scope.items():
            try:
                job=get(prefix+quote("studio/state/ready-production/v1/jobs/"+key+".json",safe=""),16384)
                batch[number]=batch_status(job,key)
            except ValueError as e:
                if str(e)!="cloudflare_read_http_404":
                    raise
                batch[number]={"state":"missing"}
        pins()
        print("BATCH_4874="+json.dumps(batch,separators=(",",":")),flush=True)
    if scope:
        queue_snapshot(scope)
    end=now_ms()+720000
    observations=[];last_slot=min_slot;cycles=[]
    while now_ms()<end:
        pins()
        raw={lane:get(prefix+quote(PREFIX+lane+".json",safe="")) for lane in LANES}
        at=now_ms();pins()
        good={lane:receipt(raw[lane],lane,phase,at,min_at) for lane in LANES}
        row={"observedAt":at,"lanes":{lane:safe_status(raw[lane]) for lane in LANES}}
        if all(good.values()) and good[LANES[0]]["slot"]>last_slot and (phase!="both_active" or good[LANES[1]]["slot"]==good[LANES[0]]["slot"]):
            if advance_cycle(cycles,good,at):
                last_slot=good[LANES[0]]["slot"]
                row["verifiedCycle"]=cycles[-1]
                if m["source_release_run"]=="50814640662":
                    # One bounded, redacted R2 read. No producer action or database access.
                    key="recovery/4874/stamp-resume/v1/recI6K8qaiHA7e6VU/spj-c0c373598ab1"
                    try:
                        proof=get(prefix+quote(key,safe=""),4096)
                    except ValueError as exc:
                        if str(exc)!="cloudflare_read_http_404":
                            raise
                        proof={}
                    matches=(proof.get("job_id")=="spj-c0c373598ab1"
                             and proof.get("request_id")=="recI6K8qaiHA7e6VU"
                             and proof.get("revision")=="1838beab-56b9-4085-92b0-8313fb2473e0"
                             and proof.get("outputs")==[13544,13615,13616,13617,13618,13619]
                             and integer(proof.get("claimedAt")) and min_at<=proof["claimedAt"]<=now_ms())
                    row["stamp2726"]=proof.get("state") if matches and proof.get("state") in ("reserved","accepted","unconfirmed") else "unverified"
        observations.append(row)
        print(json.dumps(row,separators=(",",":")),flush=True)
        verified=len(cycles)>=m["required_cycles"]
        with open("recovery-priority-native-readback-4874.json","w",encoding="utf-8") as out:
            json.dump({"schema":1,"status":"verified" if verified else "awaiting_native_receipts","sourceVersion":expected_source,"targetVersion":expected_target,"phase":phase,"cycles":cycles,"observations":observations},out,indent=2)
        if verified:
            # Exactly once, after two distinct scheduled cycles under the same
            # deployed release. This is queue progress, never approval proof.
            if m["source_release_run"] in ("50676740934","50682837508","50684413852","50687813489","50689642235"):
                pins()
                queue_snapshot(PHOTO_5300)
            if m["source_release_run"] == "50659044804":
                pins()
                queue_snapshot(PENDING_5274)
            if m["source_release_run"] == "50666578992":
                import hashlib
                # The existing #2776 thirty-minute cooldown lasts through 19:21:53 UTC.
                # Wait once for its next ordinary slot, without additional reads.
                time.sleep(max(0,min(150,(1797794610000-now_ms())/1000)))
                pins()
                queue_snapshot({k:v for k,v in PENDING_5274.items() if k!="2770"})
                # Two fixed, bounded cache objects. Never refresh or list.
                key="studio/state/home-dashboard-v3/"+hashlib.sha256(HOME_SCOPE.encode()).hexdigest()
                head=get(prefix+quote(key+"/head.json",safe=""),262144)
                if not re.fullmatch(r"[0-9]{13}-[a-f0-9-]{36}",head.get("base","")):
                    raise ValueError("home_head_unverified")
                slot=int(head["base"][:13])//60000%60
                index=get(prefix+quote(key+"/index/"+str(slot)+".json",safe=""),2097152)
                summary=home_summary(head,index,now_ms())
                pins()
                print("HOME_4874="+json.dumps(summary,separators=(",",":")),flush=True)
            if m.get("verify_readiness") is True:
                # One existing generation only. Missing cache never triggers a refresh.
                import hashlib
                try:
                    risk=readiness_evidence(get(prefix+quote("studio/state/predue-readiness-v1/latest.json",safe=""),262144),now_ms())
                except (ValueError,KeyError,TypeError,AttributeError):
                    risk={"status":"readiness_unverified"}
                print("READINESS_4874="+json.dumps(risk,separators=(",",":")),flush=True)
                try:
                    lane=get(prefix+quote(PREFIX+"past_due.json",safe=""),16384)
                    state=safe_status(lane)
                    native=(lane.get("lastReceipt") or {}).get("native") or {}
                    if native.get("status")=="legacy_checked" and state.get("receiptMatchesSettledSlot"):
                        ids=native.get("committed")
                        if isinstance(ids,list) and len(ids)<=6 and all(re.fullmatch(r"rec[A-Za-z0-9]{14}",v) for v in ids):
                            state["uniqueCommittedIds"]=sorted(set(ids))
                except (ValueError,KeyError,TypeError,AttributeError) as exc:
                    state={"status":"not_initialized" if str(exc)=="cloudflare_read_http_404" else "unverified"}
                print("PREDUE_OWNER_4874="+json.dumps(state,separators=(",",":")),flush=True)
                key="studio/state/home-dashboard-v3/"+hashlib.sha256(HOME_SCOPE.encode()).hexdigest()
                try:
                    head=get(prefix+quote(key+"/head.json",safe=""),262144)
                    if not re.fullmatch(r"[0-9]{13}-[a-f0-9-]{36}",head.get("base","")):
                        raise ValueError("home_head_unverified")
                    # Counts only. Do not transfer the complete cross-profile record index.
                    summary=head_counts(head,now_ms())
                except (ValueError,KeyError,TypeError,AttributeError) as exc:
                    reason=str(exc)
                    summary={"status":"home_unverified","reason":reason if re.fullmatch(r"(home_[a-z_]+|cloudflare_[a-z_0-9]+|response_too_large)",reason) else "schema"}
                pins()
                print("HOME_4874="+json.dumps(summary,separators=(",",":")),flush=True)
            return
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
