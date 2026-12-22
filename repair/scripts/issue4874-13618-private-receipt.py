"""#4874: exact read-only evidence of the premature C2612 YouTube staging.
Records only the exact existing video identity and private-state evidence in the held
canonical row, after fresh owner verification. No provider mutation or approval.
"""
import json
from datetime import datetime, timezone
import re
import sys
from pathlib import Path
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError, URLError

N = 13618
VIDEO = "eKITCQUkOB0"
RECONCILIATION = "SM_Premature_YouTube_Privacy_Reconciliation_4874"
RID = "recc78eb173ce1a4a"
PROFILE = "3d0d5221-9e53-4513-972c-67b70963a97d"
JOB = "05b1b386-f988-4176-b1a0-f7fab5c7827a"
IDEM = "YT-13618-recc78eb173ce1a4a-BASE"
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
CHICAGO_PUBLIC = "https://youtube-upload.chicagoshining.com"
CHICAGO_LOCAL = "http://127.0.0.1:3340"
HOLD = {"Premature YouTube upload in this family. Require final approval before publishing.",
        "Unapproved YouTube staging detected. Preserve remote receipt and require human review before release."}
PREFIX = {"Chicago": "", "Los Angeles": "LA_", "Miami": "MIAMI_", "New York City": "NYC_"}
COLS = ("output_number,airtable_record_id,content_profile_id,platform,review_status,do_not_publish,"
        "auto_publish_enabled,publish_hold_reason,published_at,platform_post_url,"
        "job:error_messages->>YouTube_Upload_Job_ID,idem:error_messages->>YouTube_Idempotency_Key,"
        "video:error_messages->>YouTube_Video_ID")
RECEIPT_COLS = COLS + ",id,updated_at,output_status,render_status,publish_status,publish_hold_source,scheduled_post_date,studio_scheduled_at,error_messages"
class Stop(Exception):
    pass

def need(condition, code):
    if not condition:
        raise Stop(code)

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

class Getter:
    def __init__(self):
        self.opener = build_opener(NoRedirect())
        self.db_calls = self.db_rows = self.db_bytes = self.provider_calls = self.local_health_gets = 0
    def get(self, url, headers, cap=131072):
        try:
            with self.opener.open(Request(url, headers=headers, method="GET"), timeout=45) as r:
                raw = r.read(cap + 1)
                need(len(raw) <= cap, "response_budget_exceeded")
                return r.status, json.loads(raw), len(raw)
        except HTTPError as e:
            return e.code, None, 0
        except (URLError, TimeoutError, ValueError, OSError):
            return 0, None, 0
    def db(self, table, query, headers, cap_rows):
        need(table in {"platform_outputs", "content_profiles", "engagement_settings"}, "table_scope")
        need(self.db_calls < 4 and query["limit"] == str(cap_rows + 1), "db_scope_or_calls")
        self.db_calls += 1
        code, rows, size = self.get(PROJECT + "/rest/v1/" + table + "?" + urlencode(query), headers)
        need(code == 200 and isinstance(rows, list), "exact_source_unavailable")
        self.db_rows += len(rows)
        self.db_bytes += size
        need(len(rows) <= cap_rows and self.db_rows <= 7 and self.db_bytes <= 262144, "db_budget_exceeded")
        return rows
    def local_chicago(self, city, base):
        need(city == "Chicago" and base.rstrip("/") == CHICAGO_PUBLIC, "wrong_chicago_local_owner")
        need(self.local_health_gets == 0, "local_health_budget")
        self.local_health_gets += 1
        code, doc, _ = self.get(CHICAGO_LOCAL+"/health", {}, 16384)
        need(code == 200 and isinstance(doc, dict) and doc.get("ok") is True and
             doc.get("service") == "sm-pipeline-youtube-uploader" and doc.get("oauthConfigured") is True,
             "local_chicago_uploader_not_verified")
        return CHICAGO_LOCAL
    def provider(self, base, path, headers):
        u = urlsplit(base)
        need((base == CHICAGO_LOCAL and self.local_health_gets == 1) or (u.scheme == "https" and bool(u.hostname) and
             (u.hostname == "chicagoshining.com" or u.hostname.endswith(".chicagoshining.com")) and
             u.port in (None, 443) and not u.username and not u.password and not u.query and
             not u.fragment and u.path in ("", "/")), "wrong_provider_config")
        need(self.provider_calls < 2 and
             (path == "/youtube/jobs/" + JOB or re.fullmatch(r"/youtube/videos/[A-Za-z0-9_-]{11}", path)),
             "provider_scope")
        self.provider_calls += 1
        code, doc, _ = self.get(base.rstrip("/") + path, headers, 131072)
        return code, doc

def validate_output(o):
    need(o.get("output_number") == N and o.get("airtable_record_id") == RID and
         o.get("content_profile_id") == PROFILE and o.get("platform") == "YouTube" and
         o.get("job") == JOB and o.get("idem") == IDEM, "output_identity_changed")
    need(o.get("do_not_publish") is True and o.get("auto_publish_enabled") is False and
         o.get("publish_hold_reason") in HOLD and o.get("review_status") != "Approved" and
         not o.get("published_at") and not o.get("platform_post_url"), "hold_or_receipt_changed")
    need(not o.get("video") or bool(re.fullmatch(r"[A-Za-z0-9_-]{11}", o["video"])), "saved_video_invalid")

def status_enum(value, choices):
    return value if isinstance(value, str) and value in choices else "unknown"

def disposition(code, job, o, get_video, channel):
    out = {"job_http":code, "state":"job_unavailable_inconclusive", "job_identity":False,
           "video_id":None, "remote_owner_verified":False, "remote_privacy":"unknown",
           "remote_public_verified":False}
    if code != 200 or not isinstance(job, dict):
        return out
    if not (job.get("id") == JOB and job.get("idempotencyKey") == IDEM and job.get("outputRecordId") == RID):
        out["state"] = "original_job_identity_mismatch"
        return out
    out["job_identity"] = True
    out["job_status"] = status_enum(job.get("status"), {"queued","uploading","processing","completed","done","succeeded","failed","running"})
    video = job.get("videoId")
    if not isinstance(video, str) or not re.fullmatch(r"[A-Za-z0-9_-]{11}", video):
        out["state"] = "original_job_has_no_verified_video_id"
        return out
    if o.get("video") and o["video"] != video:
        out["state"] = "saved_video_identity_disagrees"
        return out
    out["video_id"] = video
    code, doc = get_video(video)
    out["video_http"] = code
    items = doc.get("items") if isinstance(doc, dict) else None
    if code != 200 or not isinstance(items, list) or len(items) != 1 or not isinstance(items[0], dict):
        out["state"] = "video_receipt_unavailable_inconclusive"
        return out
    item = items[0]
    if item.get("id") != video or (item.get("snippet") or {}).get("channelId") != channel:
        out["state"] = "video_owner_or_identity_mismatch"
        return out
    out["remote_owner_verified"] = True
    out["remote_privacy"] = status_enum((item.get("status") or {}).get("privacyStatus"), {"private","unlisted","public"})
    out["remote_upload_status"] = status_enum((item.get("status") or {}).get("uploadStatus"), {"deleted","failed","processed","rejected","uploaded"})
    out["remote_processing_status"] = status_enum((item.get("processingDetails") or {}).get("processingStatus"), {"processing","succeeded","failed","terminated"})
    out["remote_public_verified"] = out["remote_privacy"] == "public"
    out["remote_has_publish_at"] = bool((item.get("status") or {}).get("publishAt"))
    out["state"] = "exact_original_video_owner_verified"
    return out

def single(rows):
    need(len(rows) == 1, "exact_one_row_required")
    return rows[0]

def settings_query(names):
    return {"select":"name:payload->>Setting_Name,value:payload->>Setting_Value",
            "payload->>Setting_Name":"in.("+",".join(sorted(names))+")",
            "payload->>Active":"in.(true,True)","payload->>source":"eq.pipeline","limit":str(len(names)+1)}

def config():
    path = Path("Services") / "pipeline-runner" / "service" / ".env"
    names = {"SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"}
    out = {}
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        k, sep, v = line.partition("=")
        if sep and k.strip() in names:
            out[k.strip()] = v.strip().strip("\"'")
    need(out.get("SUPABASE_URL","").rstrip("/") == PROJECT and bool(out.get("SUPABASE_SERVICE_ROLE_KEY")), "source_config_unavailable")
    return out["SUPABASE_SERVICE_ROLE_KEY"]

def validate_receipt_scope(o):
    validate_output(o)
    need(o.get("review_status") is None and o.get("publish_hold_source") == "pipeline" and
         o.get("output_status") == "Ready for Review" and o.get("render_status") == "Rendered" and
         o.get("publish_status") == "Publishing" and not o.get("scheduled_post_date") and
         not o.get("studio_scheduled_at") and bool(o.get("updated_at")) and
         bool(re.fullmatch(r"[a-f0-9-]{36}", o.get("id", ""))), "receipt_scope_changed")
    bag = o.get("error_messages")
    need(isinstance(bag, dict) and bag.get("YouTube_Upload_Job_ID") == JOB and
         bag.get("YouTube_Idempotency_Key") == IDEM and
         bag.get("YouTube_Video_ID") in (None, "", VIDEO), "receipt_bag_changed")
    return bag

def build_receipt(o, evidence, at):
    bag = validate_receipt_scope(o)
    need(evidence.get("video_id") == VIDEO and evidence.get("job_identity") is True and
         evidence.get("job_status") == "completed" and evidence.get("remote_owner_verified") is True and
         evidence.get("remote_privacy") == "private" and evidence.get("remote_has_publish_at") is False and
         evidence.get("remote_upload_status") == "processed" and evidence.get("remote_processing_status") == "succeeded" and
         evidence.get("privacy_intent_matches_exact") is True, "private_owner_receipt_not_verified")
    previous = bag.get(RECONCILIATION)
    if previous is not None:
        need(isinstance(previous, dict) and previous.get("video_id") == VIDEO and
             previous.get("job_id") == JOB and previous.get("actual_privacy") == "private" and
             bag.get("YouTube_Video_ID") == VIDEO, "existing_reconciliation_conflict")
        return None
    return {**bag, "YouTube_Video_ID":VIDEO, RECONCILIATION:{
        "issue":4874,"output":N,"record":RID,"job_id":JOB,"idempotency_key":IDEM,
        "video_id":VIDEO,"remote_owner_verified":True,"actual_privacy":"private",
        "remote_upload_status":"processed","remote_processing_status":"succeeded",
        "remote_publish_at_present":False,"verified_at":at,
        "previous_public_verification_run":50830514877,
        "private_verification_run":51044418654,
        "privacy_change_authorized_by_content_owner":True,
        "publishing_authorized":False,"hold_preserved":True,"reupload_authorized":False}}

def persist_receipt(g, o, bag, headers):
    query = {"id":"eq."+o["id"],"output_number":"eq."+str(N),"airtable_record_id":"eq."+RID,
             "content_profile_id":"eq."+PROFILE,"platform":"eq.YouTube",
             "updated_at":"eq."+o["updated_at"],"review_status":"is.null","do_not_publish":"eq.true",
             "auto_publish_enabled":"eq.false","publish_hold_source":"eq.pipeline",
             "publish_hold_reason":"eq."+o["publish_hold_reason"],"output_status":"eq.Ready for Review",
             "render_status":"eq.Rendered","publish_status":"eq.Publishing","published_at":"is.null",
             "platform_post_url":"is.null","scheduled_post_date":"is.null","studio_scheduled_at":"is.null",
             "error_messages->>YouTube_Upload_Job_ID":"eq."+JOB,
             "error_messages->>YouTube_Idempotency_Key":"eq."+IDEM,
             "select":"output_number,video:error_messages->>YouTube_Video_ID,marker:error_messages->"+RECONCILIATION+",do_not_publish,auto_publish_enabled,review_status,publish_status,published_at,platform_post_url"}
    need(g.db_calls < 4, "receipt_patch_budget")
    g.db_calls += 1
    url = PROJECT+"/rest/v1/platform_outputs?"+urlencode(query)
    payload = json.dumps({"error_messages":bag},separators=(",",":")).encode()
    need(len(payload) <= 131072, "receipt_payload_budget")
    h = {**headers,"Content-Type":"application/json","Prefer":"return=representation"}
    try:
        with g.opener.open(Request(url,data=payload,headers=h,method="PATCH"),timeout=45) as r:
            raw = r.read(4097)
            need(len(raw)<=4096,"receipt_patch_response_budget")
            result=json.loads(raw)
            need(r.status==200 and isinstance(result,list) and len(result)<=1,"receipt_patch_result_unknown")
            need(len(result)==1,"receipt_cas_not_applied")
            row=result[0]
            need(row.get("output_number")==N and row.get("video")==VIDEO and
                 row.get("marker")==bag[RECONCILIATION] and row.get("do_not_publish") is True and
                 row.get("auto_publish_enabled") is False and row.get("review_status") is None and
                 row.get("publish_status")=="Publishing" and not row.get("published_at") and
                 not row.get("platform_post_url"),"receipt_mutation_readback_unconfirmed")
            g.db_rows+=1;g.db_bytes+=len(raw)
    except HTTPError as e:
        raise Stop("receipt_patch_http_"+str(e.code))
    except (URLError,TimeoutError,ValueError,OSError):
        raise Stop("receipt_patch_unknown_no_replay")

def run():
    g = Getter()
    report = {"output":N,"read_only":False,"receipt_patch_attempts":0,"output_writes":0,"provider_writes":0,"approval_actions":0,
              "publish_calls":0,"retry_authorized":False,"hold_release_authorized":False}
    try:
        code, health, _ = g.get("http://127.0.0.1:3350/health", {}, 131072)
        need(code == 200 and health.get("ok") is True and health.get("studio_write_source") == "supabase" and
             health.get("studio_runner_output_read_source") == "supabase", "runner_authority_unverified")
        key = config()
        headers = {"apikey":key,"Authorization":"Bearer "+key,"Accept":"application/json"}
        o = single(g.db("platform_outputs", {"select":RECEIPT_COLS,"output_number":"eq."+str(N),"airtable_record_id":"eq."+RID,"limit":"2"}, headers, 1))
        validate_receipt_scope(o)
        p = single(g.db("content_profiles", {"select":"id,market_name","id":"eq."+PROFILE,"limit":"2"}, headers, 1))
        city = p.get("market_name")
        need(p.get("id") == PROFILE and city in PREFIX, "canonical_market_unverified")
        report["canonical_market"] = city
        prefix = PREFIX[city]
        names = {prefix+"YOUTUBE_CHANNEL_ID", prefix+"YOUTUBE_UPLOAD_SERVICE_URL",
                 prefix+"YOUTUBE_UPLOAD_SERVICE_SHARED_SECRET", "YOUTUBE_UPLOAD_SERVICE_SHARED_SECRET"}
        rows = g.db("engagement_settings", settings_query(names), headers, len(names))
        values = {}
        for row in rows:
            name = row.get("name")
            need(name in names and name not in values and isinstance(row.get("value"),str), "duplicate_or_invalid_setting")
            values[name] = row["value"]
        base = values.get(prefix+"YOUTUBE_UPLOAD_SERVICE_URL","")
        channel = values.get(prefix+"YOUTUBE_CHANNEL_ID","")
        secret = values.get(prefix+"YOUTUBE_UPLOAD_SERVICE_SHARED_SECRET") or values.get("YOUTUBE_UPLOAD_SERVICE_SHARED_SECRET")
        need(base and re.fullmatch(r"UC[A-Za-z0-9_-]{22}",channel) and secret, "incomplete_exact_owner_config")
        base = g.local_chicago(city, base)
        report["route"] = "documented_authenticated_chicago_loopback"
        marker=Path("Services")/"youtube-uploader"/"service"/"data"/"issue4874-13618-eKITCQUkOB0-private-intent-v1.json"
        report["privacy_intent_marker_present"]=marker.exists()
        report["privacy_intent_matches_exact"]=False
        if marker.exists():
            try:
                q=json.loads(marker.read_text(encoding="utf-8"))
                report["privacy_intent_matches_exact"]=(q.get("output")==N and q.get("record")==RID and q.get("job")==JOB and q.get("video")=="eKITCQUkOB0" and q.get("requested_privacy")=="private")
            except Exception:
                pass
        h = {"X-SM-Pipeline-Key":secret,"Accept":"application/json"}
        code, job = g.provider(base, "/youtube/jobs/"+JOB, h)
        report.update(disposition(code, job, o, lambda v:g.provider(base,"/youtube/videos/"+v,h),channel))
        updated=build_receipt(o,report,datetime.now(timezone.utc).isoformat())
        if updated is None:
            report["receipt_verified"]=True
            report["state"]="already_reconciled"
        else:
            report["receipt_patch_attempts"]=1
            # One exact revision compare-and-set; no provider or lifecycle mutation.
            persist_receipt(g,o,updated,headers)
            report["output_writes"]=1
            report["receipt_verified"]=True
            report["state"]="receipt_reconciled_hold_preserved"
    except Stop as e:
        report["state"] = str(e)
    except Exception:
        report["state"] = "diagnostic_unavailable"
    report.update(db_calls=g.db_calls,db_rows=g.db_rows,db_bytes=g.db_bytes,provider_gets=g.provider_calls,local_health_gets=g.local_health_gets)
    print("ISSUE4874_13618_RECEIPT_RESULT="+json.dumps(report,separators=(",",":")))
    return 0

def selftest():
    assert settings_query({"YOUTUBE_CHANNEL_ID"})["payload->>Active"] == "in.(true,True)"
    g=Getter()
    def mock_health(url, headers, cap):
        assert url == CHICAGO_LOCAL+"/health" and not headers
        return 200, {"ok":True,"service":"sm-pipeline-youtube-uploader","oauthConfigured":True}, 100
    g.get=mock_health
    assert g.local_chicago("Chicago",CHICAGO_PUBLIC) == CHICAGO_LOCAL
    for city,base in [("Los Angeles",CHICAGO_PUBLIC),("Chicago","https://other.chicagoshining.com")]:
        try:
            Getter().local_chicago(city,base)
        except Stop:
            pass
        else:
            raise AssertionError("wrong owner admitted")
    owner = "UC"+"o"*22
    v = "abcdefghijk"
    good = {"id":JOB,"idempotencyKey":IDEM,"outputRecordId":RID,"status":"completed","videoId":v}
    def video(x):
        assert x == v
        return 200, {"items":[{"id":v,"snippet":{"channelId":owner},"status":{"privacyStatus":"private","uploadStatus":"processed"}}]}
    def forbidden(x):
        raise AssertionError("unexpected provider read")
    o = {"output_number":N,"airtable_record_id":RID,"content_profile_id":PROFILE,"platform":"YouTube",
         "job":JOB,"idem":IDEM,"do_not_publish":True,"auto_publish_enabled":False,
         "publish_hold_reason":next(iter(HOLD))}
    validate_output(o)
    for change in ({"do_not_publish":False},{"review_status":"Approved"},{"job":"wrong"},{"content_profile_id":"wrong"},{"platform_post_url":"existing"}):
        try:
            validate_output({**o,**change})
        except Stop:
            pass
        else:
            raise AssertionError("unsafe scope")
    assert disposition(404,None,o,forbidden,owner)["state"] == "job_unavailable_inconclusive"
    assert not disposition(200,{**good,"outputRecordId":"wrong"},o,forbidden,owner)["job_identity"]
    assert disposition(200,{**good,"videoId":None},o,forbidden,owner)["state"] == "original_job_has_no_verified_video_id"
    assert disposition(200,good,{**o,"video":"xxxxxxxxxxx"},forbidden,owner)["state"] == "saved_video_identity_disagrees"
    p = disposition(200,good,o,video,owner)
    assert p["remote_owner_verified"] and p["remote_privacy"] == "private" and not p["remote_public_verified"]
    assert not disposition(200,good,o,video,"UC"+"x"*22)["remote_owner_verified"]
    assert disposition(200,good,o,lambda _: (404,None),owner)["state"] == "video_receipt_unavailable_inconclusive"
    scoped = {**o,"id":"a"*8+"-"+"a"*4+"-"+"a"*4+"-"+"a"*4+"-"+"a"*12,
              "updated_at":"2026-12-22T00:00:00Z","output_status":"Ready for Review","render_status":"Rendered",
              "publish_status":"Publishing","publish_hold_source":"pipeline",
              "error_messages":{"YouTube_Upload_Job_ID":JOB,"YouTube_Idempotency_Key":IDEM,"unrelated":"keep"}}
    evidence = {**p,"video_id":VIDEO,"job_status":"completed","remote_processing_status":"succeeded",
                "privacy_intent_matches_exact":True}
    b = build_receipt(scoped,evidence,"test")
    assert b["YouTube_Video_ID"]==VIDEO and b["unrelated"]=="keep" and not b[RECONCILIATION]["publishing_authorized"]
    assert build_receipt({**scoped,"error_messages":b},evidence,"test") is None
    for bad in ({"remote_privacy":"public"},{"remote_owner_verified":False},{"remote_has_publish_at":True},{"video_id":v}):
        try: build_receipt(scoped,{**evidence,**bad},"test")
        except Stop: pass
        else: raise AssertionError("unsafe evidence")
    try: build_receipt({**scoped,"scheduled_post_date":"test"},evidence,"test")
    except Stop: pass
    else: raise AssertionError("scheduled output accepted")
    print("Hermetic assertions: exact scope, disallowed approvals, identity, missing receipt, remote owner, private state; no live calls")
    return 0

if __name__ == "__main__":
    sys.exit(selftest() if sys.argv[1:] == ["--self-test"] else run())

