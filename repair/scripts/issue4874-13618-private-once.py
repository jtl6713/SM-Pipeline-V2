"""Owner-authorized one-shot correction of prematurely public #13618 only.
Use the existing authenticated Chicago uploader, not a new upload. Preserve the
canonical hold and receipts; no output writes, approval, schedule or retry.
"""
import argparse
import importlib.util
import json
import os
import re
import sys
from pathlib import Path
from urllib.request import Request
from urllib.error import HTTPError, URLError

VIDEO = "eKITCQUkOB0"
MARKER_NAME = "issue4874-13618-eKITCQUkOB0-private-intent-v1.json"
FRAME = "ISSUE4874_13618_PRIVATE="
AUTHORIZATION = "owner-explicit-2026-12-22-private-existing-video"

def load_qualifier(path):
    spec = importlib.util.spec_from_file_location("qualifier", path)
    q = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(q)
    return q

def exact_visibility(q, code, doc, channel):
    items = doc.get("items") if isinstance(doc, dict) else None
    q.need(code == 200 and isinstance(items, list) and len(items) == 1 and
           isinstance(items[0], dict), "exact_video_unavailable")
    item = items[0]
    q.need(item.get("id") == VIDEO and (item.get("snippet") or {}).get("channelId") == channel,
           "video_identity_or_owner_changed")
    status = item.get("status") or {}
    p = status.get("privacyStatus")
    q.need(p in {"private", "public", "unlisted"}, "unknown_visibility")
    q.need(not status.get("publishAt"), "scheduled_visibility_requires_separate_reconciliation")
    q.need(status.get("uploadStatus") == "processed", "remote_upload_not_processed")
    return p

def exact_job(q, code, job):
    q.need(code == 200 and isinstance(job, dict) and job.get("id") == q.JOB and
           job.get("outputRecordId") == q.RID and job.get("idempotencyKey") == q.IDEM and
           job.get("videoId") == VIDEO and job.get("status") in {"completed","done","succeeded"},
           "original_job_or_video_changed")

def one_output(q, getter, headers):
    o = q.single(getter.db("platform_outputs", {"select":q.COLS,
       "output_number":"eq."+str(q.N),"airtable_record_id":"eq."+q.RID,"limit":"2"}, headers, 1))
    q.validate_output(o)
    q.need(not o.get("video") or o["video"] == VIDEO, "saved_video_disagrees")
    return o

def reserve(q, path):
    # Local create-once durable marker, before provider mutation. Neither an
    # ambiguous reply nor a missing receipt ever reopens the mutation.
    try:
        with path.open("x", encoding="utf-8") as fp:
            json.dump({"output":q.N,"record":q.RID,"job":q.JOB,"video":VIDEO,
                       "requested_privacy":"private","authorization":AUTHORIZATION}, fp)
            fp.flush()
            os.fsync(fp.fileno())
    except FileExistsError:
        raise q.Stop("prior_privacy_intent_exists_no_replay")

def post_private(q, g, headers):
    payload = json.dumps({"videoId":VIDEO,"privacyStatus":"private"}).encode("utf-8")
    try:
        req = Request(q.CHICAGO_LOCAL+"/youtube/privacy", data=payload,
                      headers={**headers,"Content-Type":"application/json"}, method="POST")
        with g.opener.open(req, timeout=75) as response:
            raw = response.read(65537)
            return response.status if len(raw) <= 65536 else 0
    except HTTPError as e:
        return e.code
    except (URLError, TimeoutError, ValueError, OSError):
        return 0

def correction(q, report, initial, confirm, read_video, mutate, marker):
    # All closures use fixed identities, and only this function authorizes POST.
    prior = initial()
    report["privacy_before"] = prior
    if prior == "private":
        report.update(verified_private=True, privacy_after="private", state="already_private_verified")
        return
    q.need(prior in {"public","unlisted"}, "unknown_visibility")
    confirm()
    marker()
    report["provider_privacy_posts"] = 1
    report["provider_write_attempted"] = True
    # One attempt only, even when the acknowledgement is lost.
    try:
        report["post_http"] = mutate()
    except Exception:
        report["post_http"] = 0
    try:
        final = read_video()
        report["privacy_after"] = final
        report["verified_private"] = final == "private"
        report["state"] = "private_verified" if final == "private" else "privacy_not_private_no_replay"
    except Exception:
        report["state"] = "privacy_readback_unconfirmed_no_replay"

def run(q):
    g, recheck = q.Getter(), q.Getter()
    report = {"output":q.N,"video_id":VIDEO,"authorization":AUTHORIZATION,"verified_private":False,
              "provider_privacy_posts":0,"provider_write_attempted":False,"output_writes":0,
              "uploads":0,"publish_calls":0,"approval_actions":0,"schedule_actions":0,
              "hold_release_authorized":False,"retry_authorized":False,"readback_gets":0}
    try:
        code, health, _ = g.get("http://127.0.0.1:3350/health", {}, 131072)
        q.need(code == 200 and health.get("ok") is True and health.get("studio_write_source") == "supabase" and
               health.get("studio_runner_output_read_source") == "supabase", "runner_authority_unverified")
        key = q.config()
        headers = {"apikey":key,"Authorization":"Bearer "+key,"Accept":"application/json"}
        o = one_output(q,g,headers)
        p = q.single(g.db("content_profiles", {"select":"id,market_name","id":"eq."+q.PROFILE,"limit":"2"}, headers, 1))
        q.need(p.get("id") == q.PROFILE and p.get("market_name") == "Chicago", "canonical_owner_changed")
        names = {"YOUTUBE_CHANNEL_ID","YOUTUBE_UPLOAD_SERVICE_URL","YOUTUBE_UPLOAD_SERVICE_SHARED_SECRET"}
        rows = g.db("engagement_settings", q.settings_query(names), headers, len(names))
        values = {}
        for row in rows:
            name = row.get("name")
            q.need(name in names and name not in values and isinstance(row.get("value"),str), "duplicate_or_invalid_setting")
            values[name] = row["value"]
        channel = values.get("YOUTUBE_CHANNEL_ID","")
        base = values.get("YOUTUBE_UPLOAD_SERVICE_URL","")
        secret = values.get("YOUTUBE_UPLOAD_SERVICE_SHARED_SECRET","")
        q.need(base and re.fullmatch(r"UC[A-Za-z0-9_-]{22}",channel) and secret, "exact_owner_config_unavailable")
        base = g.local_chicago("Chicago",base)
        h = {"X-SM-Pipeline-Key":secret,"Accept":"application/json"}
        code, job = g.provider(base,"/youtube/jobs/"+q.JOB,h)
        exact_job(q,code,job)
        report.update(canonical_market="Chicago",original_job_verified=True)
        def first():
            code, doc = g.provider(base,"/youtube/videos/"+VIDEO,h)
            p = exact_visibility(q,code,doc,channel)
            report["remote_owner_verified"] = True
            return p
        def confirm():
            q.need(one_output(q,recheck,headers) == o, "canonical_hold_changed_before_write")
            report["hold_rechecked"] = True
        def readback():
            q.need(report["readback_gets"] == 0, "readback_budget")
            report["readback_gets"] += 1
            code, doc, _ = g.get(base+"/youtube/videos/"+VIDEO,h,131072)
            return exact_visibility(q,code,doc,channel)
        marker_path = Path("Services")/"youtube-uploader"/"service"/"data"/MARKER_NAME
        def durable_marker():
            marker_path.parent.mkdir(exist_ok=True)
            reserve(q,marker_path)
            report["durable_intent_reserved"] = True
        correction(q,report,first,confirm,readback,lambda:post_private(q,g,h),durable_marker)
    except q.Stop as e:
        report["state"] = str(e)
    except Exception:
        report["state"] = "correction_unavailable_no_replay"
    report.update(db_calls=g.db_calls+recheck.db_calls,db_rows=g.db_rows+recheck.db_rows,
                  db_bytes=g.db_bytes+recheck.db_bytes,provider_gets=g.provider_calls,
                  local_health_gets=g.local_health_gets)
    print(FRAME+json.dumps(report,separators=(",",":")),flush=True)
    return 0 if report["verified_private"] else 2

def selftest(q):
    import tempfile
    owner = "UC"+"o"*22
    def doc(privacy, **extra):
        return {"items":[{"id":VIDEO,"snippet":{"channelId":owner},
                         "status":{"privacyStatus":privacy,"uploadStatus":"processed",**extra}}]}
    assert exact_visibility(q,200,doc("public"),owner)=="public"
    for bad in (doc("private",publishAt="future"), {"items":[]},
                {"items":[{"id":"xxxxxxxxxxx","snippet":{"channelId":owner},"status":{"privacyStatus":"public"}}]}):
        try: exact_visibility(q,200,bad,owner)
        except q.Stop: pass
        else: raise AssertionError("unsafe remote identity accepted")
    good_job={"id":q.JOB,"outputRecordId":q.RID,"idempotencyKey":q.IDEM,"videoId":VIDEO,"status":"completed"}
    exact_job(q,200,good_job)
    try: exact_job(q,200,{**good_job,"videoId":"xxxxxxxxxxx"})
    except q.Stop: pass
    else: raise AssertionError("different video admitted")
    calls=[]
    def mark(): calls.append("reserve")
    def confirm(): calls.append("confirm")
    def mutate(): calls.append("post"); return 200
    def read(): calls.append("read"); return "private"
    r={"verified_private":False,"provider_privacy_posts":0}
    correction(q,r,lambda:"public",confirm,read,mutate,mark)
    assert calls==["confirm","reserve","post","read"] and r["verified_private"] and r["provider_privacy_posts"]==1
    calls.clear()
    correction(q,{},lambda:"private",confirm,read,mutate,mark)
    assert not calls
    calls.clear()
    def bad_confirm(): raise q.Stop("changed")
    try: correction(q,{},lambda:"public",bad_confirm,read,mutate,mark)
    except q.Stop: pass
    else: raise AssertionError("changed hold accepted")
    assert not calls
    def invalid_read(): raise TimeoutError()
    r={"verified_private":False,"provider_privacy_posts":0}
    correction(q,r,lambda:"public",confirm,invalid_read,mutate,mark)
    assert r["state"]=="privacy_readback_unconfirmed_no_replay" and not r["verified_private"] and r["provider_privacy_posts"]==1
    with tempfile.TemporaryDirectory() as t:
        p=Path(t)/MARKER_NAME
        reserve(q,p)
        try: reserve(q,p)
        except q.Stop: pass
        else: raise AssertionError("duplicate intent admitted")
    print("PRIVATE_SCOPE_SELF_TEST_PASS")
    return 0

if __name__ == "__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--qualifier",required=True)
    p.add_argument("--self-test",action="store_true")
    a=p.parse_args()
    q=load_qualifier(a.qualifier)
    sys.exit(selftest(q) if a.self_test else run(q))
