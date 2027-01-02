#!/usr/bin/env python3
"""Verify naturally settled priority admission receipts or one bounded Ideas diagnosis.
No lease mutation, synthetic invocation, provider action, or ephemeral route."""
import json, os, re, sys, time, unittest
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen
from datetime import datetime, timezone, timedelta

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


def restricted_ideas(raw):
    """Only the exact canceled #4874 Ideas execution may remain quarantined."""
    if not isinstance(raw,dict) or raw.get("schema") != 2:
        return False
    q = raw.get("quarantine")
    if not isinstance(q,dict) or q.get("event") != "01MADC754P000000000000001A":
        return False
    original = q.get("original")
    if not isinstance(original,dict) or "quarantine" in original or original.get("schema") != 1:
        return False
    flight, prior = original.get("inFlight"), original.get("lastReceipt")
    return (isinstance(flight,dict) and isinstance(prior,dict)
            and all(x.get("owner") == "agent" and integer(x.get("epoch")) and x["epoch"] == 2
                    for x in (raw,original,flight,prior))
            and original.get("lastSlot") == flight.get("slot") == 29964880
            and flight.get("startedAt") == 1797892836736
            and isinstance(flight.get("token"),str) and bool(flight["token"])
            and prior.get("slot") == 29964875 and integer(prior.get("at"))
            and prior.get("outcome") == "returned" and isinstance(prior.get("native"),dict)
            and prior["native"].get("status") == "returned"
            and integer(raw.get("lastSlot")) and raw["lastSlot"] > 29964880)


def receipt(raw, lane, phase, now, min_at):
    owner, epoch = ("agent", 2) if lane == LANES[0] or phase == "both_active" else ("legacy", 1)
    restricted = (lane == LANES[1] and restricted_production(raw)) or (lane == LANES[0] and restricted_ideas(raw))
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
        if n.get("status") != "returned" or not all(integer(n.get(k)) for k in ks) or n["examined"] > (10 if restricted else 500) or n["queued"] > (10 if restricted else 3) or n["errors"] != 0 or n["queued"] > n["examined"]:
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
    return {**({"quarantinedSlot":29964880 if lane == LANES[0] else 29959231} if restricted else {}), "owner": owner, "epoch": epoch, "slot": slot, "at": at, "native": {"status": n["status"], **{k:n[k] for k in ks}, **({"healthDeferred":False} if lane == LANES[1] and owner == "agent" else {})}}

def historical_past_due_proof(value,now):
    """Bounded private membership; absence is not zero or publication proof."""
    if (not isinstance(value,dict) or value.get("schema")!=1
            or not isinstance(value.get("generation"),str) or not 0<len(value["generation"])<=150
            or not integer(value.get("observedAt")) or not 0<=now-value["observedAt"]<600000
            or not isinstance(value.get("profiles"),list) or not all(isinstance(x,str) for x in value["profiles"])
            or sorted(value["profiles"])!=sorted(PROFILES)):
        return None
    rows=value.get("rows")
    if not isinstance(rows,list) or len(rows)>64:
        return None
    counts={p:0 for p in ("Facebook","Instagram","TikTok","YouTube")}
    profiles={p:0 for p in PROFILES}
    seen=set()
    for row in rows:
        if (not isinstance(row,dict) or not isinstance(row.get("id"),str)
                or not re.fullmatch(r"rec[A-Za-z0-9]{14}",row["id"]) or row["id"] in seen
                or not isinstance(row.get("profileId"),str) or not isinstance(row.get("platform"),str)
                or row.get("profileId") not in profiles or row.get("platform") not in counts
                or not integer(row.get("dueAt")) or not 0<row["dueAt"]<=value["observedAt"]):
            return None
        seen.add(row["id"])
        counts[row["platform"]]+=1
        profiles[row["profileId"]]+=1
    return {"state":"verified_cached_membership_only","generation":value["generation"],
            "observedAt":value["observedAt"],"remaining":len(seen),"byPlatform":counts,
            "byProfile":profiles,"outputRecordIds":sorted(seen),"downstreamCompletionVerified":False}


def past_due_agent_receipt(raw, now, min_at):
    """Fresh settled epoch2 result, not an ownership-only transfer or old legacy receipt."""
    if not isinstance(raw,dict) or raw.get("schema")!=1 or "quarantine" in raw or raw.get("owner")!="agent" or raw.get("epoch")!=2 or "inFlight" not in raw or raw["inFlight"] is not None:
        return None
    r=raw.get("lastReceipt")
    if not isinstance(r,dict) or r.get("owner")!="agent" or r.get("epoch")!=2 or r.get("outcome")!="returned":
        return None
    slot,at=r.get("slot"),r.get("at")
    if not integer(slot) or slot!=raw.get("lastSlot") or slot%5!=0 or not integer(at) or not min_at<=at<=now or now-at>=600000 or not 0<=at-slot*60000<180000:
        return None
    n=r.get("native")
    if not isinstance(n,dict) or n.get("status") not in ("no_verified_repair","readiness_repaired"):
        return None
    if n["status"]=="readiness_repaired":
        if not isinstance(n.get("id"),str) or not re.fullmatch(r"rec[A-Za-z0-9]{14}",n["id"]):
            return None
        native={"status":n["status"],"id":n["id"]}
    else:
        if "id" in n:
            return None
        native={"status":n["status"]}
    historical=historical_past_due_proof(n.get("historical"),now)
    if historical and historical["observedAt"]<=at:
        native["historical"]=historical
    return {"owner":"agent","epoch":2,"slot":slot,"at":at,"native":native}


def advance_cycle(cycles, good, at):
    if "past_due" in good and (not good["past_due"] or good["past_due"]["slot"] != good[LANES[0]]["slot"] or good[LANES[1]]["slot"] != good[LANES[0]]["slot"]):
        return False
    if "quarantinedSlot" in good[LANES[1]] and good[LANES[1]]["slot"] != good[LANES[0]]["slot"]+(0 if good[LANES[1]].get("owner")=="agent" else 1):
        return False
    if cycles:
        previous=cycles[-1]["receipts"]
        if set(previous)!=set(good) or any(good[lane]["slot"] <= previous[lane]["slot"] for lane in good):
            return False
        if (any(good[lane]["slot"] != previous[lane]["slot"]+5 for lane in good)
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
    return {**({"quarantinedSlot":29964880} if restricted_ideas(raw) else {}), "owner":raw.get("owner") if raw.get("owner") in ("agent","legacy") else None,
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
            "nativeStatus":status if status in ("legacy_checked","checked","no_verified_repair","readiness_repaired","busy","unavailable","scope_or_health_unverified","unverified","returned","adapter_returned","adapter_evaluated","scan_unavailable","not_executed") else "unknown"}

class Tests(unittest.TestCase):

    def test_authorized_retirement_is_not_provider_publication(self):
        now=1798694000000
        ident="rec0tpRfm4wjlCRBo"
        cohort=[{"id":ident,"number":976,"platform":"Instagram"}]
        r={"id":ident,"number":976,"platform":"Instagram","source":"factory_publication_reconciliation","disposition":"retired_unverified","evidence":"owner_authorized_retired_unverified","authorizationRecordedAt":now-2000,"checkedAt":now-1000,"resolvedAt":now-500,"providerPublicationVerified":False,"providerWrites":0,"outputWrites":0}
        ledger={"schema":1,"observedAt":now-500,"entries":[],"resolved":[],"factoryReceiptCohortRetired":[r]}
        result=cohort_publication_snapshot(ledger,cohort,now)
        self.assertEqual(result["verifiedRetired"],[976])
        self.assertEqual(result["verifiedPublic"],[])
        self.assertEqual(result["verifiedInbox"],[])
        self.assertEqual(result["open"],[])
        ledger["entries"]=[{"id":ident,"platform":"Instagram","lastSeen":now,"reason":"owner_authorized_retirement_mismatch"}]
        self.assertEqual(cohort_publication_snapshot(ledger,cohort,now)["open"],[976])
        r["providerPublicationVerified"]=True
        self.assertEqual(cohort_publication_snapshot(ledger,cohort,now)["conflict"],[976])

    def test_fb_story_release_counts_unique_ids_not_attempts_and_no_false_publication(self):
        a="recAAAAAAAAAAAAAA"; b="recBBBBBBBBBBBBBB"; p="recCCCCCCCCCCCCCC"
        now=1798443600000
        state={"schema":1,"released":[{"id":a,"profile":p,"at":now-30},{"id":a,"profile":p,"at":now-20},{"id":b,"profile":p,"at":now-10}]}
        ledger={"schema":1,"observedAt":now-1,"entries":[],"resolved":[{"id":a,"platform":"Facebook","disposition":"published","publishedAt":now-25,"checkedAt":now-5,"resolvedAt":now-2,"remoteId":"old-post","evidence":"meta_exact_receipt"}]}
        report=fb_story_release_snapshot(state,ledger,{a,b},a,now)
        self.assertEqual(report["releaseSlots"],3); self.assertEqual(report["uniqueReleased"],2)
        self.assertEqual(report["verifiedPublicAfterLatestRelease"],0)
        ledger["resolved"][0]["publishedAt"]=now-15
        self.assertEqual(fb_story_release_snapshot(state,ledger,{a,b},a,now)["verifiedPublicAfterLatestRelease"],1)
        self.assertNotIn(a,json.dumps(report));self.assertNotIn(p,json.dumps(report))
        self.assertEqual(fb_story_release_snapshot(state,ledger,{a},a,now)["status"],"unverified")
        self.assertEqual(fb_story_release_snapshot(state,ledger,{a,b},b,now)["status"],"unverified")
        self.assertEqual(fb_story_release_snapshot(None,ledger,{a,b},a,now)["status"],"not_observed")

    def test_activity_snapshot_distinguishes_actual_coordinator_health_from_unsettled_control(self):
        now=1798443600000
        slot=now//60000-5
        receipt={"slot":slot,"at":now-300000,"owner":"agent","epoch":2,"outcome":"returned","native":{"status":"busy"}}
        records={"asset_ready_ideas":{"schema":1,"owner":"agent","epoch":2,"lastSlot":slot,"lastReceipt":None,
                  "inFlight":{"token":"private","slot":slot,"startedAt":now-300001},
                  "pendingSettlement":{"schema":1,"token":"private","startedAt":now-300001,"receipt":receipt}},
                 "coordinator":{"schema":1,"source":"private_coordinator_do_get_health","capturedAt":now-1000,
                  "agents":[{"agent":lane,"mode":"action","status":"shadow","heartbeatAt":now-2000,"sourceObservedAt":now-3000} for lane in ACTIVITY_LANES]}}
        result=activity_snapshot(records,now,now-10000)
        self.assertTrue(result["sourceNativeActivity"]["asset_ready_ideas"]["returnedReceiptAwaitingSettlement"])
        self.assertTrue(result["targetDurableObjectHeartbeatVerified"])
        self.assertEqual(result["coordinatorHealth"]["freshAgents"],4)
        self.assertNotIn("private",json.dumps(result["sourceNativeActivity"]))
        records["coordinator"]["agents"][0]["heartbeatAt"]=now+1000
        self.assertFalse(activity_snapshot(records,now,now-10000)["targetDurableObjectHeartbeatVerified"])

    def test_exact_cohort_membership_cannot_treat_missing_or_conflicts_as_resolution(self):
        now=1797894002000;a="recAAAAAAAAAAAAAA";b="recBBBBBBBBBBBBBB";c="recCCCCCCCCCCCCCC";d="recDDDDDDDDDDDDDD"
        cohort=[{"id":x,"number":i+1,"platform":"Facebook"} for i,x in enumerate((a,b,c,d))]
        receipt={"id":a,"platform":"Facebook","disposition":"published","remoteId":"remote","checkedAt":now-20,"resolvedAt":now-10,"publishedAt":now-100,"evidence":"meta_exact_receipt"}
        ledger={"schema":1,"observedAt":now-30,"entries":[{"id":b,"platform":"Facebook"}],"resolved":[receipt,{**receipt,"id":d,"platform":"Instagram"}]}
        result=cohort_publication_snapshot(ledger,cohort,now)
        self.assertEqual(result["verifiedPublic"],[1]);self.assertEqual(result["open"],[2]);self.assertEqual(result["openReasons"],[{"number":2,"platform":"Facebook","reason":"not_yet_checked_or_unrecognized","checks":None,"nextCheckAt":None}]);self.assertEqual(result["notRetained"],[3]);self.assertEqual(result["conflict"],[4])
        self.assertNotIn(a,json.dumps(result));self.assertNotIn("remote",json.dumps(result))
        ledger["entries"][0].update({"reason":"published_media_not_within_bounded_account_window","checks":3,"nextCheckAt":now+1000})
        self.assertEqual(cohort_publication_snapshot(ledger,cohort,now)["openReasons"][0]["reason"],"published_media_not_within_bounded_account_window")
        ledger["entries"][0]["reason"]="no_exact_match_not_proof_of_absence"
        self.assertEqual(cohort_publication_snapshot(ledger,cohort,now)["openReasons"][0]["reason"],"no_exact_match_not_proof_of_absence")
        ledger["entries"][0]["reason"]="private_secret_value"
        self.assertNotIn("private_secret_value",json.dumps(cohort_publication_snapshot(ledger,cohort,now)))
        self.assertEqual(cohort_publication_snapshot(None,cohort,now)["status"],"not_observed")
    def test_handoff_proof_recomputes_exact_microsecond_sla_and_release_scope(self):
        row={"status":"within_target","source":"selected_vo_acceptance","idea_id":"recAAAAAAAAAAAAAA","profile_id":"recBBBBBBBBBBBBBB","request_id":"recCCCCCCCCCCCCCC","content_item_id":"recDDDDDDDDDDDDDD","selection_revision":"12345678-1234-4234-8234-123456789abc","approved_at":"2026-12-28T05:20:00Z","armed_at":"2026-12-28T05:28:07.825787+00:00","eligible_at":"2026-12-28T05:28:07.825787Z","entered_production_at":"2026-12-28T05:58:07.825787Z","elapsed_ms":1800000,"output_count":6,"observed_at":"2026-12-28T05:58:08Z"}
        raw={"schema":1,"source":"canonical_promoted_write_response","within_target":[row],"late":[]}
        now=int(datetime.fromisoformat("2026-12-28T06:00:00+00:00").timestamp()*1000)
        release=now-3600000
        self.assertEqual(handoff_entry_snapshot(raw,now,release)["withinTarget"],[row])
        self.assertEqual(handoff_entry_snapshot(raw,now,release)["armedFastLate"],1)
        fast={**row,"entered_production_at":"2026-12-28T05:28:57.825787Z","elapsed_ms":50000,"armed_to_production_ms":50000,"fast_target_status":"within_target","armed_fast_target_status":"within_target"}
        fast_raw={**raw,"within_target":[fast],"armed_fast_successes":[fast]}
        self.assertEqual(handoff_entry_snapshot(fast_raw,now,release)["armedFastWithinTarget"],1)
        self.assertEqual(handoff_entry_snapshot(fast_raw,now,release)["armedFastSuccesses"],[fast])
        self.assertEqual(handoff_entry_snapshot({**fast_raw,"armed_fast_successes":[fast,fast]},now,release)["status"],"unverified")
        self.assertEqual(handoff_entry_snapshot({**raw,"armed_fast_successes":[row]},now,release)["status"],"unverified")
        self.assertEqual(handoff_entry_snapshot(raw,now,now)["withinTarget"],[])
        self.assertEqual(handoff_entry_snapshot({**raw,"within_target":[{**row,"entered_production_at":"2026-12-28T05:58:07.825788Z"}]},now,release)["status"],"unverified")
        self.assertEqual(handoff_entry_snapshot({**raw,"within_target":[{**row,"elapsed_ms":0}]},now,release)["status"],"unverified")
    def test_actual_factory_projection_does_not_claim_unobserved_outputs(self):
        now=1797894002000; a="recAAAAAAAAAAAAAA"; b="recBBBBBBBBBBBBBB"; request="recCCCCCCCCCCCCCC"
        raw={"schema":1,"source":"authenticated_factory_desk_needs_eyes","observedAt":now-20,"positiveCount":1,"coverageLimited":False,"sample":[{"recordId":a,"requestId":request,"outputNumber":14703,"rowUpdatedAt":now-100}]}
        v=factory_projection_snapshot(raw,now,now-100,[a,b]); self.assertEqual(v["trackedMatches"],1); self.assertEqual(v["trackedMatchedOutputNumbers"],[14703]); self.assertFalse(v["creativeQaVerified"]); self.assertNotIn(a,json.dumps(v)); self.assertFalse(v["browserPaintVerified"])
        self.assertEqual(factory_projection_snapshot(raw,now,now-5,[a])["status"],"stale_observation")
        raw["positiveCount"]=2; self.assertEqual(factory_projection_snapshot(raw,now,now-100,[a])["status"],"unverified")
    def test_agent_activity_snapshot_no_false_clearance_or_raw_identifiers(self):
        now=1797894002000
        idea=self.row("asset_ready_ideas",slot=now//60000-1,phase="both_active")
        out=activity_snapshot({"asset_ready_ideas":idea,"quality":{"schema":1,"lastAttempt":{"startedAt":now-10,"settledAt":now-1,"status":"checked"},"lastScan":{"checkedAt":now-9,"scanned":1,"repairRequired":1,"verificationRequired":0,"findings":1,"priorFactoryReview":0,"independentlyReadyForApproval":0},"cases":[{"requestId":"recAAAAAAAAAAAAAA"},{"requestId":"recAAAAAAAAAAAAAA"}],"coverageLimited":False}},now,now-10000)
        self.assertEqual(out["quality"]["distinctRetainedRequestIds"],1)
        self.assertEqual(out["factory"]["status"],"not_observed")
        self.assertFalse(out["targetDurableObjectHeartbeatVerified"])
        self.assertEqual(out["supabaseReads"],0)
        self.assertNotIn("recAAAAAAAAAAAAAA",json.dumps(out))
        self.assertNotIn("private",json.dumps(out))

    def test_capacity_diagnostic_counts_unique_selected_and_suppresses_raw_idea_ids(self):
        now=1797894002000
        idea="recAAAAAAAAAAAAAA"
        run={"schema":"studio.ready-production.cron.1","selected":[idea],"claimed":0,"admission_deferrals":[{"idea_id":idea,"reason":"global_capacity"},{"idea_id":idea,"reason":"global_capacity"}],
             "capacity_retry_candidate":idea,"selected_handoff_sla":{"scope":"selected_queue_snapshots_only","selected":1,"within_target":0,"late":0,"awaiting_entry_verification":0,"deadline_passed_entry_unverified":0,"unknown":1,"jobs":[{"idea_id":idea,"status":"unknown"}]}}
        hint={"schema":"studio.ready-capacity-retry.1","idea_id":idea,"denied_at_ms":now-120000,"retry_at_ms":now-30000,"expires_at_ms":now+35000}
        report=activity_snapshot({"ready_run":run,"capacity_hint":hint},now,now-1000)
        self.assertEqual(report["readyQueue"]["globalCapacityDeferredUniqueIdeas"],1)
        self.assertEqual(report["readyQueue"]["selectedSlaCounts"]["unknown"],1)
        self.assertEqual(report["capacityRetryHint"]["status"],"retry_window_open")
        self.assertTrue(report["capacityRetryHint"]["candidateInLatestObservedRun"])
        self.assertNotIn(idea,json.dumps(report))
        run["selected_handoff_sla"]["unknown"]=2
        self.assertNotIn("selectedSlaCounts",activity_snapshot({"ready_run":run},now,now-1)["readyQueue"])

    def row(self, lane, slot=29959000, phase="ideas_active"):
        owner, epoch = ("agent",2) if lane == LANES[0] or phase=="both_active" else ("legacy",1)
        native = {"status":"returned","examined":2,"queued":0,"errors":0} if lane==LANES[0] else {"status":"adapter_returned"} if owner=="legacy" else {"status":"adapter_evaluated","scanned":3,"examined":3,"attempted":1,"confirmedPromoted":0,"deferred":1,"scopeWithheld":0,"healthDeferred":False}
        return {"schema":1,"owner":owner,"epoch":epoch,"lastSlot":slot,"inFlight":None,"lastReceipt":{"owner":owner,"epoch":epoch,"slot":slot,"at":slot*60000+15000,"outcome":"returned","native":native,"token":"private"}}
    def test_exact_restricted_ideas_receipt(self):
        original = self.row(LANES[0],29964875,phase="both_active")
        original.update(lastSlot=29964880,inFlight=dict(slot=29964880,owner="agent",epoch=2,
                        token="sensitive",startedAt=1797892836736))
        raw = self.row(LANES[0],29965610,phase="both_active")
        raw["lastReceipt"]["native"]["examined"]=1
        raw.update(schema=2,quarantine=dict(event="01MADC754P000000000000001A",original=original))
        now=raw["lastReceipt"]["at"]
        def check(row,lane=LANES[0]):
            return receipt(row,lane,"both_active",now,now-1)
        self.assertEqual(check(raw)["quarantinedSlot"],29964880)
        self.assertNotIn("sensitive",json.dumps(check(raw)))
        self.assertIsNone(check(raw,LANES[1]))
        raw["lastReceipt"]["native"].update(examined=10,queued=10)
        self.assertEqual(check(raw)["native"]["queued"],10)
        raw["lastReceipt"]["native"]["examined"]=11
        self.assertIsNone(check(raw))
        raw["lastReceipt"]["native"].update(examined=1,queued=1)
        original["inFlight"]["startedAt"]+=1
        self.assertIsNone(check(raw))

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

    def test_historical_past_due_cached_countdown_not_publication(self):
        at=1797990000000
        rows=[{"id":"rec"+str(i+10).zfill(14),"profileId":PROFILES[i%4],
               "platform":("Facebook","Instagram","TikTok","YouTube")[i%4],"dueAt":at-60000}
              for i in range(14)]
        value={"schema":1,"generation":"fixture","observedAt":at,"profiles":list(PROFILES),"rows":rows}
        proof=historical_past_due_proof(value,at)
        self.assertEqual(proof["remaining"],14)
        self.assertEqual(sum(proof["byPlatform"].values()),14)
        self.assertEqual(sum(proof["byProfile"].values()),14)
        self.assertFalse(proof["downstreamCompletionVerified"])
        self.assertEqual(historical_past_due_proof({**value,"rows":[]},at)["remaining"],0)
        self.assertIsNone(historical_past_due_proof({**value,"rows":rows+[rows[0]]},at))
        self.assertIsNone(historical_past_due_proof(value,at+600000))

    def test_fresh_past_due_only_after_transfer(self):
        slot=29965650
        at=slot*60000+15000
        row={"schema":1,"owner":"agent","epoch":2,"lastSlot":slot,"inFlight":None,
             "lastReceipt":{"owner":"agent","epoch":2,"slot":slot,"at":at,"outcome":"returned",
                            "native":{"status":"no_verified_repair"},"token":"private"}}
        valid=past_due_agent_receipt(row,at,at-1)
        self.assertEqual(valid["native"]["status"],"no_verified_repair")
        self.assertNotIn("private",json.dumps(valid))
        for patch in ({"inFlight":{}},{"epoch":1},{"owner":"legacy"},{"lastSlot":slot+1},{"lastReceipt":None}):
            self.assertIsNone(past_due_agent_receipt({**row,**patch},at,at-1))
        for n in ({"status":"legacy_checked"},{"status":"busy"},{"status":"readiness_repaired","id":"wrong"},{"status":"no_verified_repair","id":"rec12345678901234"}):
            self.assertIsNone(past_due_agent_receipt({**row,"lastReceipt":{**row["lastReceipt"],"native":n}},at,at-1))
        self.assertIsNone(past_due_agent_receipt(row,at,at+1))
        repaired={**row,"lastReceipt":{**row["lastReceipt"],"native":{"status":"readiness_repaired","id":"rec12345678901234"}}}
        self.assertEqual(past_due_agent_receipt(repaired,at,at-1)["native"]["id"],"rec12345678901234")
        cycles=[]
        def add(a,b,c):
            return advance_cycle(cycles,{LANES[0]:{"slot":a},LANES[1]:{"slot":b,"quarantinedSlot":29959231,"owner":"agent"},"past_due":{"slot":c}},at)
        self.assertFalse(add(slot,slot,slot-5))
        self.assertTrue(add(slot,slot,slot))
        self.assertFalse(add(slot+5,slot+5,slot))
        self.assertTrue(add(slot+5,slot+5,slot+5))
        self.assertEqual(len(cycles),2)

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
    if isinstance(error, str) and error and raw.get("stage") in ("retry","completion_receipt_retry","completion_receipt_reconciliation_required"):
        exact_codes = ("exact_completion_claim_changed","exact_completion_idea_unverified","exact_completion_request_unverified","exact_completion_coverage_unverified")
        if error in exact_codes:
            out["completion_exception"] = error
        elif raw.get("stage").startswith("completion_receipt_"):
            out["completion_exception"] = "other_non_exact_error"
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

    def test_completion_exception_allowlist(self):
        row=dict(idea_id="x",stage="completion_receipt_reconciliation_required",last_error="exact_completion_coverage_unverified")
        self.assertEqual(batch_status(row,"x")["completion_exception"],"exact_completion_coverage_unverified")
        row["last_error"]="private credential detail"
        self.assertEqual(batch_status(row,"x")["completion_exception"],"other_non_exact_error")
        self.assertNotIn("private",json.dumps(batch_status(row,"x")))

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

# One-shot Ideas diagnostic. Reuse the existing private Home index and
# existing ordinary qualification/queue receipts. Never refresh, list, query
# Supabase, or infer live qualification from mere membership or stale evidence.
IDEA_ROUTES = {
    "narrated": {"catalog_route_qualified","not_eligible","identity_unverified","route_unavailable",
                 "existing_request","request_scope_unavailable","insufficient_qualified_assets","route_changed","unavailable"},
    "native": {"catalog_route_qualified","profile_auto_produce_disabled","waiting_assets"},
}
IDEA_TRIAGE={"manual_or_held","existing_handoff_reference","selected_intent_reference","native_selection_candidate",
             "narrated_selection_candidate","unsupported_or_unqualified_route","unobserved"}
IDEA_ID=re.compile(r"rec[A-Za-z0-9]{14}")
IDEA_BASE=re.compile(r"[0-9]{13}-[a-f0-9-]{36}")
IDEA_LIMIT=25

def idea_time(value):
    if not isinstance(value,str) or len(value)>64:
        return None
    try:
        dt=datetime.fromisoformat(value.replace("Z","+00:00"))
        return int(dt.timestamp()*1000) if dt.tzinfo is not None else None
    except (TypeError,ValueError,OverflowError):
        return None

def idea_blocker_inventory(head,index,now):
    if (any(r.get("schema")!=1 or r.get("scope")!=HOME_SCOPE for r in (head,index))
            or not isinstance(head.get("base"),str) or not IDEA_BASE.fullmatch(head["base"])
            or head["base"]!=index.get("base") or not integer(head.get("observedAt"))
            or head["observedAt"]!=index.get("observedAt") or not 0<=now-head["observedAt"]<600000):
        raise ValueError("idea_home_generation_unverified")
    ps=index.get("profiles")
    if not isinstance(ps,list) or sorted(p.get("id","") for p in ps)!=PROFILES:
        raise ValueError("idea_home_scope_unverified")
    ids=index.get("members",{}).get("ideas.total")
    if (not isinstance(ids,list) or len(ids)>IDEA_LIMIT or any(not isinstance(i,str) or not IDEA_ID.fullmatch(i) for i in ids)
            or len(set(ids))!=len(ids)):
        raise ValueError("idea_home_members_unverified")
    points=[]
    for panel in head["aggregate"]["panels"]:
        points.extend([panel.get("total"),*(panel.get("points") or []),*(panel.get("segments") or []),*(panel.get("extras") or [])])
    counts=[point.get("count") for point in points if isinstance(point,dict)
            and (point.get("drilldown") or {}).get("metricId")=="ideas.total"]
    if len(counts)!=1 or not integer(counts[0]) or counts[0]!=len(ids):
        raise ValueError("idea_home_count_mismatch")
    rows=[]
    for key in ids:
        row=index.get("records",{}).get(key)
        if (not isinstance(row,dict) or row.get("entity")!="idea" or row.get("id")!=key or row.get("profileId") not in PROFILES):
            raise ValueError("idea_home_identity_mismatch")
        triage=index.get("priorityIdeas",{}).get(key)
        revision=index.get("priorityIdeaRevisions",{}).get(key)
        out={"id":key,"profileId":row["profileId"],
             "triage":triage if triage in IDEA_TRIAGE else "unobserved",
             "mode":row.get("mode") if row.get("mode") in ("automatic","manual","unknown") else "unknown",
             "revision":revision if idea_time(revision) is not None else None}
        number=str(row.get("number"))
        if number.isdigit() and len(number)<=9: out["number"]=int(number)
        title=row.get("title")
        if isinstance(title,str): out["title"]="".join(c for c in title if c.isprintable())[:120]
        status=row.get("status")
        if isinstance(status,str) and re.fullmatch(r"[A-Za-z0-9 _-]{1,48}",status): out["status"]=status
        rows.append(out)
    return {"observedAt":head["observedAt"],"generation":head["base"],"count":len(rows),
            "coverage":"home_unpromoted_inventory_only","ideas":rows}

def attach_idea_qualification(report,envelope,route,now):
    rows=envelope.get("rows") if isinstance(envelope,dict) else None
    if (not isinstance(envelope,dict) or envelope.get("schema")!=1 or envelope.get("route")!=route or
            route not in IDEA_ROUTES or not isinstance(rows,list) or len(rows)>64):
        return "unavailable"
    by_id={}
    for row in rows:
        if (not isinstance(row,dict) or row.get("route")!=route or not isinstance(row.get("ideaId"),str)
                or not IDEA_ID.fullmatch(row["ideaId"]) or row["ideaId"] in by_id
                or row.get("profileId") not in PROFILES or idea_time(row.get("revision")) is None
                or not integer(row.get("observedAt")) or row["observedAt"]>now
                or row.get("outcome") not in IDEA_ROUTES[route]):
            return "unavailable"
        by_id[row["ideaId"]]=row
    matched=0
    for item in report["ideas"]:
        row=by_id.get(item["id"])
        if (row and item["revision"] is not None and row["revision"]==item["revision"]
                and row["profileId"]==item["profileId"] and 0<=now-row["observedAt"]<600000):
            item.setdefault("qualification",{})[route]={"outcome":row["outcome"],"observedAt":row["observedAt"]}
            matched+=1
    return "matched_partial" if matched else "no_fresh_revision_match"

def ready_queue_heartbeat(raw,now):
    if not isinstance(raw,dict) or raw.get("schema")!="studio.ready-production.cron.1":
        raise ValueError("ready_queue_heartbeat_schema")
    status=raw.get("status"); stage=raw.get("stage")
    if status not in ("running","completed","failed") or stage not in ("authorization","discovery","enqueue","list","draft_backfill","claim","process","finished"):
        raise ValueError("ready_queue_heartbeat_status")
    started=idea_time(raw.get("started_at")); updated=idea_time(raw.get("updated_at"))
    if started is None or updated is None or not 0<=started<=updated<=now:
        raise ValueError("ready_queue_heartbeat_clock")
    out={"status":status,"stage":stage,"startedAt":started,"updatedAt":updated,"ageMs":now-updated}
    for key in ("discovered","enqueued","claimed","error_status"):
        if integer(raw.get(key)) and 0<=raw[key]<=1000: out[key]=raw[key]
    for key in ("selected","claim_conflicts","optional_draft_read_errors","admission_deferrals","results"):
        if isinstance(raw.get(key),list) and len(raw[key])<=100: out[key+"_count"]=len(raw[key])
    error=raw.get("error")
    if status=="failed" and isinstance(error,str):
        mapping=(("too many subrequests","subrequest_budget"),("memory","memory"),("canonical supabase read","canonical_read"),
                 ("supabase","database"),("rate limit","rate_limit"),("429","rate_limit"),("503","unavailable"),
                 ("cursor","cursor"),("authorization","authorization"),("timeout","timeout"),("timed out","timeout"),
                 ("r2","r2"),("lease","lease"))
        out["error_class"]=next((code for marker,code in mapping if marker in error.lower()),"other")
    return out

def bounded_dispatcher_outcomes(raw):
    """Expose only valid IDs and status/stage from a finished two-slot receipt."""
    if raw.get("status")!="completed" or raw.get("stage")!="finished":
        return {"state":"not_finished"}
    selected=raw.get("selected")
    results=raw.get("results")
    claimed=raw.get("claimed")
    if (not isinstance(selected,list) or len(selected)>2
            or any(not isinstance(v,str) or not IDEA_ID.fullmatch(v) for v in selected)
            or len(set(selected))!=len(selected) or not integer(claimed)
            or not 0<=claimed<=len(selected) or not isinstance(results,list)
            or len(results)!=claimed):
        return {"state":"unverified"}
    safe=[]
    for row in results:
        if not isinstance(row,dict) or row.get("idea_id") not in selected:
            return {"state":"unverified"}
        status=row.get("status"); stage=row.get("stage")
        if (not isinstance(status,str) or not re.fullmatch(r"[a-z_]{1,64}",status)
                or (stage is not None and (not isinstance(stage,str) or not re.fullmatch(r"[a-z_]{1,64}",stage)))):
            return {"state":"unverified"}
        safe.append({"id":row["idea_id"],"status":status,"stage":stage})
    if len({row["id"] for row in safe})!=len(safe):
        return {"state":"unverified"}
    out={"state":"verified","selectedIds":selected,"results":safe}
    if isinstance(raw.get("queue_only"),bool): out["queueOnly"]=raw["queue_only"]
    return out

def capacity_observation(raw, read_job, now):
    # Use only the latest finished two-slot receipt. Read exactly the selected
    # durable job keys, never enumerate jobs, and never expose owner tokens.
    out=bounded_dispatcher_outcomes(raw) if isinstance(raw,dict) else {"state":"unverified"}
    if out.get("state")!="verified": return out
    selected=out["selectedIds"]
    deferrals=raw.get("admission_deferrals")
    if not isinstance(deferrals,list) or len(deferrals)>2 or any(not isinstance(d,dict) or d.get("idea_id") not in selected or not isinstance(d.get("reason"),str) or not re.fullmatch(r"[a-z_]{1,64}",d["reason"]) for d in deferrals) or len({d["idea_id"] for d in deferrals})!=len(deferrals):
        return {"state":"unverified"}
    out["deferrals"]=[{"id":d["idea_id"],"reason":d["reason"]} for d in deferrals]
    out["runUpdatedAt"]=raw.get("updated_at") if isinstance(raw.get("updated_at"),str) else None
    out["jobs"]=[]
    for idea in selected:
        try: job=read_job(idea)
        except (ValueError,KeyError,TypeError,AttributeError): job=None
        if not isinstance(job,dict) or job.get("idea_id")!=idea:
            out["jobs"].append({"id":idea,"state":"unavailable"});continue
        safe={"id":idea,"state":"observed"}
        for name in ("status","stage","last_admission_denial"):
            value=job.get(name)
            safe[name]=value if isinstance(value,str) and re.fullmatch(r"[a-z_]{1,64}",value) else None
        for name in ("attempts","consecutive_admission_deferrals","next_attempt_ms","lease_expires_ms"):
            value=job.get(name)
            safe[name]=value if integer(value) and value>=0 else None
        for name in ("updated_at","last_admission_denied_at"):
            value=job.get(name)
            safe[name]=value if isinstance(value,str) and re.fullmatch(r"[0-9TZ:.-]{20,30}",value) else None
        safe["ownerPresent"]=job.get("owner") is not None
        safe["completionReceiptOnly"]=bool(job.get("completion_receipt_only_4874"))
        safe["dueNow"]=safe["next_attempt_ms"] is not None and safe["lease_expires_ms"] is not None and max(safe["next_attempt_ms"],safe["lease_expires_ms"])<=now
        out["jobs"].append(safe)
    return out

class CapacityObservationTests(unittest.TestCase):
    def test_exact_two_keys_and_no_token(self):
        a,b="rec00000000000001","rec00000000000002"
        calls=[]
        raw={"status":"completed","stage":"finished","selected":[a,b],"claimed":0,"results":[],"admission_deferrals":[{"idea_id":a,"reason":"global_capacity"},{"idea_id":b,"reason":"global_capacity"}]}
        def read_job(idea):
            calls.append(idea)
            return {"idea_id":idea,"status":"awaiting_review","stage":"production_render_qa","owner":"secret","lease_expires_ms":0,"next_attempt_ms":123,"last_admission_denial":"global_capacity","consecutive_admission_deferrals":2}
        out=capacity_observation(raw,read_job,124)
        self.assertEqual(calls,[a,b])
        self.assertEqual(out["jobs"][0]["status"],"awaiting_review")
        self.assertTrue(out["jobs"][0]["dueNow"])
        self.assertNotIn("secret",json.dumps(out))
        for bad in ([{"idea_id":"rec00000000000003","reason":"global_capacity"}],[{"idea_id":a,"reason":"global_capacity"}]*2):
            calls.clear(); self.assertEqual(capacity_observation({**raw,"admission_deferrals":bad},read_job,124),{"state":"unverified"});self.assertEqual(calls,[])

def exact_queue_heartbeat_status(read,now,include_outcomes=False):
    """One fixed-key receipt; unavailable is not proof of zero work."""
    try:
        raw=read()
        out=ready_queue_heartbeat(raw,now())
        if include_outcomes: out["boundedOutcomes"]=bounded_dispatcher_outcomes(raw)
        return out
    except (ValueError,KeyError,TypeError,AttributeError) as exc:
        return {"state":"missing" if str(exc)=="cloudflare_read_http_404" else "unverified"}

class BoundedDispatcherOutcomesTests(unittest.TestCase):
    def test_two_finished_results_only_no_private_fields(self):
        a="rec00000000000001"; b="rec00000000000002"
        raw={"schema":"studio.ready-production.cron.1","status":"completed","stage":"finished",
             "started_at":"2026-12-21T23:00:00Z","updated_at":"2026-12-21T23:00:01Z",
             "selected":[a,b],"claimed":2,"queue_only":True,
             "results":[{"idea_id":a,"status":"retry_wait","stage":"production_backpressure","error":"private"},
                        {"idea_id":b,"status":"awaiting_review","stage":"awaiting_output_review","owner":"private"}]}
        calls=[]
        def read():
            calls.append(True); return raw
        out=exact_queue_heartbeat_status(read,lambda:1797894002000,include_outcomes=True)
        self.assertEqual(len(calls),1)
        self.assertEqual(out["boundedOutcomes"],{"state":"verified","selectedIds":[a,b],"queueOnly":True,
            "results":[{"id":a,"status":"retry_wait","stage":"production_backpressure"},
                       {"id":b,"status":"awaiting_review","stage":"awaiting_output_review"}]})
        self.assertNotIn("private",json.dumps(out))
        self.assertNotIn("boundedOutcomes",exact_queue_heartbeat_status(lambda:raw,lambda:1797894002000))
        for patch in ({"selected":[a,a]},{"selected":[a,b,"rec00000000000003"]},
                      {"claimed":1},{"results":[raw["results"][0],raw["results"][0]]},
                      {"results":[{"idea_id":"private","status":"completed","stage":"finished"},raw["results"][1]]},
                      {"results":[{"idea_id":a,"status":"bad private","stage":"finished"},raw["results"][1]]}):
            self.assertEqual(bounded_dispatcher_outcomes({**raw,**patch}),{"state":"unverified"})
        self.assertEqual(bounded_dispatcher_outcomes({**raw,"status":"running","stage":"claim"}),{"state":"not_finished"})

    def test_due_shape_never_exposes_profile_or_owner(self):
        key="rec00000000000001"; now=100000
        raw={"schema":"studio.ready-production.1","idea_id":key,"profile_id":"rec00000000000002",
             "status":"queued","stage":"discovered","attempts":0,"owner":None,"lease_expires_ms":0,"next_attempt_ms":0}
        self.assertEqual(exact_first_claim_shape(raw,key,now),{"dueShape":True,"zeroAttemptRankShape":True})
        for patch in ({"profile_id":"invalid"},{"owner":"private"},{"attempts":1},{"lease_expires_ms":1},
                      {"next_attempt_ms":now+1},{"stage":"retry"},{"schema":"invalid"}):
            self.assertEqual(exact_first_claim_shape({**raw,**patch},key,now),
                {"dueShape":False,"zeroAttemptRankShape":False})
        self.assertEqual(exact_first_claim_shape({**raw,"next_attempt_ms":1,"consecutive_admission_deferrals":1},key,now),
                {"dueShape":True,"zeroAttemptRankShape":False})


class ReadyQueueHeartbeatTests(unittest.TestCase):
    def test_exact_queue_heartbeat_one_read_and_fail_closed(self):
        calls=[]
        raw={"schema":"studio.ready-production.cron.1","status":"completed","stage":"finished",
             "started_at":"2026-12-21T23:00:00Z","updated_at":"2026-12-21T23:00:01Z","claimed":2,
             "results":[{"private":"do not disclose"}]}
        def read():
            calls.append(True)
            return raw
        out=exact_queue_heartbeat_status(read,lambda:1797894002000)
        self.assertEqual(len(calls),1)
        self.assertEqual(out["claimed"],2)
        self.assertEqual(out["results_count"],1)
        self.assertNotIn("private",json.dumps(out))
        self.assertEqual(exact_queue_heartbeat_status(lambda: {},lambda:1797894002000),{"state":"unverified"})
        def missing():
            raise ValueError("cloudflare_read_http_404")
        self.assertEqual(exact_queue_heartbeat_status(missing,lambda:1797894002000),{"state":"missing"})

    def test_exact_class_without_private_error(self):
        raw={"schema":"studio.ready-production.cron.1","status":"failed","stage":"discovery",
             "started_at":"2026-12-21T23:00:00Z","updated_at":"2026-12-21T23:00:01Z",
             "error":"Too many subrequests, secret text","error_status":503}
        out=ready_queue_heartbeat(raw,1797894002000)
        self.assertEqual(out["error_class"],"subrequest_budget")
        self.assertNotIn("secret",json.dumps(out))
        self.assertEqual(out["stage"],"discovery")
        for patch in ({"status":"private"},{"stage":"private"},{"updated_at":"invalid"}):
            with self.assertRaises(ValueError):ready_queue_heartbeat({**raw,**patch},1797894002000)

def validate_tracked_ideas(value):
    if (not isinstance(value,list) or not 1<=len(value)<=10
            or any(not isinstance(v,str) or not IDEA_ID.fullmatch(v) for v in value)
            or len(set(value))!=len(value)):
        raise ValueError("exact_idea_scope_invalid")
    return value

def exact_first_claim_shape(raw,expected,now):
    # Mirror the existing temporary cohort selector without exposing profile,
    # owner token, private payload, or granting authorization.
    due=(isinstance(raw,dict) and raw.get("schema")=="studio.ready-production.1"
         and raw.get("idea_id")==expected and isinstance(raw.get("profile_id"),str)
         and bool(IDEA_ID.fullmatch(raw["profile_id"])) and raw.get("status")=="queued"
         and raw.get("stage")=="discovered" and raw.get("attempts")==0
         and "owner" in raw and raw["owner"] is None and raw.get("lease_expires_ms")==0
         and integer(raw.get("next_attempt_ms")) and 0<=raw["next_attempt_ms"]<=now)
    return {"dueShape":bool(due),"zeroAttemptRankShape":bool(due and raw["next_attempt_ms"]==0
                and not raw.get("consecutive_admission_deferrals"))}

def idea_queue_status(raw,expected,now):
    report=batch_status(raw,expected)
    if report.get("state")=="unverified": return report
    at=idea_time(raw.get("updated_at"))
    if at is not None and at<=now:
        report["observedJobUpdatedAt"]=at
        report["receiptAgeMs"]=now-at
    return report

class IdeaBlockerTests(unittest.TestCase):
    def fixture(self):
        now=1797864883000
        key="rec00000000000001"
        base=str(now)+"-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"
        head=dict(schema=1,scope=HOME_SCOPE,base=base,observedAt=now,
                  aggregate={"panels":[{"total":{"count":1,"drilldown":{"metricId":"ideas.total"}}}]})
        revision="2026-12-21T14:53:00.123456+00:00"
        index=dict(head,profiles=[{"id":p} for p in PROFILES],members={"ideas.total":[key]},
                   records={key:dict(id=key,number=2781,entity="idea",profileId=PROFILES[0],title="Echo Park Lake",status="Generated",mode="automatic",secret="private")},
                   priorityIdeas={key:"narrated_selection_candidate"},priorityIdeaRevisions={key:revision})
        q=dict(schema=1,route="narrated",rows=[dict(ideaId=key,profileId=PROFILES[0],revision=revision,observedAt=now,route="narrated",outcome="catalog_route_qualified")])
        return now,key,head,index,q
    def test_exact_membership_and_matching_qualification(self):
        now,key,head,index,q=self.fixture()
        report=idea_blocker_inventory(head,index,now+1)
        self.assertEqual(report["count"],1)
        self.assertEqual(report["ideas"][0]["number"],2781)
        self.assertEqual(attach_idea_qualification(report,q,"narrated",now+1),"matched_partial")
        self.assertEqual(report["ideas"][0]["qualification"]["narrated"]["outcome"],"catalog_route_qualified")
        self.assertNotIn("private",json.dumps(report))
    def test_stale_wrong_revision_wrong_profile_or_invalid_not_qualified(self):
        now,key,head,index,q=self.fixture()
        for change in (dict(revision="2026-12-21T14:53:00.123457+00:00"),dict(profileId=PROFILES[1]),dict(observedAt=now-600000)):
            report=idea_blocker_inventory(head,index,now+1)
            self.assertEqual(attach_idea_qualification(report,{**q,"rows":[{**q["rows"][0],**change}]},"narrated",now+1),"no_fresh_revision_match")
            self.assertNotIn("qualification",report["ideas"][0])
        report=idea_blocker_inventory(head,index,now+1)
        self.assertEqual(attach_idea_qualification(report,{**q,"rows":q["rows"]*2},"narrated",now+1),"unavailable")
        self.assertNotIn("qualification",report["ideas"][0])
    def test_generation_scope_count_and_budget_fail_closed(self):
        now,key,head,index,q=self.fixture()
        for patch in (dict(scope="other"),dict(base="old"),dict(observedAt=now-1),dict(members={"ideas.total":[key,key]}),
                      dict(members={"ideas.total":["rec"+str(i).zfill(14) for i in range(26)]}),dict(profiles=[{"id":PROFILES[0]}]),
                      dict(records={key:dict(id=key,entity="output",profileId=PROFILES[0])})):
            with self.assertRaises(ValueError): idea_blocker_inventory(head,{**index,**patch},now+1)
        with self.assertRaises(ValueError): idea_blocker_inventory(head,index,now+600000)
        with self.assertRaises(ValueError): idea_blocker_inventory({**head,"aggregate":{"panels":[]}},index,now)
    def test_exact_queue_scope_is_bounded_and_unique(self):
        ids=["rec"+str(i).zfill(14) for i in range(10)]
        self.assertEqual(validate_tracked_ideas(ids),ids)
        for invalid in (None,[],ids+[ids[0]],ids[:2]+[ids[0]],["wrong"],[123]):
            with self.assertRaises(ValueError): validate_tracked_ideas(invalid)
    def test_queue_redaction(self):
        now,key,head,index,q=self.fixture()
        out=idea_queue_status(dict(idea_id=key,status="retry_wait",stage="retry",last_error="asset unavailable private",attempts=12,
                                   updated_at="2026-12-21T14:53:00+00:00",lease_token="private"),key,now)
        self.assertEqual(out["retry_class"],"asset")
        self.assertEqual(out["attempts"],12)
        self.assertGreater(out["receiptAgeMs"],0)
        self.assertNotIn("private",json.dumps(out))
        self.assertEqual(idea_queue_status({"idea_id":"wrong"},key,now),{"state":"unverified"})

# The previous full dashboard-index read exceeded its fixed cap. This
# alternative never fetches that object. Only existing route observations
# are returned and must later be checked against the exact canonical row.
def qualification_candidates(envelopes,now):
    groups={}
    coverage={}
    for route in IDEA_ROUTES:
        envelope=envelopes.get(route)
        rows=envelope.get("rows") if isinstance(envelope,dict) else None
        if (not isinstance(envelope,dict) or envelope.get("schema")!=1 or envelope.get("route")!=route
                or not isinstance(rows,list) or len(rows)>64):
            coverage[route]="unavailable"
            continue
        seen=set()
        accepted=[]
        try:
            for row in rows:
                if (not isinstance(row,dict) or row.get("route")!=route or not isinstance(row.get("ideaId"),str)
                        or not IDEA_ID.fullmatch(row["ideaId"]) or row["ideaId"] in seen
                        or row.get("profileId") not in PROFILES or idea_time(row.get("revision")) is None
                        or not integer(row.get("observedAt")) or row["observedAt"]>now
                        or row.get("outcome") not in IDEA_ROUTES[route]):
                    raise ValueError("qualification_envelope_invalid")
                seen.add(row["ideaId"])
                if 0<=now-row["observedAt"]<600000:
                    accepted.append(row)
        except (ValueError,TypeError,KeyError):
            coverage[route]="unavailable"
            continue
        coverage[route]="fresh_partial" if accepted else "no_fresh_observation"
        for row in accepted:
            item=groups.setdefault(row["ideaId"],{"id":row["ideaId"],"profileId":row["profileId"],"qualification":{}})
            if item["profileId"]!=row["profileId"]:
                raise ValueError("qualification_profile_conflict")
            item["qualification"][route]={"outcome":row["outcome"],"observedAt":row["observedAt"],"revision":row["revision"]}
    if len(groups)>IDEA_LIMIT:
        raise ValueError("qualification_candidate_over_budget")
    return {"coverage":"partial_route_receipt_candidates_not_home_membership",
            "routeCoverage":coverage,"count":len(groups),"ideas":sorted(groups.values(),key=lambda row:row["id"])}

class QualificationOnlyTests(unittest.TestCase):
    def test_exact_recent_union_no_home_or_mutation_authority(self):
        now,key,head,index,q=IdeaBlockerTests().fixture()
        native={"schema":1,"route":"native","rows":[{**q["rows"][0],"route":"native","outcome":"waiting_assets"}]}
        r=qualification_candidates({"narrated":q,"native":native},now+1)
        self.assertEqual(r["count"],1)
        self.assertEqual(r["coverage"],"partial_route_receipt_candidates_not_home_membership")
        self.assertEqual(r["ideas"][0]["qualification"]["narrated"]["outcome"],"catalog_route_qualified")
        self.assertEqual(r["ideas"][0]["qualification"]["native"]["outcome"],"waiting_assets")
        self.assertNotIn("actionableCount",r)
    def test_stale_duplicate_and_invalid_envelope_remain_unknown(self):
        now,key,head,index,q=IdeaBlockerTests().fixture()
        r=qualification_candidates({"narrated":{**q,"rows":[{**q["rows"][0],"observedAt":now-600000}]}},now)
        self.assertEqual(r["count"],0)
        self.assertEqual(r["routeCoverage"]["narrated"],"no_fresh_observation")
        r=qualification_candidates({"narrated":{**q,"rows":q["rows"]*2}},now)
        self.assertEqual(r["routeCoverage"]["narrated"],"unavailable")
        self.assertEqual(r["count"],0)
    def test_budget_and_cross_profile_conflict_fail_closed(self):
        now,key,head,index,q=IdeaBlockerTests().fixture()
        big={**q,"rows":[{**q["rows"][0],"ideaId":"rec"+str(i).zfill(14)} for i in range(26)]}
        with self.assertRaises(ValueError): qualification_candidates({"narrated":big},now)
        native={"schema":1,"route":"native","rows":[{**q["rows"][0],"route":"native","outcome":"waiting_assets","profileId":PROFILES[1]}]}
        with self.assertRaises(ValueError): qualification_candidates({"narrated":q,"native":native},now)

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
    report={"observedAt":head["observedAt"],"inventoryCounts":counts}
    if "priorityPostIncidentIdeas" in head:
        hint=head["priorityPostIncidentIdeas"]
        names={"manual_or_held","existing_handoff_reference","selected_intent_reference","native_selection_candidate",
               "narrated_selection_candidate","unsupported_or_unqualified_route","unobserved"}
        summary={"state":"unverified"}
        if (isinstance(hint,dict) and hint.get("schema")==1 and hint.get("scope")==HOME_SCOPE
                and hint.get("base")==head.get("base") and hint.get("observedAt")==head["observedAt"]
                and hint.get("memberCount")==counts["ideas.total"]):
            candidates=hint.get("candidates"); triage=hint.get("triageCounts")
            if (isinstance(candidates,list) and len(candidates)<=min(1500,counts["ideas.total"])
                    and all(isinstance(c,list) and len(c)==3 and isinstance(c[0],str) and IDEA_ID.fullmatch(c[0])
                            and c[1] in PROFILES and isinstance(c[2],str) for c in candidates)
                    and len({c[0] for c in candidates})==len(candidates)
                    and isinstance(triage,dict) and set(triage)==names
                    and all(integer(v) and v>=0 for v in triage.values()) and sum(triage.values())==len(candidates)):
                summary={"state":"verified_hint_only","postIncidentCandidateHints":len(candidates),"localTriageCounts":triage}
        report["ideasHeadSummary"]=summary
    return report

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
    by_platform={"Facebook":set(),"YouTube":set()}
    for item in items:
        platform=item.get("platform")
        in_scope=(platform=="Facebook" or (platform=="YouTube"
            and item.get("first_readiness_candidate") is True
            and re.fullmatch(r"YouTube Shorts?",str(item.get("output_type","")),re.I)))
        if not in_scope or item.get("window")!="2h" or item.get("reasons")!=["ready_to_schedule_unarmed"]:
            continue
        clock=int(datetime.fromisoformat(item["due"].replace("Z","+00:00")).timestamp()*1000)
        if now<clock<=at+3600000 and integer(item["output"]) and item["output"]>0:
            due.add(item["output"])
            by_platform[platform].add(item["output"])
    return {"observedAt":at,"matchingRiskCount":len(due),"firstOutputIds":sorted(due)[:6],
        "matchingRiskCountByPlatform":{platform:len(ids) for platform,ids in by_platform.items()}}

class ReadinessTests(unittest.TestCase):
    def test_inventory(self):
        points=[{"count":1,"drilldown":{"metricId":key}} for key in METRICS]
        head=dict(schema=1,scope=HOME_SCOPE,observedAt=1000,homePastDueCount=1,aggregate={"panels":[{"points":points}]})
        self.assertEqual(head_counts(head,1001)["inventoryCounts"]["attention.failed"],1)
        points.append(points[0])
        with self.assertRaises(ValueError):
            head_counts(head,1001)

    def test_compact_ideas_summary_counts_only(self):
        names=("manual_or_held","existing_handoff_reference","selected_intent_reference","native_selection_candidate",
               "narrated_selection_candidate","unsupported_or_unqualified_route","unobserved")
        points=[{"count":1,"drilldown":{"metricId":key}} for key in METRICS]
        head=dict(schema=1,scope=HOME_SCOPE,base="pinned",observedAt=1000,homePastDueCount=1,aggregate={"panels":[{"points":points}]})
        hint=dict(schema=1,scope=HOME_SCOPE,base="pinned",observedAt=1000,memberCount=1,
                  candidates=[["rec00000000000001",PROFILES[0],"2026-12-22T12:00:00Z"]],
                  triageCounts={k:int(k=="narrated_selection_candidate") for k in names})
        head["priorityPostIncidentIdeas"]=hint
        summary=head_counts(head,1001)["ideasHeadSummary"]
        self.assertEqual(summary["state"],"verified_hint_only")
        self.assertEqual(summary["postIncidentCandidateHints"],1)
        self.assertNotIn("rec00000000000001",json.dumps(summary))
        hint["triageCounts"]["unobserved"]=1
        self.assertEqual(head_counts(head,1001)["ideasHeadSummary"],{"state":"unverified"})

    def test_readiness(self):
        now=1800000000000
        row=dict(id="rec00000000000001",output=111,platform="Facebook",window="2h",
            reasons=["ready_to_schedule_unarmed"],due="2027-01-15T08:30:00Z")
        snapshot=dict(status="structural_scan_only",publication_authorized=False,output_writes=0,provider_writes=0,
            checked_at="2027-01-15T08:00:00Z",scanned=1,items=[row])
        self.assertEqual(readiness_evidence(snapshot,now)["firstOutputIds"],[111])
        yt=dict(row,id="rec00000000000002",output=222,platform="YouTube",
            output_type="YouTube Short",first_readiness_candidate=True)
        unsafe=dict(yt,id="rec00000000000003",output=333,first_readiness_candidate=False)
        mixed=dict(snapshot,scanned=3,items=[row,yt,unsafe])
        result=readiness_evidence(mixed,now)
        self.assertEqual(result["firstOutputIds"],[111,222])
        self.assertEqual(result["matchingRiskCountByPlatform"],{"Facebook":1,"YouTube":1})
        for change in (dict(scanned=2),dict(publication_authorized=True),dict(scanned=2,items=[row,row])):
            with self.assertRaises(ValueError):
                readiness_evidence({**snapshot,**change},now)
        with self.assertRaises(ValueError):
            readiness_evidence(snapshot,now+600000)

def failed_receipt(raw, now, min_at, owner="legacy", epoch=1, slot_mod=4):
    """Exact source-owned narrow Failed route receipt, never downstream proof."""
    if (not isinstance(raw,dict) or raw.get("schema")!=1 or raw.get("owner")!=owner or raw.get("epoch")!=epoch
            or "inFlight" not in raw or raw.get("inFlight") is not None or "quarantine" in raw):
        return None
    r=raw.get("lastReceipt")
    if not isinstance(r,dict) or r.get("outcome")!="returned" or r.get("owner")!=owner or r.get("epoch")!=epoch:
        return None
    slot,at,n=r.get("slot"),r.get("at"),r.get("native")
    if (not integer(slot) or raw.get("lastSlot")!=slot or slot%5!=slot_mod or not integer(at) or not min_at<=at<=now
            or now-at>=600000 or not 0<=at-slot*60000<180000 or not isinstance(n,dict) or n.get("status")!="checked"
            or n.get("downstreamCompletionVerified") is not False):
        return None
    count,examined,attempted,ids=(n.get(k) for k in ("eligible","examined","attempted","metadataRepaired"))
    if (not all(integer(v) for v in (count,examined,attempted)) or count>128 or examined>min(8,count)
            or attempted>min(1,examined) or not isinstance(ids,list) or len(ids)>attempted
            or any(not isinstance(x,str) or not re.fullmatch(r"rec[A-Za-z0-9]{14}",x) for x in ids) or len(set(ids))!=len(ids)):
        return None
    return {"owner":owner,"epoch":epoch,"slot":slot,"at":at,"native":{"status":"checked","eligible":count,
            "examined":examined,"attempted":attempted,"metadataRepaired":ids,"downstreamCompletionVerified":False}}

def failed_legacy_receipt(raw, now, min_at):
    return failed_receipt(raw,now,min_at)

def failed_agent_receipt(raw, now, min_at):
    return failed_receipt(raw,now,min_at,"agent",2,0)

def failed_route_operation_receipt(raw, rid, observed):
    if (not isinstance(raw,dict) or raw.get("schema")!=1 or raw.get("id")!=rid or raw.get("state")!="settled"
            or raw.get("outcome")!="metadata_repaired" or not integer(raw.get("output")) or raw["output"]<=0
            or not isinstance(raw.get("profileId"),str) or not re.fullmatch(r"rec[A-Za-z0-9]{14}",raw["profileId"])
            or not isinstance(raw.get("revision"),str)
            or not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|\+00:00)",raw["revision"])
            or not integer(raw.get("startedAt")) or not integer(raw.get("settledAt"))
            or not observed["slot"]*60000<=raw["startedAt"]<=raw["settledAt"]<=observed["at"]):
        return None
    return {"id":rid,"output":raw["output"],"metadataRepaired":True,"downstreamCompletionVerified":False}

class FailedLegacyReceiptTests(unittest.TestCase):
    def test_agent_receipt_requires_agent_and_natural_slot(self):
        slot=29965855;at=slot*60000+1000
        native={"status":"checked","eligible":0,"examined":0,"attempted":0,"metadataRepaired":[],"downstreamCompletionVerified":False}
        row={"schema":1,"owner":"agent","epoch":2,"lastSlot":slot,"inFlight":None,"lastReceipt":{"owner":"agent","epoch":2,"slot":slot,"at":at,"outcome":"returned","native":native}}
        self.assertIsNotNone(failed_agent_receipt(row,at+1,at-1));self.assertIsNone(failed_legacy_receipt(row,at+1,at-1))
        for bad in [{**row,"inFlight":{}},{**row,"lastSlot":slot-1},{**row,"epoch":1}]:self.assertIsNone(failed_agent_receipt(bad,at+1,at-1))
    def test_legacy_receipt_is_not_a_completion(self):
        slot=29965854; at=slot*60000+1000; rid="recAAAAAAAAAAAAAA"
        native={"status":"checked","eligible":1,"examined":1,"attempted":1,"metadataRepaired":[rid],"downstreamCompletionVerified":False}
        state={"schema":1,"owner":"legacy","epoch":1,"lastSlot":slot,"inFlight":None,
               "lastReceipt":{"slot":slot,"at":at,"owner":"legacy","epoch":1,"outcome":"returned","native":native}}
        good=failed_legacy_receipt(state,at+1,at-1)
        self.assertIsNotNone(good);self.assertFalse(good["native"]["downstreamCompletionVerified"])
        for key,value in [("owner","agent"),("epoch",2),("inFlight",{"token":"unknown"}),("lastSlot",slot+1),("schema",2)]:
            self.assertIsNone(failed_legacy_receipt({**state,key:value},at+1,at-1))
        for key,value in [("status","scope_or_health_unverified"),("eligible",129),("examined",9),("attempted",2),("metadataRepaired",["invalid"]),("downstreamCompletionVerified",True)]:
            bad={**state,"lastReceipt":{**state["lastReceipt"],"native":{**native,key:value}}}
            self.assertIsNone(failed_legacy_receipt(bad,at+1,at-1))
        self.assertIsNone(failed_legacy_receipt(state,at+600000,at-1))
        op={"schema":1,"id":rid,"profileId":"recBBBBBBBBBBBBBB","revision":"2026-12-22T14:00:01.123456Z","state":"settled",
            "outcome":"metadata_repaired","output":13300,"startedAt":slot*60000+100,"settledAt":at}
        self.assertEqual(failed_route_operation_receipt(op,rid,good),{"id":rid,"output":13300,"metadataRepaired":True,"downstreamCompletionVerified":False})
        for key,value in [("state","in_flight"),("id","recCCCCCCCCCCCCCC"),("settledAt",at+1),("output",0)]:
            self.assertIsNone(failed_route_operation_receipt({**op,key:value},rid,good))

# Fixed #5787 operational readback: sanitized actual source-native settlements,
# Quality receipts, and complete-saved-plan Factory-boundary history. No DB,
# list, worker invocation, Home refresh, or requested mutation.
ACTIVITY_LANES = (*LANES, "failed", "past_due")
ACTIVITY_KEYS = {
    **{lane:(PREFIX+lane+".json", 16384) for lane in ACTIVITY_LANES},
    "overdue":("studio/state/recovery-4874/overdue-accountability-v1.json", 131072),
    "quality":("studio/recovery/quality-factory-activity-5787.v1.json", 98304),
    "factory":("studio/recovery/factory-boundary-activity-5787.v1.json", 40960),
    "factory_projection":("studio/recovery/factory-projection-5787.v1.json", 24576),
    "factory_terminal":("studio/state/recovery-4874/factory-terminal-recovery-5787.v1.json", 8192),
    "coordinator":("studio/recovery/coordinator-heartbeats-5787.v1.json", 8192),
    "ready_run":("studio/state/ready-production/v1/last-run.json", 32768),
    "capacity_hint":("studio/state/ready-production/v1/capacity-retry-hint.json", 8192),
    "handoff_proof":("studio/recovery/handoff-entry-observations-5787.v1.json", 49152),
    "fb_story_release":("studio/state/fb-story-owner-resend-20261224/v1.json", 114688),
    "ap1c_cursor":("studio/state/recovery-4874/ap1c-image-url-cursor-v2.json",8192),
    "watchdog":("studio/recovery/agent-heartbeat-watchdog.v1.json",8192),
    "aged_monitor_hint":("studio/state/ready-production/v1/aged-monitor-hint.json",8192),
}
def fb_story_release_snapshot(state,ledger,cohort,correction,now):
    # Slot claim precedes the canonical write; it is not a send, and not
    # evidence of publication. Do not infer the 84 current diagnostic rows
    # from the different historical frozen owner-approved ID cohort.
    if state is None:return {"status":"not_observed"}
    released=state.get("released") if isinstance(state,dict) and state.get("schema")==1 else None
    if not cohort or correction not in cohort or not isinstance(released,list) or len(released)>min(1000,len(cohort)+1):
        return {"status":"unverified"}
    latest={}; counts={}; profiles=set()
    for r in released:
        if not isinstance(r,dict) or r.get("id") not in cohort or not isinstance(r.get("profile"),str) or not re.fullmatch(r"(?:rec[A-Za-z0-9]{14}|[0-9a-f-]{36})",r["profile"]) or not integer(r.get("at")) or not 0<r["at"]<=now:
            return {"status":"unverified"}
        identity=r["id"];counts[identity]=counts.get(identity,0)+1
        if counts[identity]>(2 if identity==correction else 1):return {"status":"unverified"}
        latest[identity]=max(latest.get(identity,0),r["at"]);profiles.add(r["profile"])
    verified=set()
    if isinstance(ledger,dict) and ledger.get("schema")==1 and integer(ledger.get("observedAt")) and 0<ledger["observedAt"]<=now and isinstance(ledger.get("resolved"),list) and len(ledger["resolved"])<=32 and isinstance(ledger.get("entries"),list) and len(ledger["entries"])<=256:
        for identity,at in latest.items():
            exits=[r for r in ledger["resolved"] if isinstance(r,dict) and r.get("id")==identity]
            if len(exits)!=1 or any(isinstance(r,dict) and r.get("id")==identity for r in ledger["entries"]):continue
            e=exits[0]
            if e.get("platform")=="Facebook" and e.get("disposition")=="published" and all(integer(e.get(k)) for k in ("publishedAt","checkedAt","resolvedAt")) and at<=e["publishedAt"]<=e["checkedAt"]<=e["resolvedAt"]<=now and isinstance(e.get("remoteId"),str) and 0<len(e["remoteId"])<=200 and isinstance(e.get("evidence"),str) and re.fullmatch(r"[a-z0-9_]{1,80}",e["evidence"]):
                verified.add(identity)
    return {"status":"release_slots_observed","frozenCohortUnique":len(cohort),"releaseSlots":len(released),"uniqueReleased":len(latest),"profiles":len(profiles),"latestReleaseAt":max(latest.values(),default=None),"verifiedPublicAfterLatestRelease":len(verified),"notIndependentlyVerifiedInRetainedLedger":len(latest)-len(verified),"currentDiagnosticCohortMembershipVerified":False}
def factory_projection_snapshot(raw, now, release_at, tracked=None):
    # Exact positive membership from an actual authorized Factory response;
    # the 64-row sample is not an exhaustive inventory or creative QA proof.
    rec=lambda x:isinstance(x,str) and re.fullmatch(r"rec[A-Za-z0-9]{14}",x) is not None
    if not isinstance(raw,dict) or raw.get("schema")!=1 or raw.get("source")!="authenticated_factory_desk_needs_eyes":
        return {"status":"not_observed"}
    at=raw.get("observedAt"); sample=raw.get("sample"); total=raw.get("positiveCount")
    if not integer(at) or not 0<at<=now or not integer(total) or not isinstance(sample,list) or len(sample)!=min(total,64) or raw.get("coverageLimited") is not (total>64):
        return {"status":"unverified"}
    if not all(isinstance(p,dict) and rec(p.get("recordId")) and rec(p.get("requestId")) and integer(p.get("outputNumber")) and p["outputNumber"]>0 and integer(p.get("rowUpdatedAt")) and 0<p["rowUpdatedAt"]<=at for p in sample) or len({p["recordId"] for p in sample})!=len(sample):
        return {"status":"unverified"}
    matches=[p for p in sample if p["recordId"] in (tracked or [])]
    return {"status":"verified_positive_server_card_membership" if now-at<600000 and at>=release_at else "stale_observation",
            "observedAt":at,"totalPositiveCards":total,"retainedSample":len(sample),"coverageLimited":raw["coverageLimited"],
            "trackedCount":len(tracked or []),"trackedMatches":len(matches),"trackedMatchedOutputNumbers":sorted(p["outputNumber"] for p in matches),
            "creativeQaVerified":False,"browserPaintVerified":False}


def handoff_entry_snapshot(raw, now, release_at):
    # Independently recompute the elapsed interval from exact persisted times.
    # No DB read, arbitrary IDs, historical reconstruction or simulated entry.
    if not isinstance(raw,dict) or raw.get("schema")!=1 or raw.get("source")!="canonical_promoted_write_response":
        return {"status":"not_observed"}
    def instant(v):
        if not isinstance(v,str) or not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|\+00:00)",v):return None
        try:return datetime.fromisoformat(v.replace("Z","+00:00"))
        except ValueError:return None
    def rec(v):return isinstance(v,str) and re.fullmatch(r"rec[A-Za-z0-9]{14}",v) is not None
    result={"status":"observed","withinTarget":[],"late":[],"armedFastSuccesses":[],"armedFastWithinTarget":0,"armedFastLate":0}
    seen={}; fast_seen=set()
    for key,out in (("within_target","withinTarget"),("late","late"),("armed_fast_successes","armedFastSuccesses")):
        rows=raw.get(key,[]) if key=="armed_fast_successes" else raw.get(key)
        if not isinstance(rows,list) or len(rows)>8:return {"status":"unverified"}
        for row in rows:
            if (not isinstance(row,dict) or row.get("status")!=("within_target" if key=="armed_fast_successes" else key) or not all(rec(row.get(k)) for k in ("idea_id","request_id","profile_id","content_item_id")) or
                not isinstance(row.get("selection_revision"),str) or not re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}",row["selection_revision"]) or
                not integer(row.get("output_count")) or not 1<=row["output_count"]<=20 or row.get("source") not in ("selected_vo_acceptance","photo_wait_ready","native_selected_ready","library_selection_ready","storyboard_acceptance","automatic_ez_acceptance","direct_vibe_upload","direct_finished_video_upload")):return {"status":"unverified"}
            identity=(row["request_id"],row["selection_revision"])
            if identity in seen and (key!="armed_fast_successes" or seen[identity]!=row):return {"status":"unverified"}
            if key=="armed_fast_successes":
                if identity in fast_seen:return {"status":"unverified"}
                fast_seen.add(identity)
            previously_seen=identity in seen
            seen[identity]=row
            a=instant(row.get("authorized_at") if row["source"].startswith("direct_") else row.get("approved_at"))
            b=instant(row.get("armed_at")); e=instant(row.get("eligible_at")); t=instant(row.get("entered_production_at")); o=instant(row.get("observed_at"))
            if any(x is None for x in (a,b,e,t,o)) or e!=max(a,b) or t<e or o<t or o.timestamp()*1000>now:return {"status":"unverified"}
            delta=t-e
            elapsed_us=(delta.days*86400+delta.seconds)*1000000+delta.microseconds
            if type(row.get("elapsed_ms")) not in (int,float) or row["elapsed_ms"]!=elapsed_us/1000 or (elapsed_us<=1800000000)!=(key!="late"):return {"status":"unverified"}
            arm_delta=t-b
            arm_us=(arm_delta.days*86400+arm_delta.seconds)*1000000+arm_delta.microseconds
            if "armed_to_production_ms" in row and (type(row["armed_to_production_ms"]) not in (int,float) or row["armed_to_production_ms"]!=arm_us/1000):return {"status":"unverified"}
            if "armed_fast_target_status" in row and row["armed_fast_target_status"]!=("within_target" if arm_us<60000000 else "late"):return {"status":"unverified"}
            if "fast_target_status" in row and row["fast_target_status"]!=("within_target" if elapsed_us<60000000 else "late"):return {"status":"unverified"}
            if key=="armed_fast_successes" and arm_us>=60000000:return {"status":"unverified"}
            if t.timestamp()*1000>=release_at:
                if key!="armed_fast_successes":result[out].append(row)
                if b.timestamp()*1000>=release_at:
                    if not previously_seen:result["armedFastWithinTarget" if arm_us<60000000 else "armedFastLate"]+=1
                    if key=="armed_fast_successes":result[out].append(row)
    return result

def cohort_publication_snapshot(ledger, cohort, now):
    # Closed projection of the actual overdue owner's durable ledger. Missing
    # membership is not a provider result or permission to replay an output.
    if not isinstance(ledger,dict) or ledger.get("schema")!=1 or not integer(ledger.get("observedAt")) or not 0<ledger["observedAt"]<=now:
        return {"status":"not_observed","tracked":len(cohort)}
    entries=ledger.get("entries"); resolved=ledger.get("resolved"); retained=ledger.get("factoryReceiptCohortResolved",[]); authorized_retired=ledger.get("factoryReceiptCohortRetired",[])
    if not isinstance(entries,list) or not isinstance(resolved,list) or not isinstance(retained,list) or len(entries)>256 or len(resolved)>32 or len(retained)>35 or any(not isinstance(r,dict) or r.get("source")!="factory_publication_reconciliation" for r in retained) or len({r.get("id") for r in retained})!=len(retained) or not isinstance(authorized_retired,list) or len(authorized_retired)>16 or any(not isinstance(r,dict) for r in authorized_retired) or len({r.get("id") for r in authorized_retired})!=len(authorized_retired):
        return {"status":"unverified","tracked":len(cohort)}
    result={"status":"durable_ledger_membership","tracked":len(cohort),"verifiedPublic":[],"verifiedInbox":[],"verifiedOwnerRetired":[],"verifiedRetired":[],"open":[],"notRetained":[],"conflict":[]}

    allowed_open_reasons = ["missing_exact_media_id","missing_meta_page_configuration","repeated_meta_page_cursor","meta_read_unavailable","meta_read_rejected_or_invalid","ambiguous_remote_story","remote_story_not_confirmed_published","no_exact_match_not_proof_of_absence","invalid_meta_cursor","incomplete_meta_pagination","account_media_pagination_invalid","account_scoped_graph_media_membership_exact_id_permalink_timestamp","ambiguous_account_media_membership","ambiguous_profile","authenticated_account_media_invalid","authenticated_account_media_read_rejected","authenticated_account_media_unavailable","authenticated_channel_mismatch","canonical_changed_during_verification","canonical_identity_mismatch","canonical_row_missing","canonical_schedule_unknown","conflicting_saved_permalink","conflicting_saved_remote_ids","delivered_handoff_not_finalized","exact_published_media_id_required","expected_profile_channel_not_configured","facebook_owned_page_exact_post_published","facebook_owned_page_exact_reel_complete","facebook_owned_story_edge_exact_media_id","facebook_page_settings_missing","facebook_post_identity_or_settings_missing","facebook_post_not_published","facebook_post_owner_unverified","facebook_post_page_mismatch","facebook_post_provider_unavailable","facebook_post_publication_fields_unverified","facebook_story_post_id_conflict","facebook_story_publication_time_unverified","fbs4_ambiguous_page_membership","fbs4_authenticated_provider_unavailable","fbs4_exact_identity_or_state_changed","fbs4_exact_profile_or_settings_unverified","fbs4_exact_video_not_in_owned_page_edge","fbs4_exact_video_processing","fbs4_page_identity_mismatch","fbs4_page_reels_unverified","fbs4_profile_page_setting_conflict","fbs4_profile_settings_unavailable","fbs4_publication_phase_permalink_or_time_unverified","fbs4_verified_public_receipt_required","instagram_owned_media_edge_exact_id","instagram_story_edge_invalid","instagram_story_identity_or_settings_missing","instagram_story_membership_adapter_not_enabled","instagram_story_membership_ambiguous","instagram_story_owner_unverified","instagram_story_provider_unavailable","instagram_story_publication_fields_unverified","interrupted_create_outcome_unknown","meta_graph_unavailable","no_saved_provider_identity","owned_page_exact_reel_complete_phase_provider_permalink_time","owner_or_safety_hold","owner_retirement_evidence_mismatch","owner_retirement_receipt_not_durable","owning_profile_unverified","profile_account_setting_conflict","profile_instagram_account_not_configured","profile_instagram_token_not_configured","profile_service_auth_missing","profile_service_unavailable","profile_settings_unavailable","provider_disposition_unsupported","provider_kind_not_supported","provider_not_enabled","provider_not_supported","provider_public_permalink_invalid","provider_publication_time_invalid","provider_publication_timestamp_invalid","provider_remote_id_mismatch","provider_scheduled_release_overdue","provider_unverified","provider_verifier_timeout","provider_verifier_unavailable","publication_predates_schedule","publication_timestamp_unverified","published_canonical_not_finalized","published_media_not_in_account","published_media_not_within_bounded_account_window","published_without_provider_identity","receipt_not_durable","rescheduled_without_publication","saved_remote_id_invalid","saved_remote_id_required","scheduled_handoff_mismatch","stale_or_mismatched_receipt","story_upload_session_missing","tiktok_exact_publish_id_inbox_delivery","tiktok_exact_publish_id_public_post","tiktok_not_delivered","tiktok_provider_unavailable","tiktok_publish_id_invalid","tiktok_publish_id_mismatch","tiktok_status_read_rejected","tiktok_worker_auth_missing","tiktok_worker_url_unverified","trusted_profile_service_required","unverified","upload_not_processed","video_channel_mismatch","video_missing_deleted_or_inaccessible","youtube_owned_channel_exact_public_video","youtube_uploaded_not_public"]
    allowed_open_reasons += ["owner_authorized_retirement_mismatch"]
    result["openReasons"]=[]
    for item in cohort:
        ident=item["id"]; platform=item["platform"]; number=item["number"]
        opens=[row for row in entries if isinstance(row,dict) and row.get("id")==ident]
        exits=[row for row in resolved if isinstance(row,dict) and row.get("id")==ident]
        if not opens and not exits:exits=[row for row in retained if row.get("id")==ident]
        retirement=[row for row in authorized_retired if row.get("id")==ident]
        if retirement:
            r=retirement[0]
            valid=(len(retirement)==1 and r.get("number")==number and r.get("platform")==platform and r.get("source")=="factory_publication_reconciliation" and r.get("disposition")=="retired_unverified" and r.get("evidence")=="owner_authorized_retired_unverified" and r.get("providerPublicationVerified") is False and r.get("providerWrites")==0 and r.get("outputWrites")==0 and all(integer(r.get(k)) for k in ("authorizationRecordedAt","checkedAt","resolvedAt")) and 0<r["authorizationRecordedAt"]<=r["checkedAt"]<=r["resolvedAt"]<=now)
            if not valid or exits or (opens and any(not integer(row.get("lastSeen")) or row["lastSeen"]<=r["checkedAt"] for row in opens)):
                result["conflict"].append(number);continue
            if not opens:
                result["verifiedRetired"].append(number);continue
        if len(opens)>1 or len(exits)>1 or (opens and exits) or any(row.get("platform")!=platform for row in opens+exits):
            result["conflict"].append(number);continue
        if opens:
            result["open"].append(number)
            row=opens[0]; reason=row.get("reason")
            checks=row.get("checks"); next_at=row.get("nextCheckAt")
            result["openReasons"].append({"number":number,"platform":platform,"reason":reason if isinstance(reason,str) and reason in allowed_open_reasons else "not_yet_checked_or_unrecognized", "checks":checks if integer(checks) and 0<=checks<=1000 else None,"nextCheckAt":next_at if integer(next_at) and 0<next_at<=now+86400000 else None})
            continue
        if not exits:
            retired=ledger.get("factoryPublicationOwnerRetirement")
            if number==5317 and ident=="recO926Yqtl6Ohcjc" and platform=="Facebook" and isinstance(retired,dict) and all(retired.get(k)==v for k,v in {"id":ident,"number":number,"platform":platform,"profileId":"recpNlNn6U6eq0M9r","source":"factory_publication_reconciliation","kind":"owner_retired_facebook_story","holdSetAt":"2026-12-29T02:07:27.171207Z","eventAt":"2026-12-29T02:07:27.184212Z","auditedAt":1798691700000}.items()) and integer(retired.get("checkedAt")) and retired["auditedAt"]<=retired["checkedAt"]<=now:
                result["verifiedOwnerRetired"].append(number);continue
            result["notRetained"].append(number);continue
        r=exits[0]
        if not (integer(r.get("checkedAt")) and integer(r.get("resolvedAt")) and 0<r["checkedAt"]<=r["resolvedAt"]<=now and isinstance(r.get("evidence"),str) and re.fullmatch(r"[a-z0-9_]{1,80}",r["evidence"]) and isinstance(r.get("remoteId"),str) and 0<len(r["remoteId"])<=200):
            result["conflict"].append(number);continue
        if r.get("disposition")=="published" and integer(r.get("publishedAt")) and 0<r["publishedAt"]<=r["checkedAt"]:
            result["verifiedPublic"].append(number)
        elif platform=="TikTok" and r.get("disposition")=="delivered_to_inbox":
            result["verifiedInbox"].append(number)
        else:result["conflict"].append(number)
    return result

def factory_supplement_snapshot(ledger,now):
    """Separate the one supplemental publication from the original 35.

    Reuse the already-read bounded ledger. This does not prove that the
    current canonical row still matches the receipt, or authorize a replay.
    """
    ident="recAN0KGpQ5tABO7D"; profile="recF7UAn0LkMZZrWZ"
    result={"number":12886,"status":"not_observed","liveCanonicalMatchVerified":False}
    if not isinstance(ledger,dict) or ledger.get("schema")!=1:return result
    entries=ledger.get("entries"); recent=ledger.get("resolved"); pinned=ledger.get("factoryReceiptSupplementResolved",[])
    if (not isinstance(entries,list) or len(entries)>256 or not isinstance(recent,list) or len(recent)>32 or
        not isinstance(pinned,list) or len(pinned)>1 or any(not isinstance(r,dict) for r in entries+recent+pinned) or
        any(r.get("id")!=ident or r.get("source")!="factory_publication_reconciliation_supplement" for r in pinned)):
        return {**result,"status":"unverified"}
    opened=[r for r in entries if r.get("id")==ident]
    exits=[r for r in recent if r.get("id")==ident]+pinned
    if len(opened)>1 or any(r.get("platform")!="Facebook" or r.get("profileId")!=profile for r in opened+exits):
        return {**result,"status":"identity_conflict"}
    def valid(r):
        return (r.get("disposition")=="published" and r.get("evidence")=="facebook_owned_page_exact_reel_complete" and
                isinstance(r.get("remoteId"),str) and re.fullmatch(r"[0-9]{6,35}",r["remoteId"]) and
                all(integer(r.get(k)) for k in ("publishedAt","checkedAt","resolvedAt")) and
                0<r["publishedAt"]<=r["checkedAt"]<=r["resolvedAt"]<=now)
    if any(not valid(r) for r in exits):return {**result,"status":"receipt_unverified"}
    proof=max(exits,key=lambda r:r["checkedAt"],default=None)
    if proof and any(r["checkedAt"]==proof["checkedAt"] and any(r.get(k)!=proof.get(k) for k in ("remoteId","publishedAt","resolvedAt","source")) for r in exits):
        return {**result,"status":"receipt_conflict"}
    if proof:
        result.update(providerCheckedAt=proof["checkedAt"],resolvedAt=proof["resolvedAt"],publishedAt=proof["publishedAt"],pinned=bool(pinned))
    if opened:
        row=opened[0]; first=row.get("firstSeen"); last=row.get("lastSeen")
        if not integer(first) or not integer(last) or not 0<first<=last<=now:return {**result,"status":"open_clock_unverified"}
        result.update(status="open",firstSeen=first,lastSeen=last)
        if proof:result["status"]="open_observation_after_provider_check" if last>proof["checkedAt"] else "open_observation_predates_provider_check"
    elif proof:result["status"]="receipt_retained_no_open"
    else:result["status"]="not_retained"
    return result

def historical_exception_snapshot(ledger,now,source):
    """Separate 17 owner-authorized retired-unverified decisions from provider proof."""
    m=re.search(r"const snapshots=\[\n([\s\S]*?)\n\];",source)
    if not m:return {"status":"scope_unverified","tracked":17}
    scope=json.loads("["+m.group(1)+"]")
    if len(scope)!=17 or len({r["airtable_record_id"] for r in scope})!=17:return {"status":"scope_unverified","tracked":17}
    if not isinstance(ledger,dict) or ledger.get("schema")!=1:return {"status":"not_observed","tracked":17}
    entries=ledger.get("entries",[]); retired=ledger.get("factoryHistoricalRetired",[])
    if not isinstance(entries,list) or len(entries)>256 or not isinstance(retired,list) or len(retired)>17 or any(not isinstance(r,dict) for r in entries+retired) or len({r.get("id") for r in retired})!=len(retired):return {"status":"unverified","tracked":17}
    verified=[]; opened=[]; missing=[]; conflict=[]
    for p in scope:
        ident=p["airtable_record_id"]; number=p["output_number"]
        matched=[r for r in retired if r.get("id")==ident]
        owners=[r for r in entries if r.get("id")==ident]
        if matched:
            r=matched[0]
            valid=(r.get("number")==number and r.get("profileId")==p["profileId"] and r.get("platform")==p["platform"] and r.get("source")=="factory_historical_exception_retirement" and r.get("disposition")=="retired_unverified" and r.get("evidence")=="owner_authorized_retired_unverified" and r.get("providerPublicationVerified") is False and r.get("providerWrites")==0 and r.get("outputWrites")==0 and all(integer(r.get(k)) for k in ("authorizationRecordedAt","checkedAt","resolvedAt")) and 0<r["authorizationRecordedAt"]<=r["checkedAt"]<=r["resolvedAt"]<=now)
            if not valid or owners:conflict.append(number);continue
            verified.append(number)
        elif owners:opened.append(number)
        else:missing.append(number)
    return {"status":"durable_ledger_membership","tracked":17,"verifiedRetired":verified,"open":opened,"notRetained":missing,"conflict":conflict,"remaining":17-len(verified),"providerPublicationVerified":False}

def factory_diagnostic_snapshot(ledger,now,retirement_scope=None):
    # Reuse the already-read private ledger; never query the DB or infer
    # owner authorization from a disabled flag, reason or timestamp.
    rows=ledger.get("factoryDiagnosticObservations") if isinstance(ledger,dict) else None
    if rows is None:return {"status":"not_observed","storyRoster":84,"holdRoster":23}
    if not isinstance(rows,list) or len(rows)>107 or any(not isinstance(r,dict) or not integer(r.get("number")) or r["number"]<=0 or r.get("kind") not in ("story","hold") or not integer(r.get("checkedAt")) or not 0<r["checkedAt"]<=now for r in rows) or len({r["number"] for r in rows})!=len(rows):
        return {"status":"unverified","storyRoster":84,"holdRoster":23}
    stories=[r for r in rows if r["kind"]=="story"]; holds=[r for r in rows if r["kind"]=="hold"]
    if len(stories)>84 or len(holds)>23:return {"status":"unverified","storyRoster":84,"holdRoster":23}
    registered=[r for r in stories if r.get("status")=="story_registered" and isinstance(r.get("id"),str) and re.fullmatch(r"rec[A-Za-z0-9]{14}",r["id"])]
    held_checked=[r for r in holds if r.get("status")=="hold_authentication_unknown" and isinstance(r.get("id"),str) and re.fullmatch(r"rec[A-Za-z0-9]{14}",r["id"])]
    entries=ledger.get("entries",[]); exits=ledger.get("resolved",[])
    owned={r.get("id") for r in entries if isinstance(r,dict)}
    def published_proof(r):
        p=r.get("receipt")
        return isinstance(p,dict) and all(integer(p.get(k)) for k in ("publishedAt","checkedAt","resolvedAt")) and 0<p["publishedAt"]<=p["checkedAt"]<=p["resolvedAt"]<=now and isinstance(p.get("remoteId"),str) and 0<len(p["remoteId"])<=200 and isinstance(p.get("evidence"),str) and re.fullmatch(r"[a-z0-9_]{1,80}",p["evidence"])
    verified_public=sum(r["id"] not in owned and bool(published_proof(r)) for r in registered)
    # Owner retirement is a distinct audited disposition, never provider proof.
    # Merely disappearing from the visible Factory count does not settle the ledger.
    retired=0
    if retirement_scope is not None:
        for row in registered:
            expected=retirement_scope.get(row["id"])
            proof=row.get("ownerRetirement")
            if (row["id"] not in owned and not row.get("receipt") and expected and
                isinstance(proof,dict) and row["number"]==expected["number"] and
                proof.get("kind")=="owner_retired_facebook_story" and
                all(proof.get(k)==expected[k] for k in ("holdSetAt","eventAt","auditedAt")) and
                integer(proof.get("checkedAt")) and expected["auditedAt"]<=proof["checkedAt"]<=now):
                retired+=1
    fence_numbers=(2886,11012,13122,13265)
    fence_registered=[r for r in held_checked if r["number"] in fence_numbers and r.get("verificationRegistered") is True]
    fence_open=sum(r["id"] in owned for r in fence_registered)
    fence_verified=sum(r["id"] not in owned and bool(published_proof(r)) for r in fence_registered)
    return {"status":"bounded_diagnostic_observation","storyRoster":84,"storyObserved":len(stories),"storyRegistered":len(registered),
            "storyStillOwned":sum(r["id"] in owned for r in registered),"storyVerifiedPublic":verified_public,"storyVerifiedOwnerRetired":retired,"storyRemainingWithoutPublicOrRetirementProof":84-verified_public-retired,"storyRemainingUnregistered":84-len(registered),
            "holdRoster":23,"holdObserved":len(holds),"holdIdentityVerified":len(held_checked),
            "holdCurrentlyDisabled":sum(r.get("disabled") is True or r.get("holdReasonPresent") is True for r in held_checked),
            "holdUserAuthorizationVerified":0,"holdAuthorizationUnknown":len(held_checked),
            "holdVerificationRoster":len(fence_numbers),"holdVerificationRegistered":len(fence_registered),
            "holdVerificationStillOwned":fence_open,"holdVerificationVerifiedPublic":fence_verified,
            "holdVerificationMissingOwnerOrProof":len(fence_numbers)-fence_open-fence_verified,
            "providerPublicationProof":verified_public+fence_verified>0}

def audited_story_retirement_scope(source):
    # The repository's already-protected audit receipt pins 84 exact IDs and
    # microsecond hold generations. No new database or R2 reads.
    at=re.search(r'FACEBOOK_STORY_RETIREMENT_AUDITED_AT = Date.parse\("([^"]+)"\)',source)
    entries=re.search(r"const data = \[\s*([\s\S]+?)\n\];",source)
    if not at or not entries:raise ValueError("retirement_scope_unverified")
    audited=int(datetime.fromisoformat(at.group(1).replace("Z","+00:00")).timestamp()*1000)
    result={}
    for line in entries.group(1).splitlines():
        if not line.strip():continue
        v=json.loads(line.strip().rstrip(","))
        if len(v)!=8 or not integer(v[0]) or v[0]<=0 or not IDEA_ID.fullmatch(v[1]) or v[1] in result:
            raise ValueError("retirement_scope_unverified")
        result[v[1]]={"number":v[0],"holdSetAt":v[4],"eventAt":v[5],"auditedAt":audited}
    if len(result)!=84 or len({x["number"] for x in result.values()})!=84:raise ValueError("retirement_scope_unverified")
    return result

def ap1c_cursor_snapshot(cursor,now):
    if not isinstance(cursor,dict) or cursor.get("schema")!=1 or not integer(cursor.get("last")):
        return {"status":"not_observed_or_invalid"}
    position={"lastOutputNumber":cursor["last"]}
    if integer(cursor.get("external_priority_last")):position["externalPriorityLast"]=cursor["external_priority_last"]
    if cursor.get("external_priority_complete") is True:position["externalPriorityComplete"]=True
    def observation(r,empty=False):
        if not isinstance(r,dict) or not isinstance(r.get("at"),str) or not isinstance(r.get("reason"),str) or not re.fullmatch(r"[a-z0-9_]{1,80}",r["reason"]):return None
        try: at=datetime.fromisoformat(r["at"].replace("Z","+00:00")).timestamp()*1000
        except (ValueError,OverflowError):return None
        if not 0<at<=now:return None
        n=r.get("output_number")
        if r.get("outcome")=="empty" and empty and n is None:pass
        elif r.get("outcome") not in ("deferred","rearmed","skipped") or not integer(n) or not 0<n:return None
        result={"outputNumber":n,"at":r["at"],"outcome":r["outcome"],"reason":r["reason"]}
        matched=r.get("external_head_r2_match_count")
        if r["outcome"]=="rearmed" and integer(matched) and 0<matched<=10:result["externalHeadR2MatchCount"]=matched
        return result
    last=observation(cursor.get("last_observation"),True)
    rows=cursor.get("recent")
    if last is None or not isinstance(rows,list) or len(rows)>40:
        return {"status":"observed_position_only",**position}
    kept=[observation(r) for r in rows]
    if any(r is None for r in kept) or len({r["outputNumber"] for r in kept})!=len(kept):
        return {"status":"decision_evidence_invalid",**position}
    counts={}
    for row in kept:counts[row["reason"]]=counts.get(row["reason"],0)+1
    restored=cursor.get("provenance_restorations")
    provenance={"status":"not_observed"}
    if isinstance(restored,list) and len(restored)<=40:
        proven=[]
        for r in restored:
            if not isinstance(r,dict) or not integer(r.get("output_number")) or r["output_number"]<=0 or not integer(r.get("slide_count")) or not 1<=r["slide_count"]<=10 or not isinstance(r.get("at"),str):
                proven=None;break
            try: at=datetime.fromisoformat(r["at"].replace("Z","+00:00")).timestamp()*1000
            except (ValueError,OverflowError):proven=None;break
            if not 0<at<=now:proven=None;break
            proven.append({"outputNumber":r["output_number"],"slideCount":r["slide_count"],"at":r["at"]})
        if proven is not None and len({r["outputNumber"] for r in proven})==len(proven):
            provenance={"status":"bounded_metadata_restoration_readbacks","uniqueOutputs":len(proven),"lastVerifiedRepairSlideCount":sum(r["slideCount"] for r in proven),"receipts":proven,"publicationProof":False}
        else:provenance={"status":"invalid"}
    return {"status":"bounded_distinct_decisions","lastObservation":last,"distinctOutputCount":len(kept),"reasonCounts":counts,
            "rearmedUnique":sum(r["outcome"]=="rearmed" for r in kept),"rearmedWithExternalHeadR2Match":sum(r.get("externalHeadR2MatchCount",0)>0 for r in kept),"providerPublicationProof":False,"recent":kept,"provenanceRestorations":provenance,**position}

def story_auth_sweep_snapshot(raw,now,min_at):
    """Redact and verify only durable two-case verdict after exact deployed release."""
    base={"status":"not_observed_or_invalid","providerCalls":0,"supabaseReads":0,"r2Writes":0,"cases":[]}
    if not isinstance(raw,dict) or raw.get("schema")!="story-auth-observation.1" or raw.get("kind")!="scheduled_sweep" or raw.get("provider_publish_calls")!=0:return base
    try:observed=int(datetime.fromisoformat(raw["observed_at"].replace("Z","+00:00")).timestamp()*1000)
    except (ValueError,KeyError,TypeError,AttributeError,OverflowError):return base
    rows=raw.get("cases");status=raw.get("status")
    if observed<min_at or observed>now or not isinstance(rows,list) or len(rows)!=2 or not isinstance(status,str) or not re.fullmatch("[a-z0-9_]{1,100}",status):return base
    cases=[]
    for number in (10619,10728):
        matches=[r for r in rows if isinstance(r,dict) and r.get("output_number")==number]
        if len(matches)!=1:return base
        outcome=matches[0].get("outcome")
        if not isinstance(outcome,str) or not re.fullmatch("[a-z0-9_]{1,100}",outcome):return base
        cases.append({"outputNumber":number,"gateOutcome":outcome})
    return {**base,"status":"observed_post_release","observedAt":raw["observed_at"],"sweepStatus":status,"cases":cases}

STORY_RESERVATION_LANE_TARGETS=(
    (10619,"recgtK8Z7eNADNtVy","rec5X6C2s3CQy3SsV","rec7Af3AJzhDPUxok","2027-01-13T10:40:00Z"),
    (10728,"recF7UAn0LkMZZrWZ","recg9YjRRmuFEPzdk","recDnNqXfHS7kLUjw","2027-01-13T13:40:00Z"),
)
def exact_story_reservation_snapshot(raw,target,now,min_at):
    """Fixed lane's bounded R2 mirror; never equate missing/truncated index with live DO proof."""
    number,profile,record,content,scheduled=target
    result={"outputNumber":number,"status":"snapshot_unavailable","originalScheduledFor":scheduled,
            "liveReservationAuthorityVerified":False,"providerPublicationProof":False,
            "exactCommitObserved":False,"absenceProved":False}
    def stamp(v):
        try:return int(datetime.fromisoformat(v.replace("Z","+00:00")).timestamp()*1000)
        except (ValueError,TypeError,AttributeError,OverflowError):return None
    if not isinstance(raw,dict) or raw.get("schema")!="studio.schedule-reservation-lane.1":return result
    lane=raw.get("lane")
    if not isinstance(lane,dict) or lane.get("content_profile_id")!=profile or lane.get("platform")!="instagram" or lane.get("lock_key")!=profile+"::instagram":return result
    updated=stamp(raw.get("updated_at"))
    count=raw.get("recent_reservation_count")
    rows=raw.get("recent_reservations")
    if updated is None or updated>now or not integer(count) or count>512 or not isinstance(rows,list) or len(rows)!=min(count,64) or any(not isinstance(x,dict) for x in rows):return result
    due=stamp(scheduled)
    own=[x for x in rows if x.get("platform_output_record_id")==record]
    active=raw.get("active_reservation")
    lock=raw.get("lock")
    if active is not None and not isinstance(active,dict) or lock is not None and not isinstance(lock,dict):return result
    result.update(status="observed_snapshot",snapshotUpdatedAt=raw["updated_at"],postReleaseSnapshot=updated>=min_at,
                  recentReservationCount=count,visibleReservationCount=len(rows),indexTruncated=count>len(rows),
                  lockPresent=bool(lock),lockExpiredAtSnapshot=bool(lock and lock.get("lease_expired") is True),
                  quarantined=bool(raw.get("quarantine")),activeReservationForTarget=bool(active and active.get("platform_output_record_id")==record),
                  targetReservationCount=len(own))
    if len(own)==1:
        r=own[0]
        committed=stamp(r.get("committed_timestamp"))
        exact_type=r.get("output_type")=="Instagram Story"
        exact_time=stamp(r.get("scheduled_iso"))==due
        exact_content=r.get("content_item_id")==content
        identity=isinstance(r.get("reservation_id"),str) and r["reservation_id"].startswith(record+"::") and integer(r.get("fencing_generation")) and r["fencing_generation"]>0
        result.update(exactOutputTypeMatches=exact_type,exactScheduleMatches=exact_time,exactContentMatches=exact_content,
                      exactCommitObserved=bool(exact_type and exact_time and exact_content and identity and committed is not None and committed<=now))
        result["status"]="exact_commit_visible" if result["exactCommitObserved"] else "target_reservation_mismatch"
    elif len(own)>1:result["status"]="target_reservation_ambiguous"
    else:result["status"]="target_not_visible_truncated" if result["indexTruncated"] else "target_not_in_recent_index"
    return result

def exact_ap1c_cursor_snapshot(cursor,now,min_at):
    """Observe only the two exact natural repair cursors, never publication."""
    base={"status":"not_observed_or_invalid","providerPublicationProof":False,
          "canonicalOutputRead":False,"supabaseReads":0,"r2Writes":0,"targets":[]}
    if not isinstance(cursor,dict) or cursor.get("schema")!=1 or not integer(cursor.get("last")):
        return base
    flags=("attempted","manifest_restored","readback_attempted")
    raw_alias=cursor.get("exact_alias_10006")
    raw_count=cursor.get("exact_count_8059")
    version_flag=cursor.get("exact_alias_10006_evidence_v2")
    if (raw_alias is not None and raw_alias not in flags or raw_count is not None and raw_count not in flags or
        version_flag is not None and version_flag is not True):
        return base
    checked=ap1c_cursor_snapshot(cursor,now)
    base["status"]=checked.get("status","not_observed_or_invalid")
    base["aliasEvidenceV2Cursor"]=version_flag is True
    base["lastOutputNumber"]=cursor["last"]
    recent=checked.get("recent",[])
    restored=checked.get("provenanceRestorations",{}).get("receipts",[])
    def post_release(row):
        try:return min_at<=datetime.fromisoformat(row["at"].replace("Z","+00:00")).timestamp()*1000<=now
        except (ValueError,KeyError,TypeError,OverflowError):return False
    for number,flag,count in ((10006,raw_alias,3),(8059,raw_count,4)):
        r=next((x for x in recent if x["outputNumber"]==number),None)
        p=next((x for x in restored if x["outputNumber"]==number),None)
        after=bool(r and post_release(r))
        exact_restore=bool(p and p["slideCount"]==count and post_release(p))
        current={"outputNumber":number,"exactCursor":flag or "not_observed",
                 "expectedSlides":count,"postReleaseDecisionObserved":after,
                 "postReleaseExactSlideMetadataRestorationObserved":exact_restore,
                 "postReleaseRearmObserved":bool(after and r["outcome"]=="rearmed"),
                 "providerPublicationVerified":False}
        if r:current["recentDecision"]=r
        if p:current["metadataRestoration"]=p
        # A claim alone does not prove completion. A settled post-release
        # decision must follow the evidence-v2 fence for #10006. A metadata-only
        # restoration still needs a separate public-asset verification pass.
        current["settledReadbackObserved"]=bool(after and flag in ("attempted","readback_attempted") and
            r["reason"]!="legacy_manifest_metadata_restored" and (number!=10006 or version_flag is True))
        base["targets"].append(current)
    base["bothExactDecisionsSettled"]=all(r["settledReadbackObserved"] for r in base["targets"])
    return base


def aged_monitor_snapshot(value,now):
    if not isinstance(value,dict) or value.get("schema")!=1 or not isinstance(value.get("entries"),list) or len(value["entries"])>4:
        return {"status":"not_observed_or_invalid"}
    entries=value["entries"];result=[]
    for row in entries:
        if not isinstance(row,dict) or not all(isinstance(row.get(k),str) and IDEA_ID.fullmatch(row[k]) for k in ("idea_id","profile_id","request_id")) or not integer(row.get("due_at_ms")) or not 0<row["due_at_ms"]<=now or not integer(row.get("output_count")) or not 0<row["output_count"]<=20:
            return {"status":"unverified"}
        result.append({"ideaId":row["idea_id"],"requestId":row["request_id"],"profileId":row["profile_id"],"dueAt":row["due_at_ms"],"outputCount":row["output_count"],"pastDueMs":now-row["due_at_ms"]})
    if len({row["profileId"] for row in result})!=len(result):return {"status":"unverified"}
    return {"status":"selection_hints_only","uniqueProfiles":len(result),"hints":result}

def historical_receipt_check(item,list_one,read_one,now):
    # One exact output namespace and, only if listed, one immutable receipt.
    # An immutable historical verification is not proof of current status or
    # of actual ledger exit; the write precedes that exit's CAS.
    prefix="studio/state/recovery-4874/overdue-resolutions-v1/"+item["id"]+"/"
    try:
        response=list_one(prefix)
        rows=response.get("result");info=response.get("result_info") or {}
        if response.get("success") is not True or not isinstance(rows,list) or len(rows)>1 or not isinstance(info,dict):
            return {"number":item["number"],"status":"list_unverified"}
        if not rows:
            return {"number":item["number"],"status":"not_found_in_bounded_prefix" if info.get("is_truncated") is not True else "list_unverified"}
        marker=rows[0];name=marker.get("key") if isinstance(marker,dict) else None
        match=re.fullmatch(re.escape(prefix)+r"(\d{13})\.json",name or "")
        if not match or not integer(marker.get("size")) or not 0<marker["size"]<=8192:
            return {"number":item["number"],"status":"object_identity_unverified"}
        receipt=read_one(name);checked=int(match.group(1))
        if (not isinstance(receipt,dict) or receipt.get("schema")!=1 or receipt.get("id")!=item["id"] or
            receipt.get("platform")!=item["platform"] or receipt.get("profileId")!=item["profileId"] or
            receipt.get("checkedAt")!=checked or not 0<checked<=now or not integer(receipt.get("firstSeen")) or
            not 0<receipt["firstSeen"]<=checked or not integer(receipt.get("dueAt")) or not 0<receipt["dueAt"]<=checked or
            not isinstance(receipt.get("remoteId"),str) or not 0<len(receipt["remoteId"])<=200 or
            not isinstance(receipt.get("evidence"),str) or not re.fullmatch(r"[a-z0-9_]{1,80}",receipt["evidence"])):
            return {"number":item["number"],"status":"receipt_unverified"}
        disposition=receipt.get("disposition")
        if disposition=="published":
            try:
                c=receipt.get("canonicalPublishedAt");canon=datetime.fromisoformat(c.replace("Z","+00:00")).timestamp()*1000
            except (ValueError,TypeError,AttributeError,OverflowError):canon=None
            p=receipt.get("publishedAt")
            if not canon or not 0<canon<=checked or (item["platform"]!="TikTok" and (not integer(p) or not 0<p<=checked)):
                return {"number":item["number"],"status":"receipt_unverified"}
        elif disposition!="delivered_to_inbox" or item["platform"]!="TikTok":
            return {"number":item["number"],"status":"receipt_unverified"}
        return {"number":item["number"],"status":"historical_independent_receipt","disposition":disposition,"checkedAt":checked,
                    "currentResolutionVerified":False}
    except ValueError as error:
        status="authorization_or_endpoint_unavailable" if str(error) in ("cloudflare_read_http_401","cloudflare_read_http_403","cloudflare_read_http_404") else "read_unavailable"
        return {"number":item["number"],"status":status}
    except (TypeError,KeyError,AttributeError,OverflowError,OSError):
        return {"number":item["number"],"status":"read_unavailable"}

class CompactRecoveryEvidenceTests(unittest.TestCase):
    def test_aged_monitor_hints_are_observations_not_claims(self):
        now=1798443600000
        row={"idea_id":"recAAAAAAAAAAAAAA","request_id":"recBBBBBBBBBBBBBB","profile_id":"recCCCCCCCCCCCCCC","due_at_ms":now-3600000,"output_count":3}
        value={"schema":1,"entries":[row]}
        result=aged_monitor_snapshot(value,now)
        self.assertEqual(result["status"],"selection_hints_only");self.assertEqual(result["hints"][0]["pastDueMs"],3600000)
        self.assertEqual(aged_monitor_snapshot({"schema":1,"entries":[row,row]},now)["status"],"unverified")
        self.assertEqual(aged_monitor_snapshot({"schema":1,"entries":[{**row,"due_at_ms":now+1}]},now)["status"],"unverified")
    def test_cursor_decisions_unique_and_never_provider_proof(self):
        now=1798443600000;at=datetime.fromtimestamp((now-1000)/1000,timezone.utc).isoformat()
        row={"at":at,"output_number":10043,"outcome":"deferred","reason":"public_source_head_unverified"}
        c={"schema":1,"last":10043,"last_observation":row,"recent":[row]}
        result=ap1c_cursor_snapshot(c,now)
        self.assertEqual(result["reasonCounts"],{"public_source_head_unverified":1})
        self.assertFalse(result["providerPublicationProof"])
        restoration={"output_number":10043,"slide_count":4,"at":at}
        proven=ap1c_cursor_snapshot({**c,"provenance_restorations":[restoration]},now)["provenanceRestorations"]
        self.assertEqual((proven["uniqueOutputs"],proven["lastVerifiedRepairSlideCount"]),(1,4));self.assertFalse(proven["publicationProof"])
        self.assertEqual(ap1c_cursor_snapshot({**c,"provenance_restorations":[restoration,restoration]},now)["provenanceRestorations"]["status"],"invalid")
        self.assertEqual(ap1c_cursor_snapshot({**c,"recent":[row,row]},now)["status"],"decision_evidence_invalid")
        self.assertEqual(ap1c_cursor_snapshot({"schema":1,"last":10043},now)["status"],"observed_position_only")
        e={"at":row["at"],"output_number":10151,"outcome":"rearmed","reason":"future_scheduled_asset_prep_verified","external_head_r2_match_count":4}
        ex=ap1c_cursor_snapshot({**c,"last_observation":e,"recent":[e],"external_priority_last":10151},now)
        self.assertEqual((ex["externalPriorityLast"],ex["rearmedWithExternalHeadR2Match"],ex["recent"][0]["externalHeadR2MatchCount"]),(10151,1,4))
    def test_story_auth_sweep_snapshot_exact_recent_verdict_only(self):
        now=int(datetime.fromisoformat("2027-01-02T03:31:00+00:00").timestamp()*1000)
        raw={"schema":"story-auth-observation.1","kind":"scheduled_sweep","observed_at":"2027-01-02T03:30:00Z",
             "status":"no_verified_repair","provider_publish_calls":0,
             "cases":[{"output_number":10619,"outcome":"story_schedule_target_missing_recent_index","secret":"private-token"},
                      {"output_number":10728,"outcome":"story_schedule_expired_owner_pending_native_release"}]}
        result=story_auth_sweep_snapshot(raw,now,now-120000)
        self.assertEqual(result["status"],"observed_post_release")
        self.assertEqual([x["gateOutcome"] for x in result["cases"]],["story_schedule_target_missing_recent_index","story_schedule_expired_owner_pending_native_release"])
        self.assertNotIn("private-token",json.dumps(result))
        self.assertEqual(story_auth_sweep_snapshot(raw,now,now-1000)["status"],"not_observed_or_invalid")
        self.assertEqual(story_auth_sweep_snapshot({**raw,"provider_publish_calls":1},now,0)["status"],"not_observed_or_invalid")
        self.assertEqual(story_auth_sweep_snapshot({**raw,"cases":[raw["cases"][0],raw["cases"][0]]},now,0)["status"],"not_observed_or_invalid")

    def test_exact_story_reservation_snapshot_redacted_and_truncation(self):
        target=STORY_RESERVATION_LANE_TARGETS[0]
        number,profile,record,content,scheduled=target
        now=int(datetime.fromisoformat("2027-01-02T03:30:00+00:00").timestamp()*1000)
        row={"platform_output_record_id":record,"reservation_id":record+"::private-op","output_type":"Instagram Story",
             "content_item_id":content,"scheduled_iso":scheduled,"fencing_generation":1,"committed_timestamp":"2027-01-01T20:00:00Z"}
        raw={"schema":"studio.schedule-reservation-lane.1","lane":{"content_profile_id":profile,"platform":"instagram","lock_key":profile+"::instagram"},
             "updated_at":"2027-01-02T03:29:00Z","recent_reservation_count":1,"recent_reservations":[row],"lock":None,"quarantine":None,"active_reservation":None}
        valid=exact_story_reservation_snapshot(raw,target,now,now-120000)
        self.assertTrue(valid["exactCommitObserved"]);self.assertFalse(valid["liveReservationAuthorityVerified"]);self.assertFalse(valid["absenceProved"])
        self.assertNotIn("private-op",json.dumps(valid));self.assertNotIn(record,json.dumps(valid))
        self.assertEqual(exact_story_reservation_snapshot({**raw,"recent_reservations":[{**row,"output_type":"Story"}]},target,now,0)["status"],"target_reservation_mismatch")
        truncated={**raw,"recent_reservation_count":512,"recent_reservations":[{"platform_output_record_id":"private-"+str(i)} for i in range(64)]}
        t=exact_story_reservation_snapshot(truncated,target,now,0)
        self.assertEqual(t["status"],"target_not_visible_truncated");self.assertFalse(t["absenceProved"])
        self.assertEqual(exact_story_reservation_snapshot({**raw,"recent_reservation_count":0,"recent_reservations":[]},target,now,0)["status"],"target_not_in_recent_index")
        self.assertEqual(exact_story_reservation_snapshot({**raw,"lane":{"content_profile_id":"wrong"}},target,now,0)["status"],"snapshot_unavailable")
    def test_exact_ap1c_cursor_flags_and_natural_post_release_proof(self):
        now=1798443600000;minimum=now-5000
        fresh=datetime.fromtimestamp((now-1000)/1000,timezone.utc).isoformat()
        stale=datetime.fromtimestamp((now-6000)/1000,timezone.utc).isoformat()
        alias={"at":fresh,"output_number":10006,"outcome":"rearmed","reason":"future_scheduled_asset_prep_verified"}
        count={"at":fresh,"output_number":8059,"outcome":"deferred","reason":"legacy_manifest_metadata_restored"}
        other={"at":fresh,"output_number":12000,"outcome":"deferred","reason":"no_matching_output"}
        raw={"schema":1,"last":12000,"last_observation":other,"recent":[alias,count,other],
             "exact_alias_10006":"readback_attempted","exact_alias_10006_evidence_v2":True,"exact_count_8059":"manifest_restored",
             "provenance_restorations":[{"output_number":10006,"slide_count":3,"at":fresh},{"output_number":8059,"slide_count":4,"at":fresh}]}
        result=exact_ap1c_cursor_snapshot(raw,now,minimum)
        self.assertTrue(result["aliasEvidenceV2Cursor"])
        self.assertEqual([x["outputNumber"] for x in result["targets"]],[10006,8059])
        self.assertTrue(result["targets"][0]["settledReadbackObserved"])
        self.assertTrue(result["targets"][0]["postReleaseRearmObserved"])
        self.assertTrue(result["targets"][1]["postReleaseExactSlideMetadataRestorationObserved"])
        self.assertFalse(result["targets"][1]["settledReadbackObserved"])
        self.assertFalse(result["bothExactDecisionsSettled"])
        self.assertFalse(result["providerPublicationProof"])
        self.assertNotIn("12000",json.dumps(result["targets"]))
        raw["recent"][1]={**count,"reason":"public_source_head_unverified"};raw["exact_count_8059"]="readback_attempted"
        self.assertTrue(exact_ap1c_cursor_snapshot(raw,now,minimum)["bothExactDecisionsSettled"])
        old={**alias,"at":stale};raw["recent"][0]=old
        self.assertFalse(exact_ap1c_cursor_snapshot(raw,now,minimum)["targets"][0]["postReleaseDecisionObserved"])
        raw["recent"][0]=alias;raw.pop("exact_alias_10006_evidence_v2")
        self.assertFalse(exact_ap1c_cursor_snapshot(raw,now,minimum)["targets"][0]["settledReadbackObserved"])
        raw["provenance_restorations"][1]["slide_count"]=5
        self.assertFalse(exact_ap1c_cursor_snapshot(raw,now,minimum)["targets"][1]["postReleaseExactSlideMetadataRestorationObserved"])
        raw["recent"].append(alias)
        self.assertFalse(exact_ap1c_cursor_snapshot(raw,now,minimum)["targets"][0]["postReleaseDecisionObserved"])
    def test_historical_receipt_prefix_exact_identity_and_not_current_proof(self):
        now=1798443600000;checked=now-1000
        item={"id":"recAAAAAAAAAAAAAA","number":400,"profileId":"recBBBBBBBBBBBBBB","platform":"YouTube"}
        key="studio/state/recovery-4874/overdue-resolutions-v1/"+item["id"]+"/"+str(checked)+".json"
        calls=[]
        def listing(prefix):
            calls.append(prefix);return {"success":True,"result":[{"key":key,"size":1024}]}
        receipt={"schema":1,"id":item["id"],"profileId":item["profileId"],"platform":item["platform"],"checkedAt":checked,"firstSeen":checked-2000,
                "dueAt":checked-3000,"remoteId":"fixture","evidence":"verified_provider","disposition":"published","publishedAt":checked-2000,
                "canonicalPublishedAt":datetime.fromtimestamp((checked-2000)/1000,timezone.utc).isoformat()}
        def read(name):calls.append(name);return receipt
        r=historical_receipt_check(item,listing,read,now)
        self.assertEqual(r["status"],"historical_independent_receipt");self.assertFalse(r["currentResolutionVerified"])
        self.assertEqual(calls,[key.rsplit("/",1)[0]+"/",key])
        receipt["profileId"]="recCCCCCCCCCCCCCC"
        self.assertEqual(historical_receipt_check(item,listing,read,now)["status"],"receipt_unverified")

def retained_dispatcher_settlement(raw,now,release_at):
    # A running/idle heartbeat does not erase a settled nonempty dispatch.
    # Do not call this a current claim, or treat a stale sample as new.
    if not isinstance(raw,dict) or raw.get("schema")!="studio.ready-production.cron.1":return None
    row=raw.get("last_selected_settlement")
    if not isinstance(row,dict) or row.get("schema")!="studio.ready-production.cron.1" or "last_selected_settlement" in row:return None
    def ts(value):
        try:
            if not isinstance(value,str) or not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z",value):return None
            t=datetime.fromisoformat(value.replace("Z","+00:00")).timestamp()*1000
            return t if 0<t<=now else None
        except ValueError:return None
    started=ts(row.get("started_at"));finished=ts(row.get("updated_at"));current=ts(raw.get("started_at"));current_at=ts(raw.get("updated_at"))
    if any(t is None for t in (started,finished,current,current_at)) or not (started<=finished and started<=current<=current_at):return None
    outcomes=bounded_dispatcher_outcomes(row)
    if outcomes.get("state")!="verified" or not outcomes["selectedIds"]:return None
    selected=outcomes["selectedIds"];denials=row.get("admission_deferrals")
    if not isinstance(denials,list) or len(denials)>2 or any(not isinstance(d,dict) or d.get("idea_id") not in selected or not isinstance(d.get("reason"),str) or not re.fullmatch(r"[a-z_]{1,64}",d["reason"]) for d in denials) or len({d["idea_id"] for d in denials})!=len(denials):return None
    summary={"status":"verified_retained_settlement","settledAt":finished,"afterRelease":finished>=release_at,"fresh":now-finished<600000,
        "selectedUniqueIdeas":len(selected),"claimed":row["claimed"],"settledUniqueIdeas":len(outcomes["results"]),
        "globalCapacityDeferredUniqueIdeas":sum(d["reason"]=="global_capacity" for d in denials),
        "settledStages":{stage:sum(r["stage"]==stage for r in outcomes["results"]) for stage in {r["stage"] for r in outcomes["results"]} if stage is not None}}
    counts=("within_target","late","awaiting_entry_verification","deadline_passed_entry_unverified","unknown")
    h=row.get("selected_handoff_sla")
    if isinstance(h,dict) and h.get("scope")=="selected_queue_snapshots_only" and h.get("selected")==len(selected) and isinstance(h.get("jobs"),list) and len(h["jobs"])==len(selected) and all(isinstance(j,dict) and j.get("idea_id") in selected and j.get("status") in counts for j in h["jobs"]) and {j["idea_id"] for j in h["jobs"]}==set(selected):
        actual={k:sum(j["status"]==k for j in h["jobs"]) for k in counts}
        if all(h.get(k)==v for k,v in actual.items()):summary["selectedSlaCounts"]=actual
    return summary

def canonical_admission_snapshot(raw, now, release_at):
    """Independently recompute the strict 60-second SLA from bounded canonical receipts."""
    if not isinstance(raw,dict) or raw.get("schema")!="studio.ready-production.cron.1":
        return {"status":"not_observed","postReleaseEntries":0,"newlyArmedWithinTarget":0}
    rows=raw.get("recent_canonical_admissions")
    if rows is None:return {"status":"not_observed","postReleaseEntries":0,"newlyArmedWithinTarget":0}
    if not isinstance(rows,list) or len(rows)>16:return {"status":"unverified"}
    from decimal import Decimal
    def instant(v):
        if not isinstance(v,str) or not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|\+00:00)",v):return None
        try:return datetime.fromisoformat(v.replace("Z","+00:00"))
        except ValueError:return None
    seen={k:set() for k in ("idea_id","request_id","content_item_id")}
    verified=[]
    epoch=datetime(1970,1,1,tzinfo=timezone.utc)
    observed=epoch+timedelta(milliseconds=now)
    release=epoch+timedelta(milliseconds=release_at)
    for row in rows:
        if not isinstance(row,dict) or any(not isinstance(row.get(k),str) or not re.fullmatch(r"rec[A-Za-z0-9]{14}",row[k]) or row[k] in ids for k,ids in seen.items()):
            return {"status":"unverified"}
        for k,ids in seen.items():ids.add(row[k])
        armed=instant(row.get("fully_armed_at"));entry=instant(row.get("entered_production_at"))
        if armed is None or entry is None or not armed<=entry<=observed or not integer(row.get("output_count")) or not 1<=row["output_count"]<=20:
            return {"status":"unverified"}
        duration=entry-armed
        us=(duration.days*86400+duration.seconds)*1000000+duration.microseconds
        elapsed=Decimal(us)/1000
        fast=us<60000000
        supplied=row.get("armed_to_production_ms")
        if type(supplied) not in (int,float) or Decimal(str(supplied))!=elapsed or row.get("armed_fast_target_status")!=("within_target" if fast else "late"):
            return {"status":"unverified"}
        if entry>=release:
            verified.append({k:row[k] for k in ("idea_id","request_id","content_item_id","fully_armed_at","entered_production_at","armed_to_production_ms","armed_fast_target_status","output_count")}|{"newlyArmedAfterRelease":armed>=release})
    fresh=[r for r in verified if r["newlyArmedAfterRelease"]]
    within=sum(r["armed_fast_target_status"]=="within_target" for r in fresh)
    return {"status":"observed" if verified else "no_post_release_receipt_observed","retainedUniqueIdeas":len(rows),
            "postReleaseEntries":len(verified),"newlyArmedEntries":len(fresh),"newlyArmedWithinTarget":within,
            "newlyArmedLate":len(fresh)-within,"tenNewlyArmedDistinctSuccessesObserved":within>=10,
            "receipts":verified,"scope":"bounded_retained_canonical_receipts_only"}


def judy_event_admission_snapshot(raw, checked, release_at):
    """Validate Judy's actual postrelease R2 result, not dispatcher claims."""
    unavailable={"status":"not_observed","newlyArmedWithin60s":0}
    if not isinstance(raw,dict) or raw.get("status") not in ("not_observed","bounded_independent_receipts"):
        return unavailable
    rows=raw.get("cases")
    if not isinstance(rows,list) or len(rows)>32 or type(raw.get("coverageLimited")) is not bool:
        return {"status":"unverified","newlyArmedWithin60s":0}
    from decimal import Decimal
    def instant(v):
        if not isinstance(v,str) or not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|\+00:00)",v):return None
        try:return datetime.fromisoformat(v.replace("Z","+00:00"))
        except ValueError:return None
    def rec(v):return isinstance(v,str) and re.fullmatch(r"rec[A-Za-z0-9]{14}",v) is not None
    epoch=datetime(1970,1,1,tzinfo=timezone.utc)
    observed=epoch+timedelta(milliseconds=checked)
    released=epoch+timedelta(milliseconds=release_at)
    states={"within_60s":0,"late":0,"overdue_unverified":0,"pending":0}
    fresh=dict(states);seen=set();cases=[]
    for row in rows:
        if not isinstance(row,dict) or not rec(row.get("idea_id")) or not rec(row.get("profile_id")) or not isinstance(row.get("selection_revision"),str) or row.get("status") not in states:
            return {"status":"unverified","newlyArmedWithin60s":0}
        identity=(row["idea_id"],row["profile_id"],row["selection_revision"],row.get("source"))
        armed=instant(row.get("armed_at"));status=row["status"]
        if identity in seen or armed is None or armed>observed:return {"status":"unverified","newlyArmedWithin60s":0}
        seen.add(identity)
        if status in ("within_60s","late"):
            entry=instant(row.get("entered_production_at"))
            if entry is None or not armed<=entry<=observed or not rec(row.get("request_id")) or not rec(row.get("content_item_id")) or not integer(row.get("output_count")) or not 1<=row["output_count"]<=20:
                return {"status":"unverified","newlyArmedWithin60s":0}
            delta=entry-armed;us=(delta.days*86400+delta.seconds)*1000000+delta.microseconds
            if type(row.get("elapsed_ms")) not in (int,float) or Decimal(str(row["elapsed_ms"]))!=Decimal(us)/1000 or (status=="within_60s")!=(us<60000000):
                return {"status":"unverified","newlyArmedWithin60s":0}
        elif row.get("elapsed_ms") is not None or (status=="overdue_unverified")!=((observed-armed).total_seconds()>=60):
            return {"status":"unverified","newlyArmedWithin60s":0}
        states[status]+=1
        if armed>=released:
            fresh[status]+=1;cases.append({k:row.get(k) for k in ("idea_id","request_id","armed_at","entered_production_at","elapsed_ms","output_count","status")})
    counts={"observed":len(rows),"within60s":states["within_60s"],"late":states["late"],"overdueUnverified":states["overdue_unverified"],"pending":states["pending"]}
    if any(raw.get(k)!=v for k,v in counts.items()) or (bool(rows)!=(raw["status"]=="bounded_independent_receipts")):
        return {"status":"unverified","newlyArmedWithin60s":0}
    return {"status":"connected_observation","checkedAt":checked,"afterRelease":checked>=release_at,**counts,
            "newlyArmedWithin60s":fresh["within_60s"],"newlyArmedLate":fresh["late"],"newlyArmedOverdueUnverified":fresh["overdue_unverified"],
            "newlyArmedPending":fresh["pending"],"distinctIdeaIds":len({r["idea_id"] for r in rows}),"postReleaseDistinctIdeaIds":len({r["idea_id"] for r in cases}),"coverageLimited":raw["coverageLimited"],"postReleaseCases":cases}

def quality_governance_snapshot(q, now, release_at):
    """Read the existing Quality CAS receipt, not another production query."""
    g=q.get("governance")
    stages=("asset_arming","idea_to_production","production","factory_review","factory_approval","approved_unscheduled","past_due","publishing_in_flight","failed","delivery_verification","publication_hold","owner_handoff")
    owners=("asset_ready_ideas","stuck_production","failed","past_due")
    statuses=("observed_no_exception_in_scope","attention_required","verification_required")
    sf_states=("unverified","stale","visibility_escalation_required","fresh_no_candidate_observed","fresh_candidate_or_unresolved")
    def at(v):
        return v if integer(v) and 0<v<=now else None
    def n(v):
        return v if integer(v) and v>=0 else None
    def rows(v, ids, allowed):
        return isinstance(v,list) and len(v)==len(ids) and all(isinstance(r,dict) and r.get("id") in ids and r.get("status") in allowed for r in v) and {r["id"] for r in v}==set(ids)
    unavailable={"status":"not_observed"}
    if not isinstance(g,dict) or g.get("schema") not in (1,2) or g.get("owner")!="quality_agent" or g.get("status")!="governance_observed_not_clearance" or g.get("scope")!="all_four_profiles" or g.get("coverageComplete") is not False or g.get("mutationAuthority") is not False:
        return unavailable
    if g["schema"]==2:owners=(*owners,"factory_approval_recovery")
    checked=at(g.get("checkedAt"));attempt=q.get("lastAttempt",{})
    settled=at(attempt.get("settledAt"))
    if checked is None or settled is None or checked>settled or not rows(g.get("stages"),stages,statuses) or not rows(g.get("agents"),owners,("observed","attention_required")):
        return unavailable
    budget=g.get("budget");saved=g.get("savedFinish")
    if not isinstance(budget,dict) or n(budget.get("r2Reads")) is None or budget["r2Reads"]>66 or n(budget.get("r2Bytes")) is None or budget.get("supabaseReads")!=0 or budget.get("providerWrites")!=0:
        return unavailable
    if not isinstance(saved,dict) or saved.get("status") not in sf_states or saved.get("providerCompletionVerified") is not False or not isinstance(saved.get("pending"),list) or len(saved["pending"])>32:
        return unavailable
    pending=saved["pending"]
    if any(not isinstance(p,dict) or n(p.get("outputNumber")) in (None,0) for p in pending) or len({p["outputNumber"] for p in pending})!=len(pending):
        return unavailable
    independent={"status":"not_connected"}
    if g["schema"]==2:
        iv=g.get("independentVerification");pub=iv.get("publication") if isinstance(iv,dict) else None;fac=iv.get("factory") if isinstance(iv,dict) else None
        if not isinstance(pub,dict) or not isinstance(fac,dict) or pub.get("providerLookupPerformed") is not False or fac.get("creativeClearance") is not False:return unavailable
        verified=pub.get("verified");milestones=fac.get("milestones")
        if not isinstance(verified,list) or len(verified)>80 or any(not isinstance(r,dict) or not isinstance(r.get("id"),str) or not re.fullmatch(r"rec[A-Za-z0-9]{14}",r["id"]) or r.get("disposition") not in ("published","delivered_to_inbox") or at(r.get("verifiedAt")) is None or at(r.get("checkedAt")) is None or r["verifiedAt"]<r["checkedAt"] for r in verified) or len({r["id"] for r in verified})!=len(verified):return unavailable
        if not isinstance(milestones,list) or len(milestones)>128 or any(not isinstance(r,dict) or not isinstance(r.get("requestId"),str) or not re.fullmatch(r"rec[A-Za-z0-9]{14}",r["requestId"]) or at(r.get("verifiedAt")) is None or at(r.get("boundaryAt")) is None or r["verifiedAt"]<r["boundaryAt"] or n(r.get("outputCount")) is None for r in milestones) or len({r["requestId"] for r in milestones})!=len(milestones):return unavailable
        independent={"status":"connected","publicationStatus":pub.get("status") if pub.get("status") in ("no_new_receipt","source_unavailable","independently_verified","receipt_unavailable","missing_or_mismatched_receipt","capacity_limited","awaiting_retry") else "unverified","distinctVerifiedPublications":sum(r["disposition"]=="published" for r in verified),"distinctVerifiedInboxDeliveries":sum(r["disposition"]=="delivered_to_inbox" for r in verified),"remainingDistinctReceiptCandidates":n(pub.get("remainingDistinctOutputs")),"publicationVerifiedThisCycle":n(pub.get("verifiedThisCycle")),"publicationAttemptedThisCycle":n(pub.get("attempted")),"publicationUnavailableThisCycle":n(pub.get("unavailableThisCycle")),"publicationMismatchedThisCycle":n(pub.get("mismatchedThisCycle")),"distinctSourceReceiptCandidates":n(pub.get("distinctSourceOutputs")),"archivedThisCycle":len(pub.get("archived",[])) if isinstance(pub.get("archived"),list) else None,"archiveAttempted":n(pub.get("archiveAttempted")),"distinctFactoryMilestones":len(milestones),"distinctFanoutResolutions":sum(r.get("fanoutResolutionVerified") is True for r in milestones),"distinctFactoryVisibilityVerified":sum(r.get("factoryVisibilityVerified") is True for r in milestones),"providerLookupPerformed":False,"creativeClearance":False}
    return {"status":"observed_not_clearance","independentVerification":independent,"eventDrivenAdmission":judy_event_admission_snapshot((g.get("admission") or {}).get("eventDriven") if isinstance(g.get("admission"),dict) else None,checked,release_at),"checkedAt":checked,"afterRelease":checked>=release_at,
            "fresh":now-checked<600000,"currentInvocation":at(attempt.get("startedAt")) is not None and attempt["startedAt"]<=checked<=settled,
            "stageCount":len(stages),"stages":{r["id"]:{"status":r["status"],"owner":r.get("owner") if r.get("owner") in (*owners,"quality_agent") else "unverified","count":n(r.get("count")),"evidenceAt":at(r.get("evidenceAt"))} for r in g["stages"]},
            "owners":{r["id"]:{"status":r["status"],"settledAt":at(r.get("settledAt")),"heartbeatAt":at(r.get("heartbeatAt"))} for r in g["agents"]},
            "savedFinish":{"status":saved["status"],"sourceCheckedAt":at(saved.get("sourceCheckedAt")),"sourceScheduledAt":at(saved.get("sourceScheduledAt")),"distinctPendingSignals":len(pending),"providerCompletionVerified":False},
            "r2Reads":budget["r2Reads"],"r2Bytes":budget["r2Bytes"],"supabaseReads":0,"providerWrites":0,
            "coverageComplete":False,"mutationAuthority":False}


def tracked_quality_case_snapshot(raw, projection, now, release_at):
    """Fixed exact IDs only. A natural Judy receipt, fresh positive desk membership
    and original output identities are separate evidence, not inferred closure."""
    tracked = {
        "recoLfW7vGrOuHI6P": ("39c02f9f-a229-40fc-b65e-260cf271db1c", [15213,15214,15215,15216,15217,15218]),
        "recnLOrmi6XyR3F3E": ("89f0324a-c5e0-4b75-9c90-96c2a1a2b7a7", [15219,15220,15221,15222,15223,15224]),
        "recamF7QNGZWnO8xX": ("4487cdb3-3d6d-4015-8071-963305892f7a", [15225,15226,15227,15228,15229,15230]),
    }
    q = raw if isinstance(raw,dict) else {}
    g = quality_governance_snapshot(q,now,release_at)
    natural = g.get("fresh") is True and g.get("afterRelease") is True and g.get("currentInvocation") is True
    cases=q.get("cases") if isinstance(q.get("cases"),list) else []
    iv=(q.get("governance") or {}).get("independentVerification",{}) if isinstance(q.get("governance"),dict) else {}
    fac=iv.get("factory",{}) if isinstance(iv,dict) else {}
    milestones=fac.get("milestones",[]) if isinstance(fac,dict) else []
    if not isinstance(milestones,list) or len(milestones)>128: milestones=[]
    p=factory_projection_snapshot(projection,now,release_at)
    current=p.get("status")=="verified_positive_server_card_membership"
    sample=projection.get("sample",[]) if current else []
    original_ids=dict(zip(range(15213,15231),["recGtTGFBBvtAWKZP","recLFuEtFYTYFQD0k","recF27yRyJuYxqV0V","rec7Fh6ZnhAJE8MSP","recGZqk6EiIEXvLh4","recvuzMVzTFDqf5pf","recqcfk2fcfHHdJJa","recA03WhMYMFjzLme","recwubKEHINlMRNnz","recRGSHvW2tdlfbFv","rec7CVGAVU9FVhGCc","recSbf0ogX0ENf9jH","recoVLOMQcCEZcZik","recNpurDmJqH0qxS9","recg6RHuN3JRyBFZh","recSRvdcERsZvVlw4","recREtWPsFgtIwncl","recH7wcE1wE2AJeuS"]))
    results=[]
    for rid,(cid,numbers) in tracked.items():
        c=[r for r in cases if isinstance(r,dict) and r.get("requestId")==rid and r.get("contentId")==cid]
        m=[r for r in milestones if isinstance(r,dict) and r.get("requestId")==rid and r.get("contentId")==cid]
        matched=sorted({r["outputNumber"] for r in sample if r["requestId"]==rid and r["outputNumber"] in numbers and original_ids[r["outputNumber"]]==r["recordId"]})
        proof=bool(natural and len(m)==1 and m[0].get("factoryVisibilityVerified") is True and m[0].get("outputCount")==len(numbers)
                   and integer(m[0].get("verifiedAt")) and release_at<=m[0]["verifiedAt"]<=now)
        results.append({"requestId":rid,"contentId":cid,"expectedOutputNumbers":numbers,
                       "retained":len(c)==1,"lastStatus":c[0].get("lastStatus") if len(c)==1 else None,
                       "lastStage":c[0].get("lastStage") if len(c)==1 else None,
                       "lastReinspectionAt":c[0].get("lastReinspectionAt") if len(c)==1 else None,
                       "reinspectionStatus":c[0].get("reinspectionStatus") if len(c)==1 else None,
                       "independentFactoryMembershipVerified":proof,
                       "verifiedAt":m[0].get("verifiedAt") if proof else None,
                       "freshProjectionMatchedNumbers":matched,"freshProjectionAllExpected":matched==numbers})
    return {"naturalJudyReceiptCurrent":natural,"projectionFresh":current,"cases":results,
            "wholeRequestClearance":False,"supabaseReads":0,"providerWrites":0}


class TrackedQualityCaseTests(unittest.TestCase):
    def test_missing_or_stale_never_proves_clearance(self):
        result=tracked_quality_case_snapshot(None,None,1000000,1)
        self.assertEqual(len(result["cases"]),3)
        self.assertFalse(result["naturalJudyReceiptCurrent"])
        self.assertTrue(all(not r["independentFactoryMembershipVerified"] and not r["freshProjectionAllExpected"] for r in result["cases"]))


def daily_judy_acceptance_snapshot(raw, date, now, release_at):
    """Daily natural evidence only, never a synthesized seven-day pass."""
    unavailable={"day":date,"status":"not_observed"}
    if not isinstance(raw,dict) or raw.get("schema")!=1 or raw.get("day")!=date or raw.get("timezone")!="America/Chicago" or raw.get("source")!="natural_judy_governance" or raw.get("commercialAcceptance") is not False or raw.get("wholeRequestClearance") is not False:
        return unavailable
    a,b=raw.get("firstSettledAt"),raw.get("lastSettledAt")
    cycles,checked,owners=raw.get("cycles"),raw.get("checkedCycles"),raw.get("allOwnersObservedCycles")
    if not all(integer(x) for x in (a,b,cycles,checked,owners)) or not 0<a<=b<=now or not 0<=checked<=cycles or not 0<=owners<=cycles:
        return unavailable
    def list_rows(k,identity):
        rows=raw.get(k)
        if not isinstance(rows,list) or len(rows)>128 or not all(isinstance(r,dict) and identity(r) is not None for r in rows):return None
        if len({identity(r) for r in rows})!=len(rows):return None
        return rows
    rec=lambda v:isinstance(v,str) and IDEA_ID.fullmatch(v) is not None
    admission=list_rows("admission",lambda r:(r.get("ideaId"),r.get("profileId"),r.get("revision"),r.get("source")) if rec(r.get("ideaId")) and rec(r.get("profileId")) and isinstance(r.get("revision"),str) and isinstance(r.get("source"),str) and r.get("status") in ("within_60s","late","pending","overdue_unverified") else None)
    factory=list_rows("factory",lambda r:r.get("requestId") if rec(r.get("requestId")) else None)
    publication=list_rows("publication",lambda r:r.get("id") if rec(r.get("id")) and r.get("disposition") in ("published","delivered_to_inbox") else None)
    if any(v is None for v in (admission,factory,publication)):return unavailable
    return {"day":date,"status":"observed_not_acceptance","firstSettledAt":a,"lastSettledAt":b,"afterRelease":b>=release_at,
            "cycles":cycles,"checkedCycles":checked,"allOwnersObservedCycles":owners,"scope":raw.get("scope"),
            "opening":raw.get("opening"),"closing":raw.get("closing"),"maxGapStages":raw.get("maxGapStages"),
            "distinctArmingRevisions":len(admission),"distinctIdeas":len({r["ideaId"] for r in admission}),
            "withinOneMinute":sum(r["status"]=="within_60s" for r in admission),"late":sum(r["status"]=="late" for r in admission),
            "pendingOrUnverified":sum(r["status"] in ("pending","overdue_unverified") for r in admission),
            "verifiedFactoryRequests":len(factory),"factoryWithin30MinutesProven":sum(r.get("factoryWithin30MinutesProven") is True for r in factory),
            "distinctPublicationOutputIds":len(publication),"publications":sum(r["disposition"]=="published" for r in publication),
            "inboxDeliveries":sum(r["disposition"]=="delivered_to_inbox" for r in publication),
            "coverageLimited":raw.get("coverageLimited") is not False,"unresolvedPublicationReceipts":raw.get("unresolvedPublicationReceipts"),
            "commercialAcceptance":False,"supabaseReads":0,"providerWrites":0}


class DailyJudyAcceptanceTests(unittest.TestCase):
    def test_missing_day_does_not_certify_acceptance(self):
        self.assertEqual(daily_judy_acceptance_snapshot(None,"2027-01-01",100000,1)["status"],"not_observed")
    def test_daily_observation_keeps_inbox_and_public_separate(self):
        row={"schema":1,"day":"2027-01-01","timezone":"America/Chicago","source":"natural_judy_governance","commercialAcceptance":False,"wholeRequestClearance":False,
             "firstSettledAt":1000,"lastSettledAt":2000,"cycles":2,"checkedCycles":2,"allOwnersObservedCycles":2,"admission":[],"factory":[],
             "publication":[{"id":"recAAAAAAAAAAAAAA","disposition":"published"},{"id":"recBBBBBBBBBBBBBB","disposition":"delivered_to_inbox"}]}
        result=daily_judy_acceptance_snapshot(row,"2027-01-01",3000,1)
        self.assertEqual(result["publications"],1)
        self.assertEqual(result["inboxDeliveries"],1)
        self.assertFalse(result["commercialAcceptance"])


def activity_snapshot(records, now, release_at, tracked_factory_ids=None):
    def time_value(v):
        return v if integer(v) and 0<v<=now else None
    def metric(v):
        return v if integer(v) else None
    def rec(v):
        return isinstance(v,str) and re.fullmatch(r"rec[A-Za-z0-9]{14}",v) is not None
    source={}
    for lane in ACTIVITY_LANES:
        row=records.get(lane)
        if not isinstance(row,dict):
            source[lane]={"status":"unavailable"};continue
        state=safe_status(row)
        r=row.get("lastReceipt")
        n=r.get("native") if isinstance(r,dict) and isinstance(r.get("native"),dict) else {}
        at=time_value(r.get("at")) if state.get("receiptMatchesSettledSlot") else None
        dead=row.get("deadClaim")
        if isinstance(dead,dict) and integer(dead.get("slot")) and time_value(dead.get("startedAt")) is not None and time_value(dead.get("releasedAt")) is not None and dead["startedAt"]<=dead["releasedAt"] and integer(row.get("lastSlot")) and dead["slot"]<=row["lastSlot"]:
            state["lastDeadClaimRelease"]={k:dead[k] for k in ("slot","startedAt","releasedAt")}
        reconciliation=row.get("settlementReconciledSlot")
        if integer(reconciliation) and integer(row.get("lastSlot")) and 0<=reconciliation<=now//60000:
            state["lastReconciledSettlementSlot"]=reconciliation
        pending=row.get("pendingSettlement")
        claim=row.get("inFlight")
        if isinstance(pending,dict) and pending.get("schema")==1 and isinstance(claim,dict) and isinstance(pending.get("receipt"),dict):
            receipt=pending["receipt"]
            state["returnedReceiptAwaitingSettlement"]=bool(pending.get("token") and pending["token"]==claim.get("token") and pending.get("startedAt")==claim.get("startedAt") and receipt.get("owner")==row.get("owner")=="agent" and receipt.get("epoch")==row.get("epoch")==2 and receipt.get("slot")==claim.get("slot")==row.get("lastSlot") and time_value(receipt.get("at")) is not None and time_value(claim.get("startedAt")) is not None and receipt["at"]>=claim["startedAt"] and receipt.get("outcome") in ("returned","blocked_before_execution"))
        state["lastSettledAt"]=at
        state["fresh"]=at is not None and now-at<600000
        state["afterRelease"]=at is not None and at>=release_at
        state["status"]="in_flight_unsettled" if state.get("inFlight") else "recent_settlement" if state["fresh"] and state.get("receiptOutcome")=="returned" and state["nativeStatus"] not in ("unknown","busy","unavailable","scope_or_health_unverified","unverified","scan_unavailable","not_executed") else "stale_or_unverified"
        allowed={"asset_ready_ideas":("examined","queued","errors"),"stuck_production":("scanned","examined","attempted","confirmedPromoted","deferred","scopeWithheld"),
                 "failed":("eligible","examined","attempted"),"past_due":("eligible","committed")}
        state["nativeCounts"]={k:metric(n.get(k)) for k in allowed[lane] if metric(n.get(k)) is not None} if at is not None else {}
        source[lane]=state
    q=records.get("quality"); quality={"status":"not_observed"}
    if isinstance(q,dict) and q.get("schema")==1 and isinstance(q.get("lastAttempt"),dict) and isinstance(q.get("cases"),list) and len(q["cases"])<=128:
        attempt=q["lastAttempt"]; settled=time_value(attempt.get("settledAt"));started=time_value(attempt.get("startedAt"))
        if settled is not None and started is not None and started<=settled and attempt.get("status") in ("checked","unavailable"):
            scan=q.get("lastScan")
            scan_time=time_value(scan.get("checkedAt")) if isinstance(scan,dict) else None
            ids={v.get("requestId") for v in q["cases"] if isinstance(v,dict) and rec(v.get("requestId"))}
            quality={"status":attempt["status"],"settledAt":settled,"afterRelease":settled>=release_at,
                     "fresh":now-settled<600000,"lastSuccessfulScanAt":scan_time,"distinctRetainedRequestIds":len(ids),
                     "coverageLimited":q.get("coverageLimited") is True,"independentExitProofConnected":False}
            review_states=("exact_identity_unverified","open_or_blocked","progress_requires_independent_proof","independent_fanout_stage_verified")
            reviewed=[v for v in q["cases"] if isinstance(v,dict) and time_value(v.get("lastReinspectionAt")) is not None and v.get("reinspectionStatus") in review_states]
            quality["retainedCaseReinspection"]={"retainedCases":len(q["cases"]),"exactReinspectedCases":len(reviewed),"remainingUninspectedCases":len(q["cases"])-len(reviewed),"dispositions":{s:sum(v["reinspectionStatus"]==s for v in reviewed) for s in review_states},"routingOwners":{o:sum(v.get("reinspectionOwner")==o for v in reviewed) for o in ("stuck_production","failed","factory_approval_recovery","quality_agent")},"wholeRequestClearance":False}
            quality["governance"]=quality_governance_snapshot(q,now,release_at)
            quality["independentExitProofConnected"]=quality["governance"].get("independentVerification",{}).get("status")=="connected"
            if attempt["status"]=="checked" and scan_time is not None and started<=scan_time<=settled:
                quality["sampleCounts"]={k:metric(scan.get(k)) for k in ("scanned","repairRequired","verificationRequired","findings","priorFactoryReview","independentlyReadyForApproval")}
    f=records.get("factory"); factory={"status":"not_observed"}
    if isinstance(f,dict) and f.get("schema")==1 and isinstance(f.get("proofs"),list) and len(f["proofs"])<=32:
        proofs=f["proofs"]
        valid=all(isinstance(p,dict) and all(rec(p.get(k)) for k in ("requestId","ideaId","profileId")) and time_value(p.get("verifiedAt")) is not None and isinstance(p.get("outputIds"),list) and 0<len(p["outputIds"])<=20 and all(rec(i) for i in p["outputIds"]) and len(set(p["outputIds"]))==len(p["outputIds"]) for p in proofs)
        if valid and len({p["requestId"] for p in proofs})==len(proofs):
            factory={"status":"verified_saved_plan_readback" if proofs else "not_observed","distinctRequests":len(proofs),
                "uniqueOutputIds":len({i for p in proofs for i in p["outputIds"]}),
                "latestVerifiedAt":max((p["verifiedAt"] for p in proofs),default=None),
                "afterRelease":any(p["verifiedAt"]>=release_at for p in proofs),"separateRuntimeVerified":False,"creativeQaVerified":False}
    d=records.get("overdue"); overdue={"status":"not_observed"}
    if isinstance(d,dict) and d.get("schema")==1 and time_value(d.get("observedAt")) is not None and isinstance(d.get("entries"),list) and len(d["entries"])<=256 and isinstance(d.get("resolved"),list) and len(d["resolved"])<=32:
        entries={e["id"]:e for e in d["entries"] if isinstance(e,dict) and rec(e.get("id"))}
        overdue={"status":"observed","observedAt":d["observedAt"],"openUniqueOutputs":len(entries),
                 "awaitingVerification":sum(e.get("state")=="verification_required" for e in entries.values()),
                 "recentVerifiedExits":len({e["id"] for e in d["resolved"] if isinstance(e,dict) and rec(e.get("id")) and time_value(e.get("resolvedAt")) is not None})}
    run=records.get("ready_run"); hint=records.get("capacity_hint")
    ready={"status":"not_observed"};capacity={"status":"not_observed"}
    if isinstance(run,dict) and run.get("schema")=="studio.ready-production.cron.1":
        selected=run.get("selected")
        if isinstance(selected,list) and len(selected)<=8 and all(rec(i) for i in selected) and len(selected)==len(set(selected)):
            ready={"status":"observed","selectedUniqueIdeas":len(selected),"claimed":metric(run.get("claimed"))}
            denials=run.get("admission_deferrals")
            if isinstance(denials,list) and len(denials)<=8:
                ready["globalCapacityDeferredUniqueIdeas"]=len({d["idea_id"] for d in denials if isinstance(d,dict) and d.get("idea_id") in selected and d.get("reason")=="global_capacity"})
            evidence=run.get("selected_handoff_sla")
            statuses=("within_target","late","awaiting_entry_verification","deadline_passed_entry_unverified","unknown")
            if isinstance(evidence,dict) and evidence.get("scope")=="selected_queue_snapshots_only" and evidence.get("selected")==len(selected) and isinstance(evidence.get("jobs"),list) and len(evidence["jobs"])==len(selected) and all(isinstance(j,dict) and rec(j.get("idea_id")) and j.get("status") in statuses for j in evidence["jobs"]) and {j["idea_id"] for j in evidence["jobs"]}==set(selected):
                counts={k:sum(j["status"]==k for j in evidence["jobs"]) for k in statuses}
                if all(evidence.get(k)==v for k,v in counts.items()):ready["selectedSlaCounts"]=counts
    if isinstance(hint,dict) and hint.get("schema")=="studio.ready-capacity-retry.1" and rec(hint.get("idea_id")) and time_value(hint.get("denied_at_ms")) is not None and hint.get("retry_at_ms")==hint["denied_at_ms"]+90000 and hint.get("expires_at_ms")==hint["denied_at_ms"]+155000:
        capacity={"status":"expired" if now>=hint["expires_at_ms"] else "retry_window_open" if now>=hint["retry_at_ms"] else "awaiting_original_retry",
            "deniedAt":hint["denied_at_ms"],"retryAt":hint["retry_at_ms"],"expiresAt":hint["expires_at_ms"],
            "candidateInLatestObservedRun":isinstance(run,dict) and run.get("capacity_retry_candidate")==hint["idea_id"]}
    # The bounded multi-profile hint preserves a singleton compatibility
    # projection; report all valid entries without exposing profile or Idea IDs.
    if isinstance(hint,dict) and isinstance(hint.get("entries"),list) and len(hint["entries"])<=4:
        entries=hint["entries"]
        if all(isinstance(e,dict) and e.get("schema")=="studio.ready-capacity-retry.1" and rec(e.get("idea_id")) and rec(e.get("profile_id")) and time_value(e.get("denied_at_ms")) is not None and e.get("retry_at_ms")==e["denied_at_ms"]+90000 and e.get("expires_at_ms")==e["denied_at_ms"]+155000 for e in entries) and len({e["profile_id"] for e in entries})==len(entries):
            capacity["retainedProfiles"]=len(entries)
            capacity["activeRetryWindows"]=sum(e["retry_at_ms"]<=now<e["expires_at_ms"] for e in entries)
            capacity["waitingOriginalRetry"]=sum(now<e["retry_at_ms"] for e in entries)
            capacity["expiredWindows"]=sum(now>=e["expires_at_ms"] for e in entries)
    if isinstance(run,dict) and ready.get("status")=="observed":
        ready["heartbeat"]=exact_queue_heartbeat_status(lambda:run,lambda:now)
        outcomes=bounded_dispatcher_outcomes(run)
        if outcomes.get("state")=="verified":
            ready["settledUniqueIdeas"]=len(outcomes["results"])
            ready["settledStages"]={stage:sum(r["stage"]==stage for r in outcomes["results"]) for stage in {r["stage"] for r in outcomes["results"]} if stage is not None}
    settlement=retained_dispatcher_settlement(run,now,release_at)
    if settlement:ready["retainedSettlement"]=settlement
    terminal={"status":"not_observed"}
    native=records.get("factory_terminal")
    if isinstance(native,dict) and native.get("schema")==1 and isinstance(native.get("entries"),list) and 0<len(native["entries"])<=24:
        entries=native["entries"]
        verified=("already_authoritative_success","authoritative_output_removed")
        queued=("one_bounded_retry_queued","verified_supabase_outage_retry_queued","verified_original_intent_retry_queued")
        if all(isinstance(e,dict) and integer(e.get("outputId")) and e["outputId"]>0 and time_value(e.get("at")) is not None and isinstance(e.get("outcome"),str) and re.fullmatch(r"[a-z_]{1,80}",e["outcome"]) for e in entries) and len({e["outputId"] for e in entries})==len(entries):
            terminal={"status":"native_recovery_observed","uniqueOutputIds":len(entries),"latestAt":max(e["at"] for e in entries),"afterRelease":any(e["at"]>=release_at for e in entries),"verifiedPriorDisposition":sum(e["outcome"] in verified for e in entries),"retryQueued":sum(e["outcome"] in queued for e in entries),"unresolvedOrRouted":sum(e["outcome"] not in verified+queued for e in entries)}
    invocation=native.get("lastInvocation") if isinstance(native,dict) else None
    if isinstance(invocation,dict) and invocation.get("source")=="natural_factory_cron" and invocation.get("status") in ("returned","degraded","disabled","unavailable"):
        start=time_value(invocation.get("startedAt"));settled=time_value(invocation.get("settledAt"))
        names=("indexedJobs","historicalJobs","dispatchedProfiles","receiptChecks","terminalAttempts","terminalReturns","errors")
        if start and settled and start<=settled and all(integer(invocation.get(k)) and 0<=invocation[k]<=2000 for k in names) and invocation["dispatchedProfiles"]<=5 and invocation["terminalAttempts"]<=4 and invocation["terminalReturns"]<=invocation["terminalAttempts"]:
            terminal["invocation"]={"status":invocation["status"],"settledAt":settled,"fresh":now-settled<600000,"afterRelease":settled>=release_at,**{k:invocation[k] for k in names}}
    coordinator={"status":"not_observed"}
    health=records.get("coordinator")
    if isinstance(health,dict) and health.get("schema")==1 and health.get("source")=="private_coordinator_do_get_health" and time_value(health.get("capturedAt")) is not None and isinstance(health.get("agents"),list) and len(health["agents"])==len(ACTIVITY_LANES):
        captured=health["capturedAt"]
        agents=health["agents"]
        if all(isinstance(a,dict) and a.get("agent") in ACTIVITY_LANES and a.get("mode") in ("paused","shadow","action") and a.get("status") in ("paused","shadow","degraded") and (a["mode"]=="paused")== (a["status"]=="paused") and (a.get("heartbeatAt") is None or time_value(a["heartbeatAt"]) is not None and a["heartbeatAt"]<=captured) and (a.get("sourceObservedAt") is None or time_value(a["sourceObservedAt"]) is not None and time_value(a.get("heartbeatAt")) is not None and a["sourceObservedAt"]<=a["heartbeatAt"]) and (a["status"]!="shadow" or time_value(a.get("sourceObservedAt")) is not None and time_value(a.get("heartbeatAt")) is not None and captured-a["heartbeatAt"]<600000) for a in agents) and len({a["agent"] for a in agents})==len(ACTIVITY_LANES):
            rows=[{"agent":a["agent"],"mode":a["mode"],"status":a["status"],"heartbeatAt":a.get("heartbeatAt"),"fresh":a["mode"]!="paused" and time_value(a.get("heartbeatAt")) is not None and now-a["heartbeatAt"]<600000 and now-captured<600000} for a in agents]
            coordinator={"status":"recorded_actual_coordinator_health","capturedAt":captured,"afterRelease":captured>=release_at,"agents":rows,"freshAgents":sum(a["fresh"] for a in rows)}
    projection=factory_projection_snapshot(records.get("factory_projection"),now,release_at,tracked_factory_ids)
    return {"sourceNativeActivity":source,"quality":quality,"factory":factory,"factoryTerminalRecovery":terminal,"factoryProjection":projection,"overdue":overdue,"readyQueue":ready,"capacityRetryHint":capacity,
            "canonicalAdmissionSla":canonical_admission_snapshot(run,now,release_at),
            "handoffEntryProof":handoff_entry_snapshot(records.get("handoff_proof"),now,release_at),
            "retainedHandoffEntryProof":handoff_entry_snapshot(records.get("handoff_proof"),now,0),
            "coordinatorHealth":coordinator,"targetDurableObjectHeartbeatVerified":coordinator.get("freshAgents")==len(ACTIVITY_LANES),"supabaseReads":0,"providerWrites":0}

def heartbeat_watch_snapshot(records, now, release_at):
    # Exactly six independent heartbeat states; preserve old five-row receipts. A fresh reporting timestamp
    # cannot manufacture fresh source execution; no native work replay.
    actual=activity_snapshot({"coordinator":records.get("coordinator"),"quality":records.get("quality"),"factory_terminal":records.get("factory_terminal")},now,release_at)
    ids=set(ACTIVITY_LANES)|{"quality","factory"}
    watch=records.get("watchdog")
    statuses={"healthy","missing","stale","degraded","paused","unavailable"}
    rows=watch.get("agents") if isinstance(watch,dict) and watch.get("schema")==1 else None
    def stamp(v):return integer(v) and 0<v<=now
    valid=isinstance(rows,list) and len(rows) in (5,6) and all(isinstance(a,dict) and a.get("id") in ids and a.get("status") in statuses and stamp(a.get("changedAt")) and all(a.get(k) is None or stamp(a[k]) and a[k]<=a["changedAt"] for k in ("detectedAt","escalatedAt","lastRecoveryAt","lastRecoveryHeartbeatAt")) for a in rows) and {a["id"] for a in rows} in (ids,ids-{"factory"})
    watch_by_id={a["id"]:a for a in rows} if valid else {}
    health=actual["coordinatorHealth"]
    raw=records.get("coordinator") or {}
    raw_agents={a["agent"]:a for a in raw.get("agents",[]) if isinstance(a,dict) and a.get("agent") in ids} if isinstance(raw,dict) and isinstance(raw.get("agents"),list) else {}
    result=[]
    for a in health.get("agents",[]):
        obs=raw_agents.get(a["agent"],{}).get("sourceObservedAt")
        fresh_source=stamp(obs) and now-obs<600000
        status="paused" if a["mode"]=="paused" else "missing" if a["heartbeatAt"] is None else "stale" if not a["fresh"] else "degraded" if a["status"]!="shadow" or not fresh_source else "healthy"
        result.append({"id":a["agent"],"status":status,"heartbeatAt":a["heartbeatAt"],"afterRelease":stamp(a["heartbeatAt"]) and a["heartbeatAt"]>=release_at})
    for lane in ACTIVITY_LANES:
        if not any(a["id"]==lane for a in result):result.append({"id":lane,"status":"unavailable","heartbeatAt":None,"afterRelease":False})
    q=actual["quality"]; qa=q.get("settledAt")
    q_status="unavailable" if not stamp(qa) else "stale" if not q.get("fresh") else "healthy" if q.get("status")=="checked" and "sampleCounts" in q else "degraded"
    result.append({"id":"quality","status":q_status,"heartbeatAt":qa,"afterRelease":stamp(qa) and qa>=release_at})
    fi=actual["factoryTerminalRecovery"].get("invocation",{})
    fa=fi.get("settledAt")
    f_status="missing" if not stamp(fa) else "paused" if fi.get("status")=="disabled" else "stale" if not fi.get("fresh") else "healthy" if fi.get("status")=="returned" else "degraded"
    result.append({"id":"factory","status":f_status,"heartbeatAt":fa,"afterRelease":stamp(fa) and fa>=release_at})
    for a in result:
        recorded=watch_by_id.get(a["id"],{})
        a["watchdogStatus"]=recorded.get("status")
        a["watchdogChangedAt"]=recorded.get("changedAt")
        a["lastRecoveryAt"]=recorded.get("lastRecoveryAt")
    return {"watchdogRecorded":bool(valid),"watchdogAfterRelease":bool(valid and all(a["changedAt"]>=release_at for a in rows)),
            "healthyAgents":sum(a["status"]=="healthy" for a in result),
            "allFiveFreshAfterRelease":bool(all(a["status"]=="healthy" and a["afterRelease"] for a in result if a["id"]!="factory")),
            "allSixFreshAfterRelease":bool(len(result)==6 and all(a["status"]=="healthy" and a["afterRelease"] for a in result)),
            "agents":result,"supabaseReads":0,"providerWrites":0}

class HeartbeatWatchTests(unittest.TestCase):
    def test_five_real_receipts_and_watchdog_not_synthetic(self):
        now=1798450000000
        records={"coordinator":{"schema":1,"source":"private_coordinator_do_get_health","capturedAt":now-100,
            "agents":[{"agent":a,"mode":"action","status":"shadow","heartbeatAt":now-200,"sourceObservedAt":now-300} for a in ACTIVITY_LANES]},
            "quality":{"schema":1,"lastAttempt":{"startedAt":now-300,"settledAt":now-100,"status":"checked"},"lastScan":{"checkedAt":now-200,"scanned":0},"cases":[]},
            "watchdog":{"schema":1,"agents":[{"id":a,"status":"healthy","changedAt":now-50,"detectedAt":None,"escalatedAt":None,"lastRecoveryAt":None,"lastRecoveryHeartbeatAt":None} for a in (*ACTIVITY_LANES,"quality")]}}
        out=heartbeat_watch_snapshot(records,now,now-1000)
        self.assertTrue(out["allFiveFreshAfterRelease"]);self.assertTrue(out["watchdogAfterRelease"]);self.assertEqual(out["healthyAgents"],5)
        records["coordinator"]["agents"][0]["status"]="degraded"
        out=heartbeat_watch_snapshot(records,now,now-1000)
        self.assertFalse(out["allFiveFreshAfterRelease"]);self.assertEqual(out["healthyAgents"],4)
        records["quality"]=None
        self.assertEqual(heartbeat_watch_snapshot(records,now,now-1000)["healthyAgents"],3)
        records["watchdog"]["agents"].pop()
        self.assertFalse(heartbeat_watch_snapshot(records,now,now-1000)["watchdogRecorded"])

# Exact lifecycle joins: a bounded observation, never a repair or a corpus census.
LIFECYCLE_TRACKED_IDEAS=("recS9GV9ms75ehocg","recqL0Jr2NpVAGMCL")

def durable_job_entry_snapshot(job,now):
    # Existing dispatcher CAS contains the canonical Promoted entry alongside
    # its original authoritative clock. Recompute without inventing timestamps,
    # treating a missing or changed revision as unknown, not a completed SLA.
    if not isinstance(job,dict) or job.get("schema")!="studio.ready-production.1":return None
    c=job.get("handoff_clock");e=job.get("handoff_entry")
    if not isinstance(c,dict) or not isinstance(e,dict):return None
    def rec(v):return isinstance(v,str) and IDEA_ID.fullmatch(v) is not None
    def instant(v):
        if not isinstance(v,str) or not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|\+00:00)",v):return None
        try:return datetime.fromisoformat(v.replace("Z","+00:00"))
        except ValueError:return None
    def ids(v,max_size,valid):return isinstance(v,list) and 0<len(v)<=max_size and all(valid(x) for x in v) and len(set(v))==len(v)
    idea=job.get("idea_id");profile=job.get("profile_id");request=job.get("production_request_id");revision=c.get("selection_revision")
    if not all(rec(v) for v in (idea,profile,request,e.get("content_item_id"))) or not isinstance(revision,str) or not re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}",revision):return None
    if (c.get("schema")!="studio.idea-handoff-clock.1" or c.get("idea_id")!=idea or c.get("profile_id")!=profile or
        e.get("schema")!="studio.idea-production-entry.1" or e.get("source")!="canonical_promoted_complete_fanout" or
        e.get("idea_id")!=idea or e.get("profile_id")!=profile or e.get("request_id")!=request or e.get("selection_revision")!=revision or
        not integer(e.get("output_count")) or not 1<=e["output_count"]<=20):return None
    source=c.get("source");direct=source in ("direct_vibe_upload","direct_finished_video_upload")
    if direct:
        if c.get("authorization_type")!="authenticated_direct_upload" or c.get("request_id")!=request or job.get("selected_photo_revision") or not ids(c.get("master_asset_ids"),20,lambda v:isinstance(v,str) and re.fullmatch(r"[A-Za-z0-9_-]{1,80}",v) is not None):return None
    elif source=="selected_vo_acceptance":
        if c.get("request_id")!=request or job.get("selected_photo_revision")!=revision:return None
    elif source in ("photo_wait_ready","native_selected_ready","library_selection_ready","storyboard_acceptance","automatic_ez_acceptance"):
        if job.get("selected_photo_revision") or not ids(c.get("selected_ids"),50,rec) or (c.get("request_id")!=request and not (source in ("native_selected_ready","library_selection_ready") and c.get("request_id") is None)):return None
    else:return None
    a=instant(c.get("authorized_at" if direct else "approved_at"));b=instant(c.get("armed_at"));eligible=instant(c.get("eligible_at"));deadline=instant(c.get("deadline_at"));entered=instant(e.get("entered_production_at"))
    if any(t is None for t in (a,b,eligible,deadline,entered)) or (direct and b<a) or eligible!=max(a,b) or deadline-eligible!=timedelta(minutes=30) or entered<eligible or entered.timestamp()*1000>now:return None
    delta=entered-eligible;us=(delta.days*86400+delta.seconds)*1000000+delta.microseconds
    return {"status":"within_target" if us<=1800000000 else "late","eligible_at":c["eligible_at"],"entered_production_at":e["entered_production_at"],"elapsed_ms":us/1000,
        "outputCount":e["output_count"],"source":"canonical_entry_copied_to_durable_job"}

def exact_aged_monitor_shape(job,now):
    # Read-only mirror of current readyMaterializedMonitor/monitorHint predicates.
    # This is hint eligibility only; it is not a claim or governor authorization.
    def rec(v):return isinstance(v,str) and IDEA_ID.fullmatch(v) is not None
    report={"eligibleForHint":False,"reason":"unverified"}
    for name,key in (("profile_id","profileId"),("production_request_id","requestId")):
        if rec(job.get(name)):report[key]=job[name]
    due=job.get("next_attempt_ms");attempts=job.get("attempts")
    if integer(due) and due>=0:report["nextAttemptAt"]=due
    if integer(attempts) and attempts>=0:report["attempts"]=attempts
    update=job.get("updated_at")
    try:
        stamp=int(datetime.fromisoformat(update.replace("Z","+00:00")).timestamp()*1000) if isinstance(update,str) else None
    except ValueError:stamp=None
    if stamp and stamp<=now:report["updatedAt"]=stamp
    for invalid,reason in (
        (job.get("status")!="awaiting_review" or job.get("stage")!="production_render_qa","not_awaiting_render_qa"),
        ("owner" not in job or job.get("owner") is not None,"owner_not_explicitly_released"),
        (not integer(job.get("lease_expires_ms")) or job["lease_expires_ms"]!=0,"lease_not_explicitly_released"),
        (not rec(job.get("idea_id")) or not rec(job.get("profile_id")) or not rec(job.get("production_request_id")),"legacy_identity_unverified"),
        (not integer(attempts) or attempts<=0,"attempt_count_unverified"),
        (not integer(job.get("expected_output_count")) or not 0<job["expected_output_count"]<=20 or job.get("output_count")!=job["expected_output_count"],"materialized_plan_count_mismatch"),
        (job.get("missing_output_routes")!=[],"missing_routes_unverified"),
        (bool(job.get("completion_receipt_only_4874")),"receipt_only_restricted"),
        (not integer(due) or due<=0,"due_clock_unverified"),
        (integer(due) and due>now-15*60_000,"not_aged_15_minutes"),
        (stamp is None or stamp>now,"update_clock_unverified")):
        if invalid:return {**report,"reason":reason}
    return {**report,"eligibleForHint":True,"reason":"shape_and_age_verified"}

def lifecycle_receipt_snapshot(records, read_job, now, release_at):
    actual=activity_snapshot(records,now,release_at)
    retained=actual["retainedHandoffEntryProof"]
    rows=retained.get("withinTarget",[])+retained.get("late",[])
    proofs=(records.get("factory") or {}).get("proofs",[]) if actual["factory"]["status"]=="verified_saved_plan_readback" else []
    def timestamp(value):
        try:
            if not isinstance(value,str) or not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|\+00:00)",value):return None
            t=datetime.fromisoformat(value.replace("Z","+00:00")).timestamp()*1000
            return t if 0<t<=now else None
        except ValueError:return None
    def rec(value):return isinstance(value,str) and IDEA_ID.fullmatch(value) is not None
    def matching_boundary(row):
        return any(p["ideaId"]==row["idea_id"] and p["requestId"]==row["request_id"] and p["profileId"]==row["profile_id"] and len(p["outputIds"])==row["output_count"] and p["verifiedAt"]>=timestamp(row["entered_production_at"]) for p in proofs)
    # At most one additional observed successful candidate; never enumerate IDs.
    candidates=sorted(retained.get("withinTarget",[]),key=lambda r:(matching_boundary(r),timestamp(r["entered_production_at"])>=release_at,timestamp(r["entered_production_at"])),reverse=True)
    # Use one positive natural candidate if the aggregate was absent, not
    # arbitrary history. A durable exact job must independently prove entry.
    run=records.get("ready_run") or {}; selected_positive=[]
    if actual["readyQueue"].get("selectedSlaCounts",{}).get("within_target",0)>0:
        selected_positive=[j["idea_id"] for j in run["selected_handoff_sla"]["jobs"] if j["status"]=="within_target"]
    previous=actual["readyQueue"].get("retainedSettlement") or {}
    if previous.get("fresh") and previous.get("afterRelease") and previous.get("selectedSlaCounts",{}).get("within_target",0)>0:
        selected_positive += [j["idea_id"] for j in run["last_selected_settlement"]["selected_handoff_sla"]["jobs"] if j["status"]=="within_target"]
    # The selection snapshot precedes processing. A job selected while
    # awaiting entry can become promoted in that same settled dispatch.
    # Nominate only a fresh, post-release, exact returned result; verify
    # the canonical entry and saved plan on the one existing exact read.
    settled_candidates=[]
    def eligible_settled(row,summary):
        if not summary or not summary.get("fresh") or not summary.get("afterRelease") or not summary.get("selectedSlaCounts"):return []
        outcomes=bounded_dispatcher_outcomes(row)
        if outcomes.get("state")!="verified":return []
        entered={r["id"] for r in outcomes["results"] if r["status"] in ("awaiting_review","completed")}
        return [j["idea_id"] for j in row["selected_handoff_sla"]["jobs"] if j["idea_id"] in entered and j["status"] in ("awaiting_entry_verification","deadline_passed_entry_unverified")]
    if isinstance(run,dict):
        current={k:v for k,v in run.items() if k!="last_selected_settlement"}
        current_summary=retained_dispatcher_settlement({**current,"last_selected_settlement":current},now,release_at)
        settled_candidates+=eligible_settled(current,current_summary)
        settled_candidates+=eligible_settled(run.get("last_selected_settlement") or {},previous)
    candidates_ids=[r["idea_id"] for r in candidates]+settled_candidates+selected_positive+[p["ideaId"] for p in sorted(proofs,key=lambda p:p["verifiedAt"],reverse=True)]
    extra=next((i for i in candidates_ids if i not in LIFECYCLE_TRACKED_IDEAS),None)
    selected=[*LIFECYCLE_TRACKED_IDEAS,*([extra] if extra else [])]
    # At most four exact current selection hints, not a queue scan or claims. Keep the
    # existing natural SLA nominee and historical acceptance readbacks intact.
    monitor=aged_monitor_snapshot(records.get("aged_monitor_hint"),now)
    hints=sorted(monitor.get("hints",[]),key=lambda r:(r["dueAt"],r["ideaId"]))[:4] if monitor.get("status")=="selection_hints_only" else []
    hint_by_id={h["ideaId"]:h for h in hints}
    selected+=[h["ideaId"] for h in hints if h["ideaId"] not in selected]
    reports=[]
    for idea in selected:
        try: job=read_job(idea)
        except (ValueError,KeyError,TypeError,AttributeError):job=None
        report={"ideaId":idea,"state":"unavailable","factoryBoundary":"not_observed","timingAndCompletePlanVerified":False,"currentFactoryCards":None}
        if not isinstance(job,dict) or job.get("idea_id")!=idea:
            reports.append(report);continue
        report["state"]="observed"
        report["agedMonitorEligibility"]=exact_aged_monitor_shape(job,now)
        hint=hint_by_id.get(idea)
        if hint:
            matched=job.get("production_request_id")==hint["requestId"] and job.get("profile_id")==hint["profileId"] and job.get("expected_output_count")==hint["outputCount"]
            report["agedMonitorHint"]={"sameRequestAndPlan":matched,"sameDueClock":matched and job.get("next_attempt_ms")==hint["dueAt"],"hintDueAt":hint["dueAt"],"hintPastDueMs":hint["pastDueMs"],"selectionOnly":True}
        for name in ("status","stage","last_admission_denial","plan_check_reason"):
            v=job.get(name);report[name]=v if isinstance(v,str) and re.fullmatch(r"[a-z_]{1,80}",v) else None
        for name in ("expected_output_count","output_count","consecutive_admission_deferrals"):
            v=job.get(name);report[name]=v if integer(v) and v>=0 else None
        for name in ("missing_output_routes","pending_output_routes"):
            v=job.get(name);report[name+"_count"]=len(v) if isinstance(v,list) and len(v)<=20 else None
        request=job.get("production_request_id");profile=job.get("profile_id")
        if rec(request):report["requestId"]=request
        if not rec(request) or not rec(profile):
            reports.append(report);continue
        entry_proof=durable_job_entry_snapshot(job,now)
        if entry_proof:
            report["entrySla"]={**entry_proof,"afterRelease":timestamp(entry_proof["entered_production_at"])>=release_at}
        boundary=job.get("factory_boundary_receipt")
        ids=boundary.get("output_ids") if isinstance(boundary,dict) else None
        at=timestamp(boundary.get("verified_at")) if isinstance(boundary,dict) else None
        verified=(isinstance(boundary,dict) and boundary.get("schema")=="studio.factory-boundary.1" and boundary.get("source")=="complete_saved_plan_readback"
            and boundary.get("idea_id")==idea and boundary.get("request_id")==request and boundary.get("profile_id")==profile and at is not None
            and job.get("status")=="completed" and job.get("stage")==job.get("completed_reason")=="awaiting_final_approval"
            and job.get("plan_check_reason")=="all_planned_outputs_factory_ready"
            and isinstance(ids,list) and 0<len(ids)<=20 and all(rec(i) for i in ids) and len(set(ids))==len(ids)
            and integer(job.get("expected_output_count")) and integer(job.get("output_count"))
            and len(ids)==job["expected_output_count"]==job["output_count"] and job.get("missing_output_routes")==[] and job.get("pending_output_routes")==[])
        if not verified:
            report["factoryBoundary"]="completion_evidence_unavailable" if job.get("status")=="completed" else "not_verified"
            obs=job.get("downstream_publication_observation")
            if isinstance(obs,dict):
                out=obs.get("output_ids"); at_obs=timestamp(obs.get("observed_at"))
                if (obs.get("schema")=="studio.production-downstream-observation.1"
                    and obs.get("source")=="complete_saved_plan_rendered_canonical_published"
                    and obs.get("idea_id")==idea and obs.get("request_id")==request and obs.get("profile_id")==profile
                    and obs.get("factory_receipt_verified") is False and obs.get("provider_publication_verified") is False
                    and at_obs is not None and job.get("status")=="completed" and job.get("stage")=="downstream_verification"
                    and job.get("completed_reason")=="production_complete_downstream_unverified"
                    and job.get("plan_check_reason")=="all_planned_outputs_rendered_canonical_published"
                    and isinstance(out,list) and 0<len(out)<=20 and all(rec(i) for i in out) and len(set(out))==len(out)
                    and len(out)==job.get("expected_output_count")==job.get("output_count")
                    and job.get("missing_output_routes")==[] and job.get("pending_output_routes")==[]):
                    report["downstreamObservation"]={"status":"production_monitor_complete_downstream_unverified",
                        "observedAt":obs["observed_at"],"outputIds":sorted(out),"afterRelease":at_obs>=release_at,
                        "factoryReceiptVerified":False,"providerPublicationVerified":False}
            reports.append(report);continue
        report.update(factoryBoundary="verified_complete_saved_plan",factoryVerifiedAt=boundary["verified_at"],verifiedOutputs=len(ids))
        aggregate=[p for p in proofs if p["requestId"]==request]
        report["aggregateCorroborates"]=len(aggregate)==1 and aggregate[0]["ideaId"]==idea and aggregate[0]["profileId"]==profile and set(aggregate[0]["outputIds"])==set(ids)
        # A current Needs Eyes sample is independent positive membership only.
        raw=records.get("factory_projection")
        projection=factory_projection_snapshot(raw,now,release_at,ids)
        if projection["status"]=="verified_positive_server_card_membership" and projection["observedAt"]>=at:
            cards=[p for p in raw["sample"] if p["requestId"]==request and p["recordId"] in ids]
            report["currentFactoryCards"]={"matched":len(cards),"expected":len(ids),"outputNumbers":sorted(p["outputNumber"] for p in cards),"observedAt":projection["observedAt"],"coverageLimited":projection["coverageLimited"]}
        entry=job.get("handoff_entry");clock=job.get("handoff_clock")
        matched=[r for r in rows if r["idea_id"]==idea and r["request_id"]==request and r["profile_id"]==profile and r["output_count"]==len(ids)
            and timestamp(r["entered_production_at"])<=at and isinstance(entry,dict) and isinstance(clock,dict)
            and entry.get("schema")=="studio.idea-production-entry.1" and entry.get("source")=="canonical_promoted_complete_fanout"
            and all(entry.get(k)==r[k] for k in ("idea_id","profile_id","request_id","selection_revision","content_item_id","entered_production_at","output_count"))
            and all(clock.get(k)==r[k] for k in ("idea_id","profile_id","selection_revision","source","armed_at","eligible_at"))
            and clock.get("request_id") in (None,request)
            and clock.get("authorized_at" if r["source"].startswith("direct_") else "approved_at")==r.get("authorized_at" if r["source"].startswith("direct_") else "approved_at")]
        if len(matched)==1:
            r=matched[0];report["entrySla"]={k:r[k] for k in ("status","eligible_at","entered_production_at","elapsed_ms")}
            report["entrySla"]["afterRelease"]=timestamp(r["entered_production_at"])>=release_at
            report["timingAndCompletePlanVerified"]=r["status"]=="within_target"
        elif entry_proof and not any(r["request_id"]==request and r["selection_revision"]==entry["selection_revision"] for r in rows):
            report["timingAndCompletePlanVerified"]=entry_proof["status"]=="within_target" and entry_proof["outputCount"]==len(ids) and timestamp(entry_proof["entered_production_at"])<=at
        reports.append(report)
    return {"scope":"two_historically_deferred_ideas_plus_at_most_one_natural_positive_and_four_exact_aged_monitors",
        "exactJobReads":len(selected),"trackedJobs":reports,"retainedEntryProof":retained,"postReleaseEntryProof":actual["handoffEntryProof"],
        "factoryAggregate":actual["factory"],"readyQueue":actual["readyQueue"],"quality":actual["quality"],
        "factoryTerminalRecovery":actual["factoryTerminalRecovery"],"overdue":actual["overdue"],
        "sourceNativeActivity":actual["sourceNativeActivity"],"supabaseReads":0,"providerWrites":0}

class LifecycleReceiptTests(unittest.TestCase):
    def test_exact_aged_hints_add_at_most_four_distinct_read_only_jobs(self):
        now=1798443600000
        hints=[{"idea_id":"recDDDDDDDDDDDDDD","profile_id":"recBBBBBBBBBBBBBB","request_id":"recAAAAAAAAAAAAAA","due_at_ms":now-3600000,"output_count":3},
               {"idea_id":"recEEEEEEEEEEEEEE","profile_id":"recCCCCCCCCCCCCCC","request_id":"recFFFFFFFFFFFFFF","due_at_ms":now-2700000,"output_count":2},
               {"idea_id":"recGGGGGGGGGGGGGG","profile_id":"recHHHHHHHHHHHHHH","request_id":"recIIIIIIIIIIIIII","due_at_ms":now-1800000,"output_count":6},
               {"idea_id":"recJJJJJJJJJJJJJJ","profile_id":"recKKKKKKKKKKKKKK","request_id":"recLLLLLLLLLLLLLL","due_at_ms":now-900000,"output_count":6}]
        called=[]
        def read(idea):
            called.append(idea)
            h=next((r for r in hints if r["idea_id"]==idea),None)
            if not h:return None
            return {"idea_id":idea,"production_request_id":h["request_id"],"profile_id":h["profile_id"],"expected_output_count":h["output_count"],"output_count":h["output_count"],"next_attempt_ms":h["due_at_ms"] if idea==hints[0]["idea_id"] else now,"status":"awaiting_review","stage":"production_render_qa"}
        report=lifecycle_receipt_snapshot({"aged_monitor_hint":{"schema":1,"entries":hints}},read,now,now-10000)
        self.assertEqual(called,[*LIFECYCLE_TRACKED_IDEAS,*[h["idea_id"] for h in hints]])
        self.assertEqual(report["exactJobReads"],6)
        self.assertTrue(report["trackedJobs"][2]["agedMonitorHint"]["sameDueClock"])
        self.assertFalse(report["trackedJobs"][3]["agedMonitorHint"]["sameDueClock"])
        self.assertEqual(report["supabaseReads"],0);self.assertEqual(report["providerWrites"],0)
    def test_exact_monitor_shape_reports_legacy_identity_and_owned_generation(self):
        now=1798443600000
        row={"idea_id":LIFECYCLE_TRACKED_IDEAS[1],"profile_id":"recBBBBBBBBBBBBBB","production_request_id":"recAAAAAAAAAAAAAA","status":"awaiting_review","stage":"production_render_qa","owner":None,"lease_expires_ms":0,"attempts":54,"expected_output_count":3,"output_count":3,"missing_output_routes":[],"next_attempt_ms":now-3600000,"updated_at":datetime.fromtimestamp((now-3600000)/1000,timezone.utc).isoformat()}
        self.assertTrue(exact_aged_monitor_shape(row,now)["eligibleForHint"])
        for patch,reason in (({"profile_id":None},"legacy_identity_unverified"),({"owner":"private-owner"},"owner_not_explicitly_released"),({"lease_expires_ms":now+1000},"lease_not_explicitly_released"),({"missing_output_routes":["x"]},"missing_routes_unverified"),({"next_attempt_ms":now-1000},"not_aged_15_minutes"),({"completion_receipt_only_4874":"restricted"},"receipt_only_restricted")):
            result=exact_aged_monitor_shape({**row,**patch},now)
            self.assertFalse(result["eligibleForHint"]);self.assertEqual(result["reason"],reason);self.assertNotIn("private-owner",str(result))
        self.assertEqual(exact_aged_monitor_shape({k:v for k,v in row.items() if k!="owner"},now)["reason"],"owner_not_explicitly_released")

    def test_retained_dispatcher_distinguishes_inflight_and_settled(self):
        now=1798443600000;idea="recZZZZZZZZZZZZZZ"
        def iso(t):return datetime.fromtimestamp(t/1000,timezone.utc).isoformat().replace("+00:00","Z")
        row={"schema":"studio.ready-production.cron.1","status":"completed","stage":"finished","started_at":iso(now-90000),"updated_at":iso(now-40000),"selected":[idea],"claimed":1,"results":[{"idea_id":idea,"status":"awaiting_review","stage":"production_render_qa"}],"admission_deferrals":[],"selected_handoff_sla":{"scope":"selected_queue_snapshots_only","selected":1,"within_target":1,"late":0,"awaiting_entry_verification":0,"deadline_passed_entry_unverified":0,"unknown":0,"jobs":[{"idea_id":idea,"status":"within_target"}]}}
        raw={"schema":"studio.ready-production.cron.1","status":"running","stage":"draft_backfill","started_at":iso(now-60000),"updated_at":iso(now-50000),"last_selected_settlement":row}
        ready=activity_snapshot({"ready_run":raw},now,now-100000)["readyQueue"]
        self.assertEqual(ready["status"],"not_observed"); self.assertEqual(ready["retainedSettlement"]["settledUniqueIdeas"],1)
        self.assertTrue(ready["retainedSettlement"]["afterRelease"]);self.assertTrue(ready["retainedSettlement"]["fresh"])
        called=[]
        lifecycle_receipt_snapshot({"ready_run":raw},lambda i:called.append(i),now,now-100000)
        self.assertEqual(called,[*LIFECYCLE_TRACKED_IDEAS,idea])
        called.clear()
        lifecycle_receipt_snapshot({"ready_run":raw},lambda i:called.append(i),now,now-10000)
        self.assertEqual(called,list(LIFECYCLE_TRACKED_IDEAS))
        # Same-turn eligible entry nomination even if its pre-claim
        # snapshot was awaiting, not already within-target.
        h={**row["selected_handoff_sla"],"within_target":0,"awaiting_entry_verification":1,"jobs":[{"idea_id":idea,"status":"awaiting_entry_verification"}]}
        natural={**row,"selected_handoff_sla":h}
        called.clear()
        lifecycle_receipt_snapshot({"ready_run":{**raw,"last_selected_settlement":natural}},lambda i:called.append(i),now,now-100000)
        self.assertEqual(called,[*LIFECYCLE_TRACKED_IDEAS,idea])
        called.clear()
        lifecycle_receipt_snapshot({"ready_run":natural},lambda i:called.append(i),now,now-100000)
        self.assertEqual(called,[*LIFECYCLE_TRACKED_IDEAS,idea])
        called.clear()
        no_entry={**natural,"results":[{**row["results"][0],"status":"retry_wait"}]}
        lifecycle_receipt_snapshot({"ready_run":{**raw,"last_selected_settlement":no_entry}},lambda i:called.append(i),now,now-100000)
        self.assertEqual(called,list(LIFECYCLE_TRACKED_IDEAS))
        for bad in ({**row,"status":"running"},{**row,"selected":[idea,idea]},{**row,"updated_at":iso(now+1)},{**row,"started_at":iso(now-20000)}):
            self.assertIsNone(retained_dispatcher_settlement({**raw,"last_selected_settlement":bad},now,0))

    def test_durable_canonical_entry_and_factory_candidate_without_aggregate(self):
        now=1798443600000;idea="recZZZZZZZZZZZZZZ";profile="recPPPPPPPPPPPPPP";request="recRRRRRRRRRRRRRR";content="recCCCCCCCCCCCCCC";out="recOOOOOOOOOOOOOO";rev="12345678-1234-4123-8123-123456789abc"
        def iso(t):return datetime.fromtimestamp(t/1000,timezone.utc).isoformat()
        clock={"schema":"studio.idea-handoff-clock.1","source":"selected_vo_acceptance","idea_id":idea,"profile_id":profile,"request_id":request,"selection_revision":rev,"approved_at":iso(now-100000),"armed_at":iso(now-90000),"eligible_at":iso(now-90000),"deadline_at":iso(now+1710000)}
        entry={"schema":"studio.idea-production-entry.1","source":"canonical_promoted_complete_fanout","idea_id":idea,"profile_id":profile,"request_id":request,"selection_revision":rev,"content_item_id":content,"entered_production_at":iso(now-50000),"output_count":1}
        boundary={"schema":"studio.factory-boundary.1","source":"complete_saved_plan_readback","idea_id":idea,"profile_id":profile,"request_id":request,"output_ids":[out],"verified_at":iso(now-1000)}
        job={"schema":"studio.ready-production.1","idea_id":idea,"profile_id":profile,"production_request_id":request,"selected_photo_revision":rev,"status":"completed","stage":"awaiting_final_approval","completed_reason":"awaiting_final_approval","plan_check_reason":"all_planned_outputs_factory_ready","expected_output_count":1,"output_count":1,"missing_output_routes":[],"pending_output_routes":[],"factory_boundary_receipt":boundary,"handoff_entry":entry,"handoff_clock":clock}
        records={"factory":{"schema":1,"proofs":[{"ideaId":idea,"profileId":profile,"requestId":request,"outputIds":[out],"verifiedAt":now-1000}]}}
        called=[]
        def read(i):called.append(i);return job if i==idea else None
        r=lifecycle_receipt_snapshot(records,read,now,now-200000)
        self.assertEqual(called,[*LIFECYCLE_TRACKED_IDEAS,idea]);self.assertEqual(r["retainedEntryProof"]["status"],"not_observed")
        self.assertTrue(r["trackedJobs"][2]["timingAndCompletePlanVerified"]);self.assertEqual(r["trackedJobs"][2]["entrySla"]["elapsed_ms"],40000)
        self.assertEqual(r["trackedJobs"][2]["entrySla"]["source"],"canonical_entry_copied_to_durable_job")
        job["selected_photo_revision"]="wrong"
        self.assertNotIn("entrySla",lifecycle_receipt_snapshot(records,read,now,0)["trackedJobs"][2])
        self.assertFalse(lifecycle_receipt_snapshot(records,read,now,0)["trackedJobs"][2]["timingAndCompletePlanVerified"])
        job["selected_photo_revision"]=rev;job["factory_boundary_receipt"]=None
        self.assertEqual(lifecycle_receipt_snapshot(records,read,now,0)["trackedJobs"][2]["entrySla"]["status"],"within_target")
        self.assertFalse(lifecycle_receipt_snapshot(records,read,now,0)["trackedJobs"][2]["timingAndCompletePlanVerified"])

    def test_downstream_observation_is_not_factory_or_publisher_proof(self):
        now=1798443600000
        idea=LIFECYCLE_TRACKED_IDEAS[1]
        request="recAAAAAAAAAAAAAA";profile="recBBBBBBBBBBBBBB";ids=["recCCCCCCCCCCCCCC","recDDDDDDDDDDDDDD","recEEEEEEEEEEEEEE"]
        at=datetime.fromtimestamp((now-1000)/1000,timezone.utc).isoformat()
        job={"idea_id":idea,"production_request_id":request,"profile_id":profile,"status":"completed","stage":"downstream_verification","completed_reason":"production_complete_downstream_unverified",
             "plan_check_reason":"all_planned_outputs_rendered_canonical_published","expected_output_count":3,"output_count":3,"missing_output_routes":[],"pending_output_routes":[],
             "downstream_publication_observation":{"schema":"studio.production-downstream-observation.1","source":"complete_saved_plan_rendered_canonical_published","idea_id":idea,"request_id":request,
             "profile_id":profile,"output_ids":ids,"observed_at":at,"factory_receipt_verified":False,"provider_publication_verified":False}}
        read=lambda i:job if i==idea else None
        report=lifecycle_receipt_snapshot({},read,now,now-2000)["trackedJobs"][1]
        self.assertEqual(report["downstreamObservation"]["outputIds"],ids)
        self.assertEqual(report["factoryBoundary"],"completion_evidence_unavailable")
        self.assertFalse(report["timingAndCompletePlanVerified"])
        for k,v in [("output_ids",[ids[0]]*3),("factory_receipt_verified",True),("provider_publication_verified",True),("request_id","recFFFFFFFFFFFFFF")]:
            old=job["downstream_publication_observation"][k]
            job["downstream_publication_observation"][k]=v
            self.assertNotIn("downstreamObservation",lifecycle_receipt_snapshot({},read,now,now-2000)["trackedJobs"][1])
            job["downstream_publication_observation"][k]=old
    def test_join_complete_plan_timestamps_and_exact_factory_membership(self):
        now=1798443600000; a,b=LIFECYCLE_TRACKED_IDEAS
        request="recAAAAAAAAAAAAAA";profile="recBBBBBBBBBBBBBB";content="recCCCCCCCCCCCCCC"
        ids=["rec%014d"%n for n in range(1,7)]
        rev="12345678-1234-4123-8123-123456789abc"
        def iso(t):return datetime.fromtimestamp(t/1000,timezone.utc).isoformat().replace("+00:00","Z")
        clock={"idea_id":a,"profile_id":profile,"request_id":request,"selection_revision":rev,"source":"selected_vo_acceptance","approved_at":iso(now-120000),"armed_at":iso(now-100000),"eligible_at":iso(now-100000)}
        entry={"schema":"studio.idea-production-entry.1","source":"canonical_promoted_complete_fanout","idea_id":a,"profile_id":profile,"request_id":request,"selection_revision":rev,"content_item_id":content,"entered_production_at":iso(now-50000),"output_count":6}
        row={**clock,"status":"within_target","content_item_id":content,"entered_production_at":entry["entered_production_at"],"output_count":6,"elapsed_ms":50000,"observed_at":iso(now-49000)}
        boundary={"schema":"studio.factory-boundary.1","source":"complete_saved_plan_readback","idea_id":a,"profile_id":profile,"request_id":request,"output_ids":ids,"verified_at":iso(now-20000)}
        job={"idea_id":a,"profile_id":profile,"production_request_id":request,"status":"completed","stage":"awaiting_final_approval","completed_reason":"awaiting_final_approval","plan_check_reason":"all_planned_outputs_factory_ready","expected_output_count":6,"output_count":6,"missing_output_routes":[],"pending_output_routes":[],"factory_boundary_receipt":boundary,"handoff_clock":clock,"handoff_entry":entry,"owner":"private-token"}
        records={"handoff_proof":{"schema":1,"source":"canonical_promoted_write_response","within_target":[row],"late":[]},"factory":{"schema":1,"proofs":[{"ideaId":a,"requestId":request,"profileId":profile,"outputIds":ids,"verifiedAt":now-20000}]},"factory_projection":{"schema":1,"source":"authenticated_factory_desk_needs_eyes","observedAt":now-10000,"positiveCount":6,"coverageLimited":False,"sample":[{"recordId":i,"requestId":request,"outputNumber":n,"rowUpdatedAt":now-30000} for n,i in enumerate(ids,1)]}}
        calls=[]
        def read(i):
            calls.append(i);return job if i==a else None
        result=lifecycle_receipt_snapshot(records,read,now,now-200000)
        self.assertEqual(calls,[a,b]);r=result["trackedJobs"][0]
        self.assertTrue(r["timingAndCompletePlanVerified"]);self.assertEqual(r["verifiedOutputs"],6)
        self.assertEqual(r["currentFactoryCards"]["matched"],6);self.assertTrue(r["aggregateCorroborates"])
        self.assertNotIn("private-token",json.dumps(result))
        entry["selection_revision"]="87654321-1234-4123-8123-123456789abc"
        r=lifecycle_receipt_snapshot(records,read,now,0)["trackedJobs"][0]
        self.assertFalse(r["timingAndCompletePlanVerified"])
        records["factory_projection"]["sample"][0]["requestId"]=profile
        self.assertEqual(lifecycle_receipt_snapshot(records,read,now,0)["trackedJobs"][0]["currentFactoryCards"]["matched"],5)
        boundary["output_ids"]=[ids[0]]*6
        r=lifecycle_receipt_snapshot(records,read,now,0)["trackedJobs"][0]
        self.assertEqual(r["factoryBoundary"],"completion_evidence_unavailable")
        self.assertFalse(r["timingAndCompletePlanVerified"])

def main():
    if os.environ.get("GITHUB_REF")!="refs/heads/main" or os.environ.get("GITHUB_EVENT_NAME")!="push":
        raise ValueError("protected_context_required")
    m=json.load(open("deploy/recovery-priority-native-readback-4874.json",encoding="utf-8"))
    if m.get("schema")!=1 or m.get("operation")!="verify_native_priority_receipts_only" or m.get("phase") not in ("ideas_active","both_active") or m.get("required_cycles") not in (1,2):
        raise ValueError("invalid_marker")
    phase=m["phase"]; expected_source=m["expected_source_version"]; expected_target=m["expected_worker_version"]
    predue_proof=m.get("verify_past_due_agent_receipts") is True
    if m.get("verify_exact_idea_queue_heartbeat") is True and (m.get("verify_exact_idea_queue_only") is not True or m["required_cycles"]!=1):
        raise ValueError("exact_idea_heartbeat_mode_invalid")
    include_dispatcher_outcomes=m.get("verify_bounded_dispatcher_outcomes") is True
    if include_dispatcher_outcomes and (m.get("verify_exact_idea_queue_only") is not True
            or m.get("verify_exact_idea_queue_heartbeat") is not True or m["required_cycles"]!=1):
        raise ValueError("bounded_dispatcher_outcomes_scope_invalid")
    failed_legacy_proof=m.get("verify_failed_legacy_receipts_only") is True
    failed_agent_proof=m.get("verify_failed_agent_receipts_and_other_owners") is True
    if (failed_legacy_proof or failed_agent_proof) and (phase!="both_active" or m["required_cycles"]!=2 or predue_proof or (failed_legacy_proof and failed_agent_proof) or not integer(m.get("previous_failed_slot")) or any(k.startswith("verify_") and k not in ("verify_failed_legacy_receipts_only","verify_failed_agent_receipts_and_other_owners","verify_home_counts") and v is True for k,v in m.items())):
        raise ValueError("invalid_failed_proof_marker")
    if predue_proof and (phase!="both_active" or m["required_cycles"]!=2 or m.get("verify_exact_idea_queue_only") or m.get("verify_exact_priority_owners")):
        raise ValueError("invalid_predue_proof_marker")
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
            # Version UUIDs and traffic percentages are release metadata, not
            # credentials. Identify the mismatched lane without accepting it.
            actual=[{"version":v.get("version_id"),"percentage":v.get("percentage")} for v in vs[:4]
                    if isinstance(v,dict) and re.fullmatch(r"[a-f0-9-]{36}",str(v.get("version_id","")))
                    and type(v.get("percentage")) in (int,float)]
            print("PIN_MISMATCH_5787="+json.dumps({"lane":"source" if script==SOURCE else "target","expected":expected,"actual":actual,"versionCount":len(vs)},separators=(",",":")),flush=True)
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
    if m.get("verify_story_auth_sweep_only") is True:
        if phase!="both_active" or m["required_cycles"]!=1 or any(k.startswith("verify_") and k!="verify_story_auth_sweep_only" and v is True for k,v in m.items()):
            raise ValueError("invalid_story_auth_sweep_marker")
        # One fixed sanitized R2 object, no inventory scan, provider call,
        # synthetic scheduled invocation or writes.
        key="studio/state/quality/predue-story-auth-sweep-5787-v1.json"
        try: raw_sweep=get(prefix+quote(key,safe=""),8192)
        except (ValueError,KeyError,TypeError): raw_sweep=None
        observed=now_ms()
        checked=story_auth_sweep_snapshot(raw_sweep,observed,min_at)
        pins()
        report={"schema":1,"operation":"story_auth_sweep_only","sourceVersion":expected_source,
                "targetVersion":expected_target,"readbackObservedAt":observed,"minObservedAt":min_at,
                "r2GetCalls":1,**checked}
        with open("recovery-priority-native-readback-4874.json","w",encoding="utf-8") as out:json.dump(report,out,indent=2)
        print("EXACT_STORY_AUTH_SWEEP_5787="+json.dumps(report,separators=(",",":")),flush=True)
        return
    if m.get("verify_story_reservation_exact_lanes_only") is True:
        if phase!="both_active" or m["required_cycles"]!=1 or any(k.startswith("verify_") and k!="verify_story_reservation_exact_lanes_only" and v is True for k,v in m.items()):
            raise ValueError("invalid_story_reservation_exact_lane_marker")
        # Exactly two fixed private R2 snapshot GETs; no listing, DO mutation,
        # database, provider operation, renderer action or raw artifact fields.
        checked=[]
        for target in STORY_RESERVATION_LANE_TARGETS:
            key="studio/state/schedule-reservation-lanes/v1/"+quote(target[1]+"::instagram",safe="")+".json"
            try: raw_lane=get(prefix+quote(key,safe=""),131072)
            except (ValueError,KeyError,TypeError): raw_lane=None
            checked.append(exact_story_reservation_snapshot(raw_lane,target,now_ms(),min_at))
        observed=now_ms()
        pins()
        report={"schema":1,"operation":"story_reservation_exact_lanes_only","sourceVersion":expected_source,
                "targetVersion":expected_target,"observedAt":observed,"minObservedAt":min_at,
                "r2GetCalls":2,"r2Writes":0,"supabaseReads":0,"providerCalls":0,"targets":checked}
        with open("recovery-priority-native-readback-4874.json","w",encoding="utf-8") as out:json.dump(report,out,indent=2)
        print("EXACT_STORY_RESERVATION_LANES_5787="+json.dumps(report,separators=(",",":")),flush=True)
        return
    if m.get("verify_ap1c_exact_cursors_only") is True:
        if phase!="both_active" or m["required_cycles"]!=1 or any(k.startswith("verify_") and k!="verify_ap1c_exact_cursors_only" and v is True for k,v in m.items()):
            raise ValueError("invalid_exact_ap1c_cursor_marker")
        key,cap=ACTIVITY_KEYS["ap1c_cursor"]
        # At most five GETs of one exact private cursor, no bucket listing or
        # attempt invocation. Wait only for the naturally progressing lanes.
        for attempt in range(5):
            try: raw_cursor=get(prefix+quote(key,safe=""),cap)
            except (ValueError,KeyError,TypeError): raw_cursor=None
            observed=now_ms()
            snapshot=exact_ap1c_cursor_snapshot(raw_cursor,observed,min_at)
            if snapshot.get("bothExactDecisionsSettled") is True or attempt==4:break
            time.sleep(30)
        pins()
        report={"schema":1,"operation":"exact_ap1c_cursors_only","sourceVersion":expected_source,
                "targetVersion":expected_target,"observedAt":observed,"minObservedAt":min_at,
                "r2GetCalls":attempt+1,**snapshot}
        with open("recovery-priority-native-readback-4874.json","w",encoding="utf-8") as out:json.dump(report,out,indent=2)
        print("EXACT_AP1C_CURSORS_5787="+json.dumps(report,separators=(",",":")),flush=True)
        return
    if m.get("verify_lifecycle_receipts_only") is True:
        if phase!="both_active" or m["required_cycles"]!=1 or any(k.startswith("verify_") and k!="verify_lifecycle_receipts_only" and v is True for k,v in m.items()):
            raise ValueError("invalid_lifecycle_receipt_marker")
        records={}
        for name in ("handoff_proof","factory","factory_projection","ready_run","quality","factory_terminal","overdue","fb_story_release","ap1c_cursor","coordinator","watchdog","aged_monitor_hint",*ACTIVITY_LANES):
            key,cap=ACTIVITY_KEYS[name]
            try:records[name]=get(prefix+quote(key,safe=""),cap)
            except (ValueError,KeyError,TypeError):records[name]=None
        def read_job(idea):
            if not IDEA_ID.fullmatch(idea):raise ValueError("invalid_idea_id")
            return get(prefix+quote("studio/state/ready-production/v1/jobs/"+idea+".json",safe=""),65536)
        observed=now_ms()
        report={"schema":1,"operation":"lifecycle_receipts_only","sourceVersion":expected_source,"targetVersion":expected_target,"observedAt":observed,
                **lifecycle_receipt_snapshot(records,read_job,observed,min_at)}
        cohort=m.get("tracked_publication_cohort",[])
        if not isinstance(cohort,list) or len(cohort)>35 or any(not isinstance(row,dict) or set(row)!={"id","number","platform"} or not IDEA_ID.fullmatch(str(row.get("id",""))) or not integer(row.get("number")) or row["number"]<=0 or row.get("platform") not in ("Facebook","Instagram","TikTok","YouTube") for row in cohort) or len({row["id"] for row in cohort})!=len(cohort) or len({row["number"] for row in cohort})!=len(cohort):raise ValueError("invalid_publication_cohort")
        if cohort:report["publicationCohort"]=cohort_publication_snapshot(records.get("overdue"),cohort,observed)
        report["supplementalPublication"]=factory_supplement_snapshot(records.get("overdue"),observed)
        report["factoryDiagnosticCohort"]=factory_diagnostic_snapshot(records.get("overdue"),observed)
        # The native capture queue is not overdue membership. Read only the
        # one immutable receipt pointed to by the latest settled event.
        ledger=records.get("overdue")
        capture={"status":"not_observed","independentReceiptVerified":False}
        if isinstance(ledger,dict):
            pending=ledger.get("nativeStoryCaptures",[])
            last=ledger.get("nativeStoryCaptureLast")
            if isinstance(pending,list) and len(pending)<=64:
                capture={"status":"observed","pending":len(pending),"independentReceiptVerified":False}
                if isinstance(last,dict) and last.get("status") in ("pending","verified","expired_unverified") and integer(last.get("checkedAt")) and 0<last["checkedAt"]<=observed:
                    capture.update(lastStatus=last["status"],checkedAt=last["checkedAt"],afterRelease=last["checkedAt"]>=min_at)
                    if last["status"]=="verified" and all(IDEA_ID.fullmatch(str(last.get(k,""))) for k in ("id","profileId")) and all(re.fullmatch(r"[0-9]{6,35}",str(last.get(k,""))) for k in ("remoteId","session")):
                        key="studio/state/recovery-4874/native-story-receipts-v1/"+last["id"]+"/"+last["session"]+"/"+last["remoteId"]+".json"
                        try:
                            receipt=get(prefix+quote(key,safe=""),8192)
                            capture["independentReceiptVerified"]=isinstance(receipt,dict) and receipt.get("schema")==1 and receipt.get("source")=="native_story_capture" and receipt.get("disposition")=="published" and receipt.get("platform")==last.get("platform","Instagram") and receipt.get("evidence") in (("facebook_owned_story_edge_exact_media_id",) if last.get("platform")=="Facebook" else ("instagram_owned_story_edge_exact_id","instagram_owned_story_exact_id_owner")) and all(receipt.get(k)==last.get(k) for k in ("id","profileId","remoteId","session")) and integer(receipt.get("publishedAt")) and integer(receipt.get("checkedAt")) and 0<receipt["publishedAt"]<=receipt["checkedAt"]<=last["checkedAt"]
                        except (ValueError,KeyError,TypeError):pass
        report["nativeStoryCapture"]=capture

        from pathlib import Path
        source_dir=Path(__file__).resolve().parents[2]/"apps"/"studio-api"
        retirement_scope=audited_story_retirement_scope((source_dir/"factory-facebook-story-retirement-proof.mjs").read_text(encoding="utf-8"))
        report["factoryDiagnosticCohort"]=factory_diagnostic_snapshot(records.get("overdue"),observed,retirement_scope)
        frozen=(source_dir/"fb-story-owner-resend-cohort.mjs").read_text(encoding="utf-8")
        owner=(source_dir/"fb-story-owner-resend.mjs").read_text(encoding="utf-8")
        frozen_match=re.search(r"new Set\(\x60([\s\S]+?)\x60\.trim\(\)\.split",frozen)
        correction_match=re.search(r'FB_STORY_PROVEN_UNSENT = Object\.freeze\(\{\s*id: "(rec[A-Za-z0-9]{14})"',owner)
        frozen_ids=frozen_match.group(1).split() if frozen_match else []
        if not frozen_ids or len(frozen_ids)!=len(set(frozen_ids)) or not all(IDEA_ID.fullmatch(i) for i in frozen_ids) or not correction_match:raise ValueError("invalid_frozen_story_cohort")
        report["fbStoryOwnerRelease"]=fb_story_release_snapshot(records.get("fb_story_release"),records.get("overdue"),set(frozen_ids),correction_match.group(1),observed)
        report["ap1cCursor"]=ap1c_cursor_snapshot(records.get("ap1c_cursor"),observed)
        report["heartbeatWatch"]=heartbeat_watch_snapshot(records,observed,min_at)
        report["agedMonitorHints"]=aged_monitor_snapshot(records.get("aged_monitor_hint"),observed)
        historical=m.get("tracked_historical_receipts",[])
        if historical:
            by_id={row["id"]:row for row in cohort}
            if not isinstance(historical,list) or len(historical)>35 or any(not isinstance(row,dict) or set(row)!={"id","number","platform","profileId"} or
                not IDEA_ID.fullmatch(str(row.get("profileId",""))) or row.get("id") not in by_id or any(row[k]!=by_id[row["id"]][k] for k in ("number","platform")) for row in historical) or len({r["id"] for r in historical})!=len(historical):
                raise ValueError("invalid_historical_receipt_scope")
            def list_one(key):
                return get(prefix[:-1]+"?per_page=1&prefix="+quote(key,safe=""),8192)
            def read_one(key):
                return get(prefix+quote(key,safe=""),8192)
            history=[];end=time.monotonic()+65;unavailable=False
            for item in historical:
                if unavailable or time.monotonic()>=end:
                    history.append({"number":item["number"],"status":"not_examined"})
                else:
                    result=historical_receipt_check(item,list_one,read_one,now_ms())
                    history.append(result)
                    unavailable=result["status"]=="authorization_or_endpoint_unavailable"
            report["historicalPublicationReceipts"]={"scope":"exact_output_prefix_only","examined":sum(r["status"]!="not_examined" for r in history),
                "historicalProofCount":sum(r["status"]=="historical_independent_receipt" for r in history),"currentResolutionVerified":False,"results":history}
        pins()
        with open("recovery-priority-native-readback-4874.json","w",encoding="utf-8") as out:json.dump(report,out,indent=2)
        print("LIFECYCLE_RECEIPTS_5787="+json.dumps(report,separators=(",",":")),flush=True)
        return
    if m.get("verify_heartbeat_watch_only") is True:
        if phase!="both_active" or m["required_cycles"]!=1 or any(k.startswith("verify_") and k!="verify_heartbeat_watch_only" and v is True for k,v in m.items()):
            raise ValueError("invalid_heartbeat_watch_marker")
        records={}
        for name,key,cap in (("coordinator",*ACTIVITY_KEYS["coordinator"]),("quality",*ACTIVITY_KEYS["quality"]),("factory_terminal",*ACTIVITY_KEYS["factory_terminal"]),("watchdog","studio/recovery/agent-heartbeat-watchdog.v1.json",8192)):
            try: records[name]=get(prefix+quote(key,safe=""),cap)
            except (ValueError,KeyError,TypeError): records[name]=None
        observed=now_ms()
        report={"schema":1,"operation":"heartbeat_watch_only","sourceVersion":expected_source,"targetVersion":expected_target,"observedAt":observed,
                **heartbeat_watch_snapshot(records,observed,min_at)}
        pins()
        with open("recovery-priority-native-readback-4874.json","w",encoding="utf-8") as out:json.dump(report,out,indent=2)
        print("HEARTBEAT_WATCH_5787="+json.dumps(report,separators=(",",":")),flush=True)
        return
    if m.get("verify_capacity_retry_jobs_only") is True:
        if phase!="both_active" or m["required_cycles"]!=1 or any(k.startswith("verify_") and k!="verify_capacity_retry_jobs_only" and v is True for k,v in m.items()):
            raise ValueError("invalid_capacity_observation_marker")
        def fixed(name):
            key,cap=ACTIVITY_KEYS[name]
            try: return get(prefix+quote(key,safe=""),cap)
            except (ValueError,KeyError,TypeError): return None
        raw=fixed("ready_run")
        def read_job(idea):
            if not IDEA_ID.fullmatch(idea): raise ValueError("invalid_idea_id")
            return get(prefix+quote("studio/state/ready-production/v1/jobs/"+idea+".json",safe=""),65536)
        observed=now_ms()
        report={"schema":1,"operation":"capacity_retry_jobs_only","sourceVersion":expected_source,"targetVersion":expected_target,"observedAt":observed,"supabaseReads":0,"providerWrites":0,
                "queue":capacity_observation(raw,read_job,observed),
                "retainedHandoffEntryProof":handoff_entry_snapshot(fixed("handoff_proof"),observed,0)}
        pins()
        with open("recovery-priority-native-readback-4874.json","w",encoding="utf-8") as out:json.dump(report,out,indent=2)
        print("CAPACITY_RETRY_JOBS_5787="+json.dumps(report,separators=(",",":")),flush=True)
        return
    if m.get("verify_agent_activity_snapshot_only") is True:
        if phase!="both_active" or m["required_cycles"]!=1 or any(k.startswith("verify_") and k!="verify_agent_activity_snapshot_only" and v is True for k,v in m.items()):
            raise ValueError("invalid_activity_snapshot_marker")
        wait_seconds=m.get("wait_for_handoff_entry_seconds",0)
        if type(wait_seconds) is not int or wait_seconds not in (0,180):raise ValueError("invalid_sla_wait_budget")
        # The one protected observer may wait up to three minutes for a natural
        # newly-armed strict 60-second admission, not a late arming or merely a
        # successful approved/eligible clock. Read one bounded R2 key at most
        # seven times; never invoke a Worker, database or synthetic production.
        if wait_seconds:
            key,cap=ACTIVITY_KEYS["ready_run"]
            stop=time.monotonic()+wait_seconds
            for attempt in range(7):
                pins()
                try: raw_proof=get(prefix+quote(key,safe=""),cap)
                except (ValueError, KeyError, TypeError): raw_proof=None
                proof=canonical_admission_snapshot(raw_proof,now_ms(),min_at)
                if proof.get("newlyArmedWithinTarget",0)>0 or proof.get("status")=="unverified" or time.monotonic()>=stop:break
                if attempt<6:time.sleep(min(30,max(0,stop-time.monotonic())))
        retirement_wait=m.get("wait_for_historical_retirement_seconds",0)
        if type(retirement_wait) is not int or retirement_wait not in (0,360):raise ValueError("invalid_retirement_wait_budget")
        if retirement_wait:
            from pathlib import Path
            scope_source=(Path(__file__).resolve().parents[2]/"apps"/"studio-api"/"recovery-historical-exception-retirement.mjs").read_text(encoding="utf-8")
            key,cap=ACTIVITY_KEYS["overdue"]
            stop=time.monotonic()+retirement_wait
            # The existing 9 verified-open exact cases have two natural owner
            # turns remaining. At most seven bounded R2 reads; no worker call,
            # database query, retry request or provider operation.
            for attempt in range(7):
                pins()
                try: raw_ledger=get(prefix+quote(key,safe=""),cap)
                except (ValueError, KeyError, TypeError): break
                proof=historical_exception_snapshot(raw_ledger,now_ms(),scope_source)
                if proof.get("status")!="durable_ledger_membership" or proof.get("remaining")==0 or proof.get("conflict") or time.monotonic()>=stop:break
                if attempt<6:time.sleep(min(60,max(0,stop-time.monotonic())))
        records={}
        for name,(key,cap) in ACTIVITY_KEYS.items():
            try: records[name]=get(prefix+quote(key,safe=""),cap)
            except (ValueError, KeyError, TypeError): records[name]=None
        observed=now_ms()
        tracked=m.get("tracked_factory_output_ids",[])
        if not isinstance(tracked,list) or len(tracked)>18 or not all(isinstance(v,str) and re.fullmatch(r"rec[A-Za-z0-9]{14}",v) for v in tracked) or len(set(tracked))!=len(tracked):raise ValueError("invalid_factory_projection_scope")
        result=activity_snapshot(records,observed,min_at,tracked)
        if m.get("tracked_customer_recovery_cases") is True:
            result["customerRecoveryCases"]=tracked_quality_case_snapshot(records.get("quality"),records.get("factory_projection"),observed,min_at)
            # One bounded fixed R2 key, no database or worker invocation.
            try: worklist=get(prefix+quote("studio/recovery/customer-production-5787.v1.json",safe=""),65536)
            except (ValueError, KeyError, TypeError): worklist=None
            cases=worklist.get("cases",[]) if isinstance(worklist,dict) and worklist.get("schema")==1 else []
            if not isinstance(cases,list) or len(cases)>128:cases=[]
            targets={"recnLOrmi6XyR3F3E":("spj-97cb226282fc",list(range(15219,15225))),"recamF7QNGZWnO8xX":("spj-b5c71a6a3b04",list(range(15225,15231)))}
            exact=[]
            for rid,(job,numbers) in targets.items():
                found=[c for c in cases if isinstance(c,dict) and c.get("requestId")==rid]
                c=found[0] if len(found)==1 else {}
                i=c.get("incident") if isinstance(c.get("incident"),dict) else {}
                good=i.get("jobId")==job
                def stamp(v):return v if type(v) is int and 0<v<=observed else None
                checked=stamp(i.get("ownerCheckedAt")) if good else None
                actual=i.get("outputNumbers") if good and isinstance(i.get("outputNumbers"),list) else []
                exact.append({"requestId":rid,"worklistRetained":len(found)==1,"exactJob":good,
                    "state":c.get("state") if c.get("state") in ("open","factory_verified") else None,
                    "expectedOutputNumbers":numbers,"exactOutputNumbersMatch":actual==numbers,
                    "observedAt":stamp(i.get("observedAt")) if good else None,
                    "ownerCheckedAt":checked,"ownerCheckedAfterRelease":checked is not None and checked>=min_at,
                    "ownerInspectionIsNotExecutionProof":True})
            q=records.get("quality") or {}
            a=q.get("productionAccountability") if isinstance(q,dict) else None
            summary={}
            if isinstance(a,dict) and a.get("schema")==1:
                summary={k:a[k] for k in ("checkedAt","openRequests","distinctKnownOutputNumbers","verifiedSlaBreaches","olderOutputEvidenceWithoutEntryClock","ownerInspectionOverdue","executionUnconfirmed","oldestKnownAgeSeconds","unroutedKnownProductionRequests") if type(a.get(k)) is int and a[k]>=0}
            result["productionAccountability"]={"summary":summary,"afterRelease":summary.get("checkedAt",0)>=min_at,"tracked":exact,"coverageComplete":False}
        if m.get("track_daily_acceptance_evidence") is True:
            from zoneinfo import ZoneInfo
            today=datetime.fromtimestamp(observed/1000,ZoneInfo("America/Chicago")).date()
            days=[]
            for offset in range(7,-1,-1):
                date=(today-timedelta(days=offset)).isoformat()
                try: raw_day=get(prefix+quote("studio/recovery/judy-acceptance-5787/days/"+date+".json",safe=""),65536)
                except (ValueError,KeyError,TypeError):raw_day=None
                days.append(daily_judy_acceptance_snapshot(raw_day,date,observed,min_at))
            result["dailyAcceptance"]={"scope":"eight_exact_chicago_day_keys","days":days,"representativeDaysCertified":0,"commercialAcceptance":False}
        cohort=m.get("tracked_publication_cohort",[])
        if not isinstance(cohort,list) or len(cohort)>35 or any(not isinstance(row,dict) or set(row)!={"id","number","platform"} or not IDEA_ID.fullmatch(str(row.get("id",""))) or not integer(row.get("number")) or row["number"]<=0 or row.get("platform") not in ("Facebook","Instagram","TikTok","YouTube") for row in cohort) or len({row["id"] for row in cohort})!=len(cohort) or len({row["number"] for row in cohort})!=len(cohort):raise ValueError("invalid_publication_cohort")
        if cohort:result["publicationCohort"]=cohort_publication_snapshot(records.get("overdue"),cohort,observed)
        result["supplementalPublication"]=factory_supplement_snapshot(records.get("overdue"),observed)
        result["factoryDiagnosticCohort"]=factory_diagnostic_snapshot(records.get("overdue"),observed)
        from pathlib import Path
        source_dir=Path(__file__).resolve().parents[2]/"apps"/"studio-api"
        retirement_scope=audited_story_retirement_scope((source_dir/"factory-facebook-story-retirement-proof.mjs").read_text(encoding="utf-8"))
        result["factoryDiagnosticCohort"]=factory_diagnostic_snapshot(records.get("overdue"),observed,retirement_scope)
        result["historicalExceptionRetirements"]=historical_exception_snapshot(records.get("overdue"),observed,(source_dir/"recovery-historical-exception-retirement.mjs").read_text(encoding="utf-8"))
        frozen=(source_dir/"fb-story-owner-resend-cohort.mjs").read_text(encoding="utf-8")
        owner=(source_dir/"fb-story-owner-resend.mjs").read_text(encoding="utf-8")
        frozen_match=re.search(r"new Set\(\x60([\s\S]+?)\x60\.trim\(\)\.split",frozen)
        correction_match=re.search(r'FB_STORY_PROVEN_UNSENT = Object\.freeze\(\{\s*id: "(rec[A-Za-z0-9]{14})"',owner)
        frozen_ids=frozen_match.group(1).split() if frozen_match else []
        if not frozen_ids or len(frozen_ids)!=len(set(frozen_ids)) or not all(IDEA_ID.fullmatch(i) for i in frozen_ids) or not correction_match:raise ValueError("invalid_frozen_story_cohort")
        result["fbStoryOwnerRelease"]=fb_story_release_snapshot(records.get("fb_story_release"),records.get("overdue"),set(frozen_ids),correction_match.group(1),observed)
        pins()
        report={"schema":1,"operation":"agent_activity_snapshot_only","status":"observed_not_acceptance",
                "sourceVersion":expected_source,"targetVersion":expected_target,"observedAt":observed,**result}
        with open("recovery-priority-native-readback-4874.json","w",encoding="utf-8") as out:json.dump(report,out,indent=2)
        print("AGENT_ACTIVITY_SNAPSHOT_5787="+json.dumps(report,separators=(",",":")),flush=True)
        return
    if m.get("verify_failed_source_status_only") is True:
        if phase!="both_active" or m["required_cycles"]!=1 or any(k.startswith("verify_") and k not in ("verify_failed_source_status_only","verify_home_counts") and v is True for k,v in m.items()):
            raise ValueError("invalid_failed_status_marker")
        try: raw=get(prefix+quote(PREFIX+"failed.json",safe=""),16384)
        except ValueError as exc:
            if str(exc)!="cloudflare_read_http_404":raise
            raw=None
        state=safe_status(raw)
        now=now_ms(); verified=failed_legacy_receipt(raw,now,min_at) or failed_agent_receipt(raw,now,min_at)
        report={"schema":1,"operation":"failed_source_status_only","sourceVersion":expected_source,"targetVersion":expected_target,"supabaseReads":0,"status":"observed_not_acceptance","owner":state,"verifiedReceipt":verified}
        if m.get("verify_home_counts") is True:
            import hashlib
            key="studio/state/home-dashboard-v3/"+hashlib.sha256(HOME_SCOPE.encode()).hexdigest()+"/head.json"
            try:
                head=get(prefix+quote(key,safe=""),262144)
                if not IDEA_BASE.fullmatch(str(head.get("base",""))):raise ValueError("home_head_unverified")
                report["home"]=head_counts(head,now_ms())
            except (ValueError,KeyError,TypeError,AttributeError):report["home"]={"status":"home_unverified"}
        pins()
        with open("recovery-priority-native-readback-4874.json","w",encoding="utf-8") as out:json.dump(report,out,indent=2)
        print("FAILED_SOURCE_STATUS_4874="+json.dumps(report,separators=(",",":")),flush=True)
        return
    if failed_legacy_proof or failed_agent_proof:
        # Existing source/target release pins, fixed R2 ownership key only.
        # Do not invoke the private Worker or refresh Home. Target Failed
        # intervention is absent/false on this source-initialization release.
        target=get("/workers/scripts/"+TARGET+"/versions/"+expected_target,1048576)
        bindings=target.get("result",{}).get("resources",{}).get("bindings",[])
        fm=[b for b in bindings if b.get("name")=="RECOVERY_FAILED_MODE"]
        fi=[b for b in bindings if b.get("name")=="RECOVERY_FAILED_INTERVENTION"]
        fp=[b for b in bindings if b.get("name")=="RECOVERY_FAILED_TRANSFER_PROTOCOL"]
        if failed_agent_proof:
            if any(len(x)!=1 or x[0].get("type")!="plain_text" or x[0].get("text")!=v for x,v in [(fm,"action"),(fi,"true"),(fp,"failed-photo-route-agent-epoch2-v1")]):
                raise ValueError("failed_target_not_active")
        elif (len(fm)!=1 or fm[0].get("type")!="plain_text" or fm[0].get("text") not in ("shadow","paused")
                or len(fi)>1 or (fi and (fi[0].get("type")!="plain_text" or fi[0].get("text")!="false")) or fp):
            raise ValueError("failed_target_not_dormant")
        deadline=now_ms()+720000
        cycles=[]; previous=m["previous_failed_slot"]
        while now_ms()<deadline:
            pins()
            try: raw=get(prefix+quote(PREFIX+"failed.json",safe=""),16384)
            except ValueError as exc:
                if str(exc)!="cloudflare_read_http_404":raise
                raw=None
            at=now_ms();pins()
            good=(failed_agent_receipt if failed_agent_proof else failed_legacy_receipt)(raw,at,min_at)
            if good and good["slot"]>previous:
                if failed_agent_proof:
                    others={}
                    for lane in (*LANES,"past_due"):
                        other=get(prefix+quote(PREFIX+lane+".json",safe=""),16384)
                        evidence=past_due_agent_receipt(other,now_ms(),min_at) if lane=="past_due" else receipt(other,lane,phase,now_ms(),min_at)
                        if not evidence or evidence["slot"]!=good["slot"]:break
                        others[lane]=evidence
                    if len(others)!=3 or others[LANES[0]].get("quarantinedSlot")!=29964880 or others[LANES[1]].get("quarantinedSlot")!=29959231:
                        pins();time.sleep(30);continue
                    good["otherOwners"]=others
                ids=good["native"]["metadataRepaired"]; operations=[]
                for rid in ids:
                    op=get(prefix+quote("studio/state/recovery-4874/failed-photo-route-v1/"+rid+".json",safe=""),16384)
                    verified=failed_route_operation_receipt(op,rid,good)
                    if not verified:raise ValueError("failed_route_operation_unverified")
                    operations.append(verified)
                pins()
                if cycles and cycles[-1]["slot"]+5!=good["slot"]:cycles=[]
                good["operations"]=operations
                cycles.append(good);previous=good["slot"]
                print(("FAILED_AGENT_4874=" if failed_agent_proof else "FAILED_LEGACY_4874=")+json.dumps(good,separators=(",",":")),flush=True)
                status="verified" if len(cycles)==2 else "awaiting_native_receipts"
                with open("recovery-priority-native-readback-4874.json","w",encoding="utf-8") as out:
                    report={"schema":1,"status":status,"operation":"failed_agent_receipts_and_other_owners" if failed_agent_proof else "failed_legacy_receipts_only",
                               "sourceVersion":expected_source,"targetVersion":expected_target,"supabaseReads":0,"cycles":cycles}
                    if len(cycles)==2 and m.get("verify_home_counts") is True:
                        import hashlib
                        key="studio/state/home-dashboard-v3/"+hashlib.sha256(HOME_SCOPE.encode()).hexdigest()+"/head.json"
                        try:
                            h=get(prefix+quote(key,safe=""),262144)
                            if not IDEA_BASE.fullmatch(str(h.get("base",""))):raise ValueError("home_head_unverified")
                            report["home"]=head_counts(h,now_ms())
                        except (ValueError,KeyError,TypeError,AttributeError):report["home"]={"status":"home_unverified"}
                        pins();print("HOME_4874="+json.dumps(report["home"],separators=(",",":")),flush=True)
                    json.dump(report,out,indent=2)
                if len(cycles)==2:return
            time.sleep(30)
        # Preserve only the last already-read control state; no extra probe.
        print("FAILED_SOURCE_STATUS_4874="+json.dumps(safe_status(raw),separators=(",",":")),flush=True)
        raise ValueError("failed_native_receipts_unverified")
    if m.get("verify_ready_queue_heartbeat_only") is True:
        raw=get(prefix+quote("studio/state/ready-production/v1/last-run.json",safe=""),32768)
        report=ready_queue_heartbeat(raw,now_ms())
        pins()
        out={"schema":1,"operation":"ready_queue_heartbeat_only","sourceVersion":expected_source,
             "targetVersion":expected_target,"supabaseReads":0,"heartbeat":report}
        with open("recovery-priority-native-readback-4874.json","w",encoding="utf-8") as f:
            json.dump(out,f,indent=2)
        print("READY_QUEUE_HEARTBEAT_4874="+json.dumps(out,separators=(",",":")),flush=True)
        return
    if m.get("verify_exact_idea_queue_only") is True:
        # Durable known-ID observation after qualification freshness expires.
        # Exactly the marker-scoped queue keys, no enumeration, database
        # access, provider call or source mutation; result is not approval.
        ids=validate_tracked_ideas(m.get("tracked_idea_ids"))
        results=[]
        for idea in ids:
            try:
                raw=get(prefix+quote("studio/state/ready-production/v1/jobs/"+idea+".json",safe=""),16384)
                state=idea_queue_status(raw,idea,now_ms())
                if include_dispatcher_outcomes and state.get("state")!="unverified":
                    state["firstClaimShape"]=exact_first_claim_shape(raw,idea,now_ms())
            except ValueError as exc:
                state={"state":"missing" if str(exc)=="cloudflare_read_http_404" else "unverified"}
            results.append({"id":idea,"queue":state})
        owners={}
        if m.get("verify_exact_priority_owners") is True:
            # One current observation per exact ownership key, not natural
            # acceptance, no enumeration or database/provider calls.
            for lane in ("asset_ready_ideas","stuck_production","past_due"):
                try:
                    owners[lane]=safe_status(get(prefix+quote(PREFIX+lane+".json",safe=""),16384))
                except ValueError as exc:
                    owners[lane]={"state":"missing" if str(exc)=="cloudflare_read_http_404" else "unverified"}
        pins()
        out={"schema":1,"operation":"exact_idea_queue_receipts_only","sourceVersion":expected_source,
             "targetVersion":expected_target,"supabaseReads":0,"observedAt":now_ms(),"count":len(ids),"ideas":results}
        if owners:
            out["exactOwners"]=owners
        if m.get("verify_exact_idea_queue_heartbeat") is True:
            # Only an explicit exact-ID diagnostic asks for the existing
            # dispatcher receipt. Never call the Worker or refresh Home.
            out["heartbeat"]=exact_queue_heartbeat_status(
                lambda:get(prefix+quote("studio/state/ready-production/v1/last-run.json",safe=""),32768),
                now_ms,include_outcomes=include_dispatcher_outcomes)
            pins()
        with open("recovery-priority-native-readback-4874.json","w",encoding="utf-8") as f:
            json.dump(out,f,indent=2)
        print("IDEA_EXACT_QUEUE_4874="+json.dumps(out,separators=(",",":")),flush=True)
        return
    if m.get("verify_idea_qualification_only") is True:
        # Explicit alternative after bounded full Home index response failed.
        # No Home read, no retry/widen, no scanning: only the two pre-existing
        # route receipts and queue keys derived from their fresh identities.
        envelopes={}
        def limited_object(name,cap):
            return get(prefix+quote(name,safe=""),cap)
        for route in IDEA_ROUTES:
            try:
                envelopes[route]=limited_object("studio/state/recovery-4874/idea-route-qualification-"+route+".json",65536)
            except ValueError:
                envelopes[route]=None
        report=qualification_candidates(envelopes,now_ms())
        for item in report["ideas"]:
            try:
                item["queue"]=idea_queue_status(limited_object("studio/state/ready-production/v1/jobs/"+item["id"]+".json",16384),item["id"],now_ms())
            except ValueError as exc:
                item["queue"]={"state":"missing" if str(exc)=="cloudflare_read_http_404" else "unverified"}
        raw=limited_object(PREFIX+"asset_ready_ideas.json",16384)
        report["ideasAgent"]=receipt(raw,LANES[0],phase,now_ms(),min_at) or safe_status(raw)
        if m.get("verify_home_counts") is True:
            # Existing fixed-size aggregate head only: never read a full
            # record index or refresh the dashboard to produce a count.
            import hashlib
            key="studio/state/home-dashboard-v3/"+hashlib.sha256(HOME_SCOPE.encode()).hexdigest()+"/head.json"
            try:
                head=limited_object(key,262144)
                if not IDEA_BASE.fullmatch(str(head.get("base",""))):
                    raise ValueError("home_head_unverified")
                report["home"]=head_counts(head,now_ms())
            except (ValueError,KeyError,TypeError,AttributeError) as exc:
                reason=str(exc)
                report["home"]={"status":"home_unverified","reason":reason if re.fullmatch(r"(home_[a-z_]+|cloudflare_[a-z_0-9]+|response_too_large)",reason) else "schema"}
        pins()
        out={"schema":1,"operation":"idea_qualification_receipts_only","sourceVersion":expected_source,
             "targetVersion":expected_target,"supabaseReads":0,"report":report}
        with open("recovery-priority-native-readback-4874.json","w",encoding="utf-8") as f:
            json.dump(out,f,indent=2)
        print("IDEA_QUALIFICATIONS_4874="+json.dumps(out,separators=(",",":")),flush=True)
        return
    if m.get("verify_idea_blockers") is True:
        # Exactly one bounded observation, no scheduled-cycle polling. The
        # active source contract, 4-profile scope, and pinned Home generation
        # are mandatory; missing qualification is explicitly unknown.
        import hashlib
        key="studio/state/home-dashboard-v3/"+hashlib.sha256(HOME_SCOPE.encode()).hexdigest()
        def object_get(name,cap):
            return get(prefix+quote(name,safe=""),cap)
        head=object_get(key+"/head.json",262144)
        base=head.get("base")
        if not isinstance(base,str) or not IDEA_BASE.fullmatch(base):
            raise ValueError("idea_home_head_unverified")
        if not integer(head.get("observedAt")) or not 0<=now_ms()-head["observedAt"]<600000:
            raise ValueError("idea_home_generation_unverified")
        slot=int(base[:13])//60000%60
        index=object_get(key+"/index/"+str(slot)+".json",2097152)
        report=idea_blocker_inventory(head,index,now_ms())
        del index
        report["qualificationCoverage"]={}
        for route in IDEA_ROUTES:
            try:
                q=object_get("studio/state/recovery-4874/idea-route-qualification-"+route+".json",65536)
                outcome=attach_idea_qualification(report,q,route,now_ms())
            except (ValueError,TypeError,KeyError,AttributeError):
                outcome="unavailable"
            report["qualificationCoverage"][route]=outcome
        for item in report["ideas"]:
            try:
                raw=object_get("studio/state/ready-production/v1/jobs/"+item["id"]+".json",16384)
                item["queue"]=idea_queue_status(raw,item["id"],now_ms())
            except ValueError as exc:
                item["queue"]={"state":"missing" if str(exc)=="cloudflare_read_http_404" else "unverified"}
            item.pop("revision",None)
        raw=object_get(PREFIX+"asset_ready_ideas.json",16384)
        native=receipt(raw,LANES[0],phase,now_ms(),min_at)
        report["ideasAgent"]=native or safe_status(raw)
        current=object_get(key+"/head.json",262144)
        if (current.get("scope")!=HOME_SCOPE or current.get("base")!=base or current.get("observedAt")!=head["observedAt"]
                or not 0<=now_ms()-head["observedAt"]<600000):
            raise ValueError("idea_home_generation_changed")
        pins()
        out={"schema":1,"operation":"idea_blockers_read_only","sourceVersion":expected_source,
             "targetVersion":expected_target,"supabaseReads":0,"report":report}
        with open("recovery-priority-native-readback-4874.json","w",encoding="utf-8") as f:
            json.dump(out,f,indent=2)
        print("IDEA_BLOCKERS_4874="+json.dumps(out,separators=(",",":")),flush=True)
        return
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
    watch_lanes=(*LANES,"past_due") if predue_proof else LANES
    while now_ms()<end:
        pins()
        raw={lane:get(prefix+quote(PREFIX+lane+".json",safe="")) for lane in watch_lanes}
        at=now_ms();pins()
        good={lane:receipt(raw[lane],lane,phase,at,min_at) for lane in LANES}
        if predue_proof:
            good["past_due"]=past_due_agent_receipt(raw["past_due"],at,min_at)
        row={"observedAt":at,"lanes":{lane:safe_status(raw[lane]) for lane in watch_lanes}}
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

class FactoryDiagnosticReadbackTests(unittest.TestCase):
    def test_exact_registered_and_hold_observation_are_not_publication_or_user_authorization(self):
        now=1798478800000
        ledger={"factoryDiagnosticObservations":[
            {"number":11,"kind":"story","id":"recAAAAAAAAAAAAAA","status":"story_registered","checkedAt":now-1},
            {"number":12,"kind":"hold","id":"recBBBBBBBBBBBBBB","status":"hold_authentication_unknown","disabled":True,"checkedAt":now-1}],
            "entries":[{"id":"recAAAAAAAAAAAAAA"}],"resolved":[]}
        d=factory_diagnostic_snapshot(ledger,now)
        self.assertEqual((d["storyRegistered"],d["storyStillOwned"],d["holdIdentityVerified"],d["holdCurrentlyDisabled"],d["holdUserAuthorizationVerified"]),(1,1,1,1,0))
        self.assertFalse(d["providerPublicationProof"])
        ledger["factoryDiagnosticObservations"].append(ledger["factoryDiagnosticObservations"][0])
        self.assertEqual(factory_diagnostic_snapshot(ledger,now)["status"],"unverified")

    def test_exact_fence_ownership_is_separate_from_authorization_and_provider_proof(self):
        now=1798512000000
        a="recAAAAAAAAAAAAAA"; b="recBBBBBBBBBBBBBB"
        def hold(n,ident):
            return {"number":n,"kind":"hold","id":ident,"status":"hold_authentication_unknown","checkedAt":now-1,"disabled":True,"verificationRegistered":True}
        ledger={"factoryDiagnosticObservations":[hold(2886,a),{**hold(11012,b),"receipt":{"remoteId":"123456789","publishedAt":now-100,"checkedAt":now-10,"resolvedAt":now-1,"evidence":"instagram_owned_media_edge_exact_id"}}],"entries":[{"id":a}],"resolved":[]}
        d=factory_diagnostic_snapshot(ledger,now)
        self.assertEqual((d["holdRoster"],d["holdVerificationRoster"],d["holdVerificationRegistered"],d["holdVerificationStillOwned"],d["holdVerificationVerifiedPublic"],d["holdVerificationMissingOwnerOrProof"]),(23,4,2,1,1,2))
        self.assertEqual(d["holdUserAuthorizationVerified"],0)
        self.assertTrue(d["providerPublicationProof"])

    def test_exact_cohort_exit_survives_recent_ring_rotation(self):
        now=1798478800000
        ident="recAAAAAAAAAAAAAA"
        r={"id":ident,"platform":"YouTube","source":"factory_publication_reconciliation","disposition":"published","remoteId":"abcdefghijk","evidence":"youtube_exact_receipt","publishedAt":now-100,"checkedAt":now-10,"resolvedAt":now-1}
        ledger={"schema":1,"observedAt":now-1000,"entries":[],"resolved":[],"factoryReceiptCohortResolved":[r]}
        c=[{"id":ident,"platform":"YouTube","number":1807}]
        self.assertEqual(cohort_publication_snapshot(ledger,c,now)["verifiedPublic"],[1807])
        ledger["entries"]=[{"id":ident,"platform":"YouTube"}]
        self.assertEqual(cohort_publication_snapshot(ledger,c,now)["open"],[1807])
        self.assertEqual(cohort_publication_snapshot(ledger,c,now)["verifiedPublic"],[])

    def test_publication_owner_retirement_is_distinct_and_new_ownership_wins(self):
        now=1798691701000; ident="recO926Yqtl6Ohcjc"
        proof={"id":ident,"number":5317,"platform":"Facebook","profileId":"recpNlNn6U6eq0M9r","source":"factory_publication_reconciliation","kind":"owner_retired_facebook_story","holdSetAt":"2026-12-29T02:07:27.171207Z","eventAt":"2026-12-29T02:07:27.184212Z","auditedAt":1798691700000,"checkedAt":now-1}
        ledger={"schema":1,"observedAt":now-100,"entries":[],"resolved":[],"factoryPublicationOwnerRetirement":proof}
        c=[{"id":ident,"platform":"Facebook","number":5317}]
        result=cohort_publication_snapshot(ledger,c,now)
        self.assertEqual(result["verifiedOwnerRetired"],[5317]);self.assertEqual(result["verifiedPublic"],[])
        ledger["entries"]=[{"id":ident,"platform":"Facebook"}]
        self.assertEqual(cohort_publication_snapshot(ledger,c,now)["open"],[5317]);self.assertEqual(cohort_publication_snapshot(ledger,c,now)["verifiedOwnerRetired"],[])
        ledger["entries"]=[];proof["holdSetAt"]="other"
        self.assertEqual(cohort_publication_snapshot(ledger,c,now)["notRetained"],[5317])

    def test_supplement_readback_keeps_stale_and_fresh_reopenings_distinct(self):
        now=1798478800000; ident="recAN0KGpQ5tABO7D"; profile="recF7UAn0LkMZZrWZ"
        r={"id":ident,"profileId":profile,"platform":"Facebook","source":"factory_publication_reconciliation_supplement",
           "disposition":"published","remoteId":"2128359591214487","evidence":"facebook_owned_page_exact_reel_complete",
           "publishedAt":now-10000,"checkedAt":now-1000,"resolvedAt":now-500}
        ledger={"schema":1,"entries":[],"resolved":[],"factoryReceiptSupplementResolved":[r]}
        result=factory_supplement_snapshot(ledger,now)
        self.assertEqual(result["status"],"receipt_retained_no_open")
        self.assertFalse(result["liveCanonicalMatchVerified"])
        self.assertTrue(result["pinned"])
        ledger["entries"]=[{"id":ident,"profileId":profile,"platform":"Facebook","firstSeen":now-2000,"lastSeen":now-1500}]
        self.assertEqual(factory_supplement_snapshot(ledger,now)["status"],"open_observation_predates_provider_check")
        ledger["entries"][0]["lastSeen"]=now-100
        self.assertEqual(factory_supplement_snapshot(ledger,now)["status"],"open_observation_after_provider_check")
        ledger["resolved"]=[{**r,"remoteId":"123456789"}]
        self.assertEqual(factory_supplement_snapshot(ledger,now)["status"],"receipt_conflict")
        ledger["entries"][0]["profileId"]="recAAAAAAAAAAAAAA"
        self.assertEqual(factory_supplement_snapshot(ledger,now)["status"],"identity_conflict")

class CanonicalAdmissionObserverTests(unittest.TestCase):
    def test_retirement_is_exact_distinct_and_not_publication(self):
        ident="rec00000000000001";now=1798689200000
        expected={"number":1929,"holdSetAt":"2026-12-27T16:53:59.962483+00:00","eventAt":"2026-12-27T16:54:00.039487+00:00","auditedAt":1798640013182}
        row={"number":1929,"id":ident,"kind":"story","status":"story_registered","checkedAt":now-1000,
             "ownerRetirement":{**expected,"kind":"owner_retired_facebook_story","checkedAt":now-100}}
        ledger={"factoryDiagnosticObservations":[row],"entries":[],"resolved":[]}
        result=factory_diagnostic_snapshot(ledger,now,{ident:expected})
        self.assertEqual(result["storyVerifiedOwnerRetired"],1)
        self.assertEqual(result["storyVerifiedPublic"],0)
        self.assertEqual(result["storyRemainingWithoutPublicOrRetirementProof"],83)
        ledger["entries"]=[{"id":ident}]
        self.assertEqual(factory_diagnostic_snapshot(ledger,now,{ident:expected})["storyVerifiedOwnerRetired"],0)
        ledger["entries"]=[];row["ownerRetirement"]["eventAt"]="not_exact"
        self.assertEqual(factory_diagnostic_snapshot(ledger,now,{ident:expected})["storyVerifiedOwnerRetired"],0)

    def test_ten_distinct_actual_shape_and_exact_boundary(self):
        release=int(datetime.fromisoformat("2026-12-30T21:00:00+00:00").timestamp()*1000)
        rows=[{"idea_id":f"rec{i:014d}","request_id":f"rec{i+100:014d}","content_item_id":f"rec{i+200:014d}",
               "fully_armed_at":"2026-12-30T21:00:00.000500Z","entered_production_at":"2026-12-30T21:01:00.000000Z",
               "armed_to_production_ms":59999.5,"armed_fast_target_status":"within_target","output_count":6} for i in range(10)]
        raw={"schema":"studio.ready-production.cron.1","recent_canonical_admissions":rows}
        result=canonical_admission_snapshot(raw,release+120000,release)
        self.assertTrue(result["tenNewlyArmedDistinctSuccessesObserved"])
        self.assertEqual(result["newlyArmedWithinTarget"],10)
        rows[0].update(fully_armed_at="2026-12-30T21:00:00.000Z",armed_to_production_ms=60000,armed_fast_target_status="late")
        result=canonical_admission_snapshot(raw,release+120000,release)
        self.assertEqual(result["newlyArmedWithinTarget"],9)
        self.assertFalse(result["tenNewlyArmedDistinctSuccessesObserved"])
        rows[0].update(fully_armed_at="2026-12-30T20:59:59.999Z",armed_to_production_ms=60001)
        self.assertEqual(canonical_admission_snapshot(raw,release+120000,release)["newlyArmedEntries"],9)
        rows[1]["request_id"]=rows[0]["request_id"]
        self.assertEqual(canonical_admission_snapshot(raw,release+120000,release)["status"],"unverified")
        rows[1]["request_id"]="rec00000000000101"
        rows[1]["armed_to_production_ms"]=100
        self.assertEqual(canonical_admission_snapshot(raw,release+120000,release)["status"],"unverified")
        self.assertEqual(canonical_admission_snapshot({},release+120000,release)["status"],"not_observed")


class JudyEventAdmissionReadbackTests(unittest.TestCase):
    def test_strict_receipts_and_no_observation_are_not_clearance(self):
        at=int(datetime.fromisoformat("2027-01-01T05:30:00+00:00").timestamp()*1000)
        armed="2027-01-01T05:28:00.000001Z"
        row={"idea_id":"rec00000000000001","profile_id":"rec00000000000002","selection_revision":"12345678-1234-4abc-8abc-123456789abc","source":"library_selection_ready",
             "request_id":"rec00000000000003","content_item_id":"rec00000000000004","armed_at":armed,"entered_production_at":"2027-01-01T05:29:00.000000Z","elapsed_ms":59999.999,"output_count":6,"status":"within_60s"}
        source={"status":"bounded_independent_receipts","observed":1,"within60s":1,"late":0,"overdueUnverified":0,"pending":0,"coverageLimited":False,"cases":[row]}
        valid=judy_event_admission_snapshot(source,at,at-180000)
        self.assertEqual(valid["newlyArmedWithin60s"],1)
        self.assertEqual(valid["postReleaseDistinctIdeaIds"],1)
        self.assertEqual(judy_event_admission_snapshot({**source,"within60s":0},at,at-180000)["status"],"unverified")
        self.assertEqual(judy_event_admission_snapshot({**source,"cases":[{**row,"entered_production_at":"2027-01-01T05:29:00.000001Z","elapsed_ms":60000}]},at,at-180000)["status"],"unverified")
        empty={"status":"not_observed","observed":0,"within60s":0,"late":0,"overdueUnverified":0,"pending":0,"coverageLimited":True,"cases":[]}
        self.assertEqual(judy_event_admission_snapshot(empty,at,at-180000)["newlyArmedWithin60s"],0)

if __name__=="__main__":
    if sys.argv[1:]==["--self-test"]:
        unittest.main(argv=[sys.argv[0]])
    else:
        try: main()
        except Exception as e:
            msg=str(e)
            print(msg if re.fullmatch(r"[a-z][a-z0-9_]{0,79}",msg) else "native_readback_unavailable",file=sys.stderr)
            sys.exit(1)


