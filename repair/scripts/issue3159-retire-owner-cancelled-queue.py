"""#3159: retire only obsolete, unleased incident producer queue entries.

Canonical cancellation / deletion evidence is mandatory. Protected reservations
are not edited; this is not a publishing or scheduling operation.
"""
import json
import os
from pathlib import Path
import sqlite3
import sys

BASE = Path.cwd() / "Services" / "pipeline-runner" / "service"
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
TARGETS = {
    "rec2yYRS9aVFeK1r3": ("spj-ecee66d967b7", {11322,11323}, {11318,11319,11320,11321}, "done"),
    "recCvbE76r6zKUV1l": ("spj-083e1f3650ac", {11388,11389}, {11384,11385,11386,11387}, "done"),
    "recp4apT5iDDfphbh": ("spj-0e8e0ebc1337", {11252,11253}, {11254,11255,11256,11257}, "done"),
    "recvvIEptTyAi39IF": ("spj-79228aa334ad", {11390,11391}, set(), "cancelled"),
    "recWz4cmYNpDuxbsy": ("spj-fc7ae4feb567", {11398}, {11399}, "protected"),
    "recrGxlPy9WgeIGGu": ("spj-a595651785f9", set(), {11400,11401,11402,11403,11404,11405}, "protected"),
}
DIRECTIVES = {
    "rec2yYRS9aVFeK1r3": {"34df1d91-9a98-40f1-89d3-b1f6dd749339","432042f6-4add-438d-ae36-c765c4a32698"},
    "recCvbE76r6zKUV1l": {"0c4edc0c-184a-49d2-bbc3-33a04d49cb52","e9cd18f7-f72d-4870-adce-d0761bb24606"},
    "recp4apT5iDDfphbh": {"0240fc15-7955-4933-aa89-34cbbaa1170f","78b80c02-229f-4aac-a02e-70b257df06f9"},
    "recvvIEptTyAi39IF": {"69dacd27-1330-4796-baf4-3ab5ff4318f6","de4260ae-a66a-45dc-b729-ae912b6c0f6f"},
    "recWz4cmYNpDuxbsy": {"5e1c5151-13ac-4dd7-9086-d2ea6e603f59"},
}
RESERVED = {
    11399: ("2026-12-23T00:33:00", "2026-11-26T05:40:18.368"),
    11404: ("2026-12-23T19:15:00", "2026-11-26T13:31:35.88"),
    11405: ("2026-12-22T08:41:00", "2026-11-26T13:31:35.354"),
}

def require(value, reason):
    if not value:
        raise RuntimeError(reason)

def retire(db, eligible):
    """Atomic SQLite retirement. Never delete running/queued or leased rows."""
    db.execute("BEGIN IMMEDIATE")
    try:
        result = {}
        for request in sorted(eligible):
            require(request in TARGETS, "unexpected_request")
            rows = db.execute("SELECT state,token,lease_until,resume_requested FROM producer_jobs WHERE request_id=?", (request,)).fetchall()
            require(len(rows) <= 1, "duplicate_queue_identity")
            if not rows:
                result[request] = "already_absent"
                continue
            state, token, lease, resume = rows[0]
            if state != "paused" or token is not None or lease is not None or resume not in (0,1):
                result[request] = "preserved_" + str(state)
                continue
            n = db.execute("DELETE FROM producer_jobs WHERE request_id=? AND state='paused' AND token IS NULL AND lease_until IS NULL AND resume_requested=?", (request,resume)).rowcount
            require(n == 1, "retirement_cas_failed")
            result[request] = "retired"
        db.commit()
        return result
    except BaseException:
        db.rollback()
        raise

def canonical(read, request):
    job_id, deleted, remaining, mode = TARGETS[request]
    rows = read("production_requests", {"airtable_record_id":"eq."+request, "select":"request_status,production_job,promoted_content_item_id"})
    require(len(rows)==1, "request_identity")
    r=rows[0]; j=r["production_job"]
    require(j["job_id"]==job_id, "job_identity")
    if mode=="done":
        require(j["step"]=="done" and j.get("detail")=="Owner cancelled unfinished Stories; remaining rendered siblings preserved", "cancellation_changed")
    elif mode=="cancelled":
        require(r["request_status"]=="Cancelled" and j.get("detail")=="Owner cancelled all outputs; do not recover" and r["promoted_content_item_id"] is None, "cancelled_parent_changed")
    else:
        # Only the obsolete incident recovery queue is retired. The surviving
        # reserved outputs remain blocked and their scheduling is not changed.
        require(j["step"]=="render", "protected_job_changed")
    if deleted:
        require(not read("platform_outputs", {"output_number":"in.("+",".join(map(str,sorted(deleted)))+")","select":"id"}), "discarded_output_recreated")
    if request in DIRECTIVES:
        d=read("production_request_outputs", {"id":"in.("+",".join(sorted(DIRECTIVES[request]))+")","select":"id,enabled,platform_output_id,production_request_airtable_id"})
        require({x["id"] for x in d}==DIRECTIVES[request] and all(x["enabled"] is False and x["platform_output_id"] is None and x["production_request_airtable_id"]==request for x in d), "discard_directive_changed")
    if remaining:
        require(r["promoted_content_item_id"], "remaining_parent_missing")
        outputs=read("platform_outputs",{"content_item_id":"eq."+r["promoted_content_item_id"],"select":"output_number,render_status,output_status,review_status,scheduled_post_date,studio_scheduled_at,updated_at,final_file_url,remotion_job_id"})
        require({x["output_number"] for x in outputs}==remaining, "remaining_output_set_changed")
        for o in outputs:
            number=o["output_number"]
            if number in RESERVED:
                date,rev=RESERVED[number]
                require((o["scheduled_post_date"] or "").startswith(date) and (o["updated_at"] or "").startswith(rev) and o["render_status"]=="Blocked" and not o["final_file_url"] and not o["remotion_job_id"], "reservation_output_changed")
            else:
                require(o["render_status"]=="Rendered" and o["output_status"] in ("Approved for Publishing","Published") and o["final_file_url"], "completed_sibling_changed")
    return mode

def main():
    import requests
    from dotenv import load_dotenv
    require((BASE/".env").is_file(),"runner_env_missing")
    load_dotenv(BASE/".env",override=False)
    require(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    headers={"apikey":key,"Authorization":"Bearer "+key}
    def read(table,params):
        resp=requests.get(PROJECT+"/rest/v1/"+table,params={**params,"limit":25},headers=headers,timeout=20,allow_redirects=False)
        require(resp.status_code==200,"canonical_read_failed")
        rows=resp.json()
        require(isinstance(rows,list) and len(rows)<25,"canonical_read_bound")
        return rows
    def health():
        w=requests.get("http://127.0.0.1:3350/admin/workload",headers={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]},timeout=15,allow_redirects=False).json()
        require(w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase")=="closed" and w.get("max_jobs")==2 and w.get("combined_heavy_active",99)<=2,"governor_contract")
        return {k:w.get(k) for k in ("active_jobs","queued_jobs","paused_jobs","combined_heavy_active","max_jobs","database_circuit_phase","admission_paused","supabase_requests")}
    before=health()
    path=Path(os.environ["STUDIO_GOVERNOR_DB_PATH"])
    require(path.is_absolute() and path.is_file(),"queue_db_missing")
    eligible=set()
    for request in TARGETS:
        mode=canonical(read,request)
        eligible.add(request)
        print("RETIRE3159_CANONICAL="+json.dumps({"request":request,"mode":mode}),flush=True)
    with sqlite3.connect(path.resolve().as_uri()+"?mode=rw",uri=True,timeout=3,isolation_level=None) as db:
        result=retire(db,eligible)
        states={r[0]:r[1] for r in db.execute("SELECT request_id,state FROM producer_jobs WHERE request_id IN (?,?,?,?,?,?)",tuple(TARGETS))}
    for request,state in result.items():
        if state in ("retired","already_absent"):
            require(request not in states,"queue_retirement_readback")
    # No canonical mutations, new producer admissions, or provider writes.
    after=health()
    print("RETIRE3159_RESULT="+json.dumps({"before":before,"after":after,"results":result,"remaining_target_states":states}),flush=True)
    require(not states,"incident_queue_entries_remain")
    print("RETIRE3159_PASS",flush=True)

def selftest():
    db=sqlite3.connect(":memory:",isolation_level=None)
    db.execute("CREATE TABLE producer_jobs(request_id TEXT PRIMARY KEY,state TEXT,token TEXT,lease_until REAL,resume_requested INTEGER)")
    keys=list(TARGETS)
    db.executemany("INSERT INTO producer_jobs VALUES(?,?,?,?,?)",[
        (keys[0],"paused",None,None,0),(keys[1],"running","lease",123,0),
        (keys[2],"queued",None,None,0),(keys[3],"paused","lease",None,0),
        (keys[4],"paused",None,None,1),("unrelated","paused",None,None,0)])
    x=retire(db,set(keys))
    assert x[keys[0]]=="retired" and x[keys[5]]=="already_absent"
    assert all(x[k].startswith("preserved_") for k in keys[1:4])
    assert x[keys[4]]=="retired"
    assert db.execute("SELECT count(*) FROM producer_jobs").fetchone()[0]==4
    assert db.execute("SELECT state FROM producer_jobs WHERE request_id='unrelated'").fetchone()[0]=="paused"
    assert retire(db,{keys[0]})[keys[0]]=="already_absent"
    try:
        retire(db,{"unrelated"})
    except RuntimeError:
        pass
    else:
        raise AssertionError("unrelated retirement accepted")
    print("RETIRE3159_SELFTEST_PASS")

if __name__=="__main__":
    try:
        if len(sys.argv)==2 and sys.argv[1]=="selftest":
            selftest()
        elif len(sys.argv)==1:
            main()
        else:
            raise RuntimeError("invalid_mode")
    except Exception as exc:
        # Do not dump credentials, HTTP bodies or local paths.
        print("RETIRE3159_ERROR="+(str(exc) if isinstance(exc,RuntimeError) and str(exc).replace("_","").isalnum() else type(exc).__name__),flush=True)
        sys.exit(1)
