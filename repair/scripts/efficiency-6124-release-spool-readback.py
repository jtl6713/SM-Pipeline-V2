"""Read-only exact managed renderer receipt and runner spool reconciliation.
No database network, provider mutation, job submission or renderer restart."""
import collections,hashlib,json,os,re,sqlite3,stat,sys,time,urllib.request
from pathlib import Path
JOB=re.compile(r"job-\d{14}-[a-f0-9]{8}-[a-f0-9]{32}")
LIMIT=2000
STATES={"pending","claimed","recorded","protected"}
# Exact verified #6197 deployment receipt, 2027-01-01 16:23:17.314 UTC.
ENROLLMENT_CUTOVER=1798820597.314
OUTCOME_REASONS={"enrolled_precommit","enrolled_verified","unspecified","invalid_identity","canonical_pending_commit","canonical_identity_mismatch","drive_identity_mismatch","release_unverified","transport_unavailable","receipt_recorded"}
def need(ok,why):
    if not ok:raise RuntimeError(why)
def safe(p):
    for q in (p,*p.parents):
        if not q.exists():continue
        s=q.lstat()
        need(not stat.S_ISLNK(s.st_mode) and not getattr(s,"st_file_attributes",0)&0x400,"unsafe_path")
def small_json(p):
    safe(p)
    if not p.is_file():return None
    need(p.stat().st_size<=16384,"receipt_too_large")
    return json.loads(p.read_bytes())
def valid_receipt(r,j):
    return isinstance(r,dict) and r.get("version")==1 and r.get("job_id")==j["jobId"] and r.get("filename")==j["filename"] and r.get("state")=="retained_pending_dependency_fence" and isinstance(r.get("output_id"),str) and bool(r["output_id"]) and isinstance(r.get("drive_file_id"),str) and bool(r["drive_file_id"]) and isinstance(r.get("preview_key"),str) and r["preview_key"].startswith("studio/previews/") and re.fullmatch(r"[a-f0-9]{64}",str(r.get("sha256") or "")) is not None and type(r.get("size_bytes")) is int and r["size_bytes"]>0
def absent(p):
    # A dangling symlink or reparse point is not absence.
    safe(p.parent)
    try:p.lstat()
    except FileNotFoundError:return True
    return False
def completion(root,j):
    job=j["jobId"]; private=root["private"]/job
    if not absent(private):return None
    p=root["ledger"]/(job+".complete.json")
    if absent(p):return None
    owner_path=root["ledger"]/(job+".owner.json")
    release_path=root["receipts"]/(job+".json")
    for f in (p,owner_path,release_path):
        safe(f)
        if absent(f):return None
        st=f.lstat()
        if not stat.S_ISREG(st.st_mode) or st.st_nlink!=1:return None
    done=small_json(p);owner=small_json(owner_path);receipt=small_json(release_path)
    if not isinstance(owner,dict) or not isinstance(done,dict):return None
    if not (owner.get("schema")==1 and done.get("schema")==1
        and owner.get("jobId")==job==done.get("jobId")
        and re.fullmatch(r"[a-f0-9]{32}",str(owner.get("nonce") or ""))
        and done.get("nonce")==owner["nonce"]
        and valid_receipt(receipt,j) and done.get("release_sha256")==receipt["sha256"]):return None
    n,b=done.get("files_removed"),done.get("bytes_removed")
    if not (type(n) is int and 0<=n<=20000 and type(b) is int and 0<=b<=2**53-1 and (n!=0 or b==0)):return None
    if not absent(private):return None
    return {"job_sha256":hashlib.sha256(job.encode()).hexdigest(),"files":n,"bytes":b,"receipt_mtime_ms":p.stat().st_mtime_ns//1000000}
def native_chain(root,j,spool,done):
    """Exact durable recorded native release, retained final and physical absence.
    Does not assign a process ID: record-only requests share the same spool."""
    if not spool or spool[0]!="recorded" or type(spool[1]) is not int or spool[1]<1:return False
    try:
        updated,raw=spool[4],spool[5]
        if not isinstance(updated,(int,float)) or not isinstance(raw,str) or len(raw)>65536:return False
        if updated*1000<1798791155860 or done["receipt_mtime_ms"]<1798791155860:return False
        # Settlement may follow a concurrent renderer sweep by seconds.
        if updated*1000>done["receipt_mtime_ms"]+300000:return False
        p=json.loads(raw);r=small_json(root["receipts"]/(j["jobId"]+".json"))
        if not valid_receipt(r,j) or p.get("canonical_readback") is not True or p.get("drive_readback") is not True:return False
        if any(p.get(k)!=r.get(k) for k in ("job_id","filename","output_id","drive_file_id","preview_key","sha256","size_bytes")):return False
        final=root["private"].parent/"out"/j["filename"]
        safe(final);st=final.lstat()
        return stat.S_ISREG(st.st_mode) and st.st_nlink==1 and st.st_size==p["size_bytes"] and absent(root["private"]/j["jobId"])
    except (OSError,ValueError,RuntimeError,KeyError,TypeError,AttributeError):return False
def enrollment_origin(spool,observed):
    """Verify stored first-enrollment identity, not producer or executor attribution."""
    if not spool or len(spool)<12 or all(x is None for x in spool[9:12]):return "not_recorded"
    origin,digest,created=spool[9:12]
    if origin not in ("precommit_intent","verified_enqueue") or not isinstance(digest,str) or not re.fullmatch(r"[a-f0-9]{64}",digest):return "identity_mismatch"
    if type(created) not in (int,float) or not 0<created<=observed or created!=spool[6]:return "identity_mismatch"
    try:
        raw=spool[5]
        if not isinstance(raw,str) or len(raw)>65536:return "identity_mismatch"
        p=json.loads(raw)
        if not isinstance(p,dict):return "identity_mismatch"
        if p.get("precommit") is True:
            if origin!="precommit_intent" or p.get("canonical_readback") is not False or p.get("drive_readback") is not False:return "identity_mismatch"
        elif "precommit" in p or p.get("canonical_readback") is not True or p.get("drive_readback") is not True:return "identity_mismatch"
        p={k:v for k,v in p.items() if k!="precommit"}
        p.update(canonical_readback=True,drive_readback=True)
        actual=hashlib.sha256(json.dumps(p,sort_keys=True,separators=(",",":")).encode()).hexdigest()
        return origin if actual==digest else "identity_mismatch"
    except (ValueError,TypeError,AttributeError):return "identity_mismatch"

def native_ack_status(spool,observed):
    """Fenced record-only acknowledgement, NOT a physical executor certificate."""
    if not spool or len(spool)<16 or all(x is None for x in spool[12:16]):return "not_recorded"
    digest,claimed,recorded,attempts=spool[12:16]
    if (spool[0]!="recorded" or spool[7]!="receipt_recorded"
        or not isinstance(digest,str) or not re.fullmatch(r"[a-f0-9]{64}",digest)
        or type(claimed) not in (int,float) or type(recorded) not in (int,float)
        or type(spool[6]) not in (int,float) or not 0<spool[6]<=claimed<=recorded<=observed
        or recorded!=spool[4] or type(attempts) is not int or attempts<1 or attempts!=spool[1]):
        return "identity_mismatch"
    try:
        raw=spool[5]
        if not isinstance(raw,str) or len(raw)>65536:return "identity_mismatch"
        p=json.loads(raw)
        if not isinstance(p,dict) or "precommit" in p or p.get("canonical_readback") is not True or p.get("drive_readback") is not True:return "identity_mismatch"
        actual=hashlib.sha256(json.dumps(p,sort_keys=True,separators=(",",":")).encode()).hexdigest()
        return "scheduled_record_ack" if actual==digest else "identity_mismatch"
    except (ValueError,TypeError,AttributeError):return "identity_mismatch"

def inspect(root,h,missing_scope=None):
    renderer=root/"Remotion_Renderer"; runner=root/"pipeline-runner"/"service"
    db=runner/"logs"/"remotion-release-3498.sqlite3"
    roots={k:renderer/v for k,v in {"private":"managed-render-temp-v1","ledger":"managed-render-temp-ledger-v1","receipts":"artifact-release-receipts-v1"}.items()}
    for p in (db,*roots.values()):safe(p)
    jobs=h.get("remotionJobs")
    need(h.get("ok") is True and h.get("service")=="SM Pipeline V2 Remotion Render Server" and isinstance(jobs,list) and len(jobs)<=LIMIT,"health_contract_or_budget")
    managed=[j for j in jobs if j.get("status")=="completed" and not j.get("holdsRemotionSlot") and isinstance(j.get("jobId"),str) and JOB.fullmatch(j["jobId"]) and re.fullmatch("managed-v1-"+re.escape(j["jobId"])+r"-[a-f0-9]{32}\.mp4",str(j.get("filename") or ""))]
    need(len({j["jobId"] for j in managed})==len(managed),"duplicate_job")
    counts=collections.Counter(); sp={}; created={}; outcomes={}; outcome_table=False; origin_table=False; ack_table=False; observed=time.time()
    if db.is_file():
        with sqlite3.connect(db.as_uri()+"?mode=ro",uri=True,timeout=3) as c:
            c.execute("PRAGMA query_only=ON")
            data=c.execute("SELECT state,count(*) FROM releases GROUP BY state").fetchall()
            need(all(s in STATES for s,n in data),"unknown_spool_state")
            counts.update(dict(data))
            outcome_table=c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='release_outcomes'").fetchone() is not None
            origin_table=c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='release_enrollment_origin'").fetchone() is not None
            ack_table=c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='release_native_ack'").fetchone() is not None
            # Only exact managed jobs from the existing in-process owner ledger.
            for j in managed:
                include_payload="r.state='recorded' OR e.job IS NOT NULL" if origin_table else "r.state='recorded'"
                select="SELECT r.state,r.attempts,r.next_at,r.lease_until,r.updated,CASE WHEN ("+include_payload+") AND length(r.payload)<=65536 THEN r.payload END,r.created"
                select+=",o.reason,o.updated" if outcome_table else ",NULL,NULL"
                select+=",e.origin,e.identity_sha256,e.created" if origin_table else ",NULL,NULL,NULL"
                select+=",a.identity_sha256,a.claimed_at,a.recorded_at,a.attempts" if ack_table else ",NULL,NULL,NULL,NULL"
                select+=" FROM releases r"
                if outcome_table:select+=" LEFT JOIN release_outcomes o ON o.job=r.job"
                if origin_table:select+=" LEFT JOIN release_enrollment_origin e ON e.job=r.job"
                if ack_table:select+=" LEFT JOIN release_native_ack a ON a.job=r.job"
                select+=" WHERE r.job=?"
                r=c.execute(select,(j["jobId"],)).fetchone()
                if r:
                    sp[j["jobId"]]=r
                    if isinstance(r[6],(int,float)) and 0<r[6]<=observed:created[j["jobId"]]=r[6]
                    if r[7] in OUTCOME_REASONS and isinstance(r[8],(int,float)) and 0<r[8]<=observed:outcomes[j["jobId"]]=r[7]
    summary=collections.Counter(); samples=[]; completions=[]; linked=[]; absent_unverified=0
    oldest_pending=None; protected=[]; pending=0; outcome_counts=collections.Counter(); new_enrollment=collections.Counter(); new_linked=[]; origin_counts=collections.Counter(); origin_linked=[]; ack_counts=collections.Counter(); ack_linked=[]
    for j in sorted(managed,key=lambda j:j["jobId"]):
        job=j["jobId"]; private=roots["private"]/job
        safe(private)
        outcome=outcomes.get(job,"no_persisted_cause")
        origin=enrollment_origin(sp.get(job),observed)
        ack=native_ack_status(sp.get(job),observed)
        if job in sp:
            ack_counts[ack]+=1
            outcome_counts[outcome]+=1
            origin_counts[origin]+=1
        is_new=created.get(job,0)>=ENROLLMENT_CUTOVER
        if is_new:new_enrollment[sp[job][0]]+=1
        if absent(private):
            c=completion(roots,j)
            if c is not None:
                completions.append(c)
                if native_chain(roots,j,sp.get(job),c):
                    linked.append(c)
                    if ack=="scheduled_record_ack":
                        # completion's receipt_mtime_ms is the physical completion
                        # ledger time, not the earlier record-only release receipt.
                        # Compare the release receipt to the claim window instead.
                        release_path=roots["receipts"]/(job+".json")
                        try:
                            safe(release_path); st=release_path.lstat()
                            release_ms=st.st_mtime_ns//1000000
                            if (stat.S_ISREG(st.st_mode) and st.st_nlink==1
                                and int(sp[job][13]*1000)<=release_ms<=int(sp[job][14]*1000)
                                and release_ms<=c["receipt_mtime_ms"]):
                                ack_linked.append({**c,"identity_sha256":sp[job][12],"release_receipt_mtime_ms":release_ms})
                        except (OSError,RuntimeError):pass
                    if origin in ("precommit_intent","verified_enqueue") and outcome=="receipt_recorded" and c["receipt_mtime_ms"]>=sp[job][11]*1000:
                        origin_linked.append({**c,"origin":origin,"identity_sha256":sp[job][10]})
                    if is_new and outcome=="receipt_recorded" and c["receipt_mtime_ms"]>=ENROLLMENT_CUTOVER*1000:new_linked.append(c)
            else:absent_unverified+=1
            continue
        if not private.is_dir():continue
        summary["private_owned_directory"]+=1
        owner=small_json(roots["ledger"]/(job+".owner.json"))
        if not isinstance(owner,dict) or owner.get("jobId")!=job:
            summary["owner_unverified"]+=1;continue
        done=small_json(roots["ledger"]/(job+".complete.json"))
        intent=small_json(roots["ledger"]/(job+".intent.json"))
        receipt=small_json(roots["receipts"]/(job+".json"))
        state=sp.get(job,("missing",0,0,0))[0]
        if done:reason="completion_exists_directory_retained"
        elif intent:reason="interrupted_intent_protected"
        elif valid_receipt(receipt,j):reason="valid_receipt_wait_native"
        elif receipt is not None:reason="invalid_receipt_protected"
        else:reason="missing_receipt_"+state
        summary[reason]+=1
        # Queue age is not eligibility proof.
        if reason in ("missing_receipt_pending","missing_receipt_claimed"):
            pending+=1
            if job in created:
                age=int(observed-created[job])
                oldest_pending=age if oldest_pending is None else max(oldest_pending,age)
        if reason=="missing_receipt_protected" and len(protected)<25:
            protected.append({"job_sha256":hashlib.sha256(job.encode()).hexdigest(),
                "attempts":sp[job][1],"reason":outcomes.get(job,"protected_spool_no_persisted_cause")})
        if (missing_scope is not None and len(missing_scope)<25 and db.is_file()
                and reason=="missing_receipt_missing" and owner.get("schema")==1
                and re.fullmatch(r"[a-f0-9]{32}",str(owner.get("nonce") or ""))
                and all(absent(p) for p in (roots["ledger"]/(job+".complete.json"),
                    roots["ledger"]/(job+".intent.json"),roots["receipts"]/(job+".json")))):
            missing_scope.append(job)
        if len(samples)<25:samples.append({"reason":reason,"spool_state":state})
    # No provider mutation and no attribution to a specific executor: local
    # completion evidence must still be correlated with native/Judy receipts.
    positive=sorted(completions,key=lambda c:c["job_sha256"])
    post=[c for c in positive if c["receipt_mtime_ms"]>=1798791155860]
    chain=sorted(linked,key=lambda c:c["job_sha256"])
    physical={"native_spool_linked_completions":len(chain),
        "native_spool_linked_files":sum(c["files"] for c in chain),"native_spool_linked_bytes":sum(c["bytes"] for c in chain),
        "native_spool_linked_set_sha256":hashlib.sha256(json.dumps(chain,sort_keys=True,separators=(",",":")).encode()).hexdigest(),
        "unique_completions":len(positive),"files":sum(c["files"] for c in positive),
        "bytes":sum(c["bytes"] for c in positive),"absent_unverified":absent_unverified,
        "post_cutover_completions":len(post),"post_cutover_files":sum(c["files"] for c in post),
        "post_cutover_bytes":sum(c["bytes"] for c in post),"post_cutover_samples":post[:25],
        "completion_set_sha256":hashlib.sha256(json.dumps(positive,sort_keys=True,separators=(",",":")).encode()).hexdigest(),
        "executor_attribution_verified":False}
    enrollment={"cutover_utc_seconds":ENROLLMENT_CUTOVER,"outcome_table_present":outcome_table,
        "current_owner_outcome_counts":dict(outcome_counts),"new_spool_rows_by_state":dict(new_enrollment),
        "new_rows_linked_physical_completions":len(new_linked),"new_rows_linked_files":sum(c["files"] for c in new_linked),
        "new_rows_linked_bytes":sum(c["bytes"] for c in new_linked),
        "new_rows_linked_set_sha256":hashlib.sha256(json.dumps(sorted(new_linked,key=lambda c:c["job_sha256"]),sort_keys=True,separators=(",",":")).encode()).hexdigest(),
        "first_origin_table_present":origin_table,"first_origin_identity_counts":dict(origin_counts),
        "first_origin_linked_physical_completions":len(origin_linked),
        "first_origin_linked_precommit_completions":sum(c["origin"]=="precommit_intent" for c in origin_linked),
        "first_origin_linked_files":sum(c["files"] for c in origin_linked),
        "first_origin_linked_bytes":sum(c["bytes"] for c in origin_linked),
        "first_origin_linked_set_sha256":hashlib.sha256(json.dumps(sorted(origin_linked,key=lambda c:c["job_sha256"]),sort_keys=True,separators=(",",":")).encode()).hexdigest(),
        "native_ack_table_present":ack_table,"native_ack_identity_counts":dict(ack_counts),
        "native_ack_window_linked_completions":len(ack_linked),
        "native_ack_window_linked_files":sum(c["files"] for c in ack_linked),
        "native_ack_window_linked_bytes":sum(c["bytes"] for c in ack_linked),
        "native_ack_window_linked_set_sha256":hashlib.sha256(json.dumps(sorted(ack_linked,key=lambda c:c["job_sha256"]),sort_keys=True,separators=(",",":")).encode()).hexdigest(),
        "precommit_origin_verified":False,"executor_attribution_verified":False}
    cleanup=h.get("cleanup") or {}; sweep=(cleanup.get("lastSweep") or {}).get("privateTempRelease") or {}
    return {"health_ok":True,"physical_completion":physical,"enrollment_evidence":enrollment,"managed_completed":len(managed),"spool_exists":db.is_file(),"spool_counts":dict(counts),"private_owned":dict(summary),"sample_count":len(samples),"queue_evidence":{"pending_current_owners":pending,"oldest_pending_age_seconds":oldest_pending,"protected_current_samples":protected,"eligibility_verified":False},"sweep":{k:sweep.get(k) for k in ("examined","released","blocked","files_removed","bytes_removed","reasons")},"cleanup_authorization_configured":cleanup.get("cleanupAuthorizationConfigured") is True,"native_private_enabled":cleanup.get("privateRenderTempEnabled") is True,"supabase_calls":0,"mutations":0}
def claim_projection(jobs,read):
    """Phase one only: exact unique job_id index, no broad output or reservation scan."""
    need(isinstance(jobs,list) and len(jobs)<=25 and len(set(jobs))==len(jobs)
         and all(isinstance(j,str) and JOB.fullmatch(j) for j in jobs),"claim_scope_invalid")
    jobs=sorted(jobs)
    scope={"candidate_count":len(jobs),"scope_sha256":hashlib.sha256(
        json.dumps(jobs,separators=(",",":")).encode()).hexdigest(),
        "last_job_id":jobs[-1] if jobs else None}
    if not jobs:return dict(scope,state="idle",rows=[],missing_job_ids=[],projected_bytes=0)
    # studio_render_claims_4403.job_id is UNIQUE; no filters on JSON or nonindexed fields.
    from urllib.parse import urlencode
    query="studio_render_claims_4403?"+urlencode({"job_id":"in.("+",".join(jobs)+")",
        "select":"job_id,claim_id,output_id,state","limit":"25"})
    rows=read(query)
    need(isinstance(rows,list) and len(rows)<=len(jobs),"claim_projection_incomplete")
    n=len(json.dumps(rows,separators=(",",":")).encode())
    need(n<65536,"claim_projection_budget")
    seen=set()
    uuid_re=r"[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}"
    for r in rows:
        need(isinstance(r,dict) and set(r)=={"job_id","claim_id","output_id","state"}
            and r["job_id"] in jobs and r["job_id"] not in seen
            and all(isinstance(r[k],str) and re.fullmatch(uuid_re,r[k]) for k in ("claim_id","output_id"))
            and r["state"] in ("attached","settled"),"claim_projection_identity")
        seen.add(r["job_id"])
    return dict(scope,state="observed_only",rows=sorted(rows,key=lambda r:r["job_id"]),
        missing_job_ids=sorted(set(jobs)-seen),projected_bytes=n)

def reservation_projection(claims,read):
    """Use exact paired composite primary keys, never a job-only scan."""
    from urllib.parse import urlencode
    pairs={(r["output_id"],r["job_id"]) for r in claims if r["state"]=="settled"}
    if not pairs:return {"rows":[],"missing_pairs":[],"projected_bytes":0}
    scope="("+",".join("and(output_id.eq."+o+",job_id.eq."+j+")" for o,j in sorted(pairs))+")"
    fields="output_id,output_record_id,job_id,status_url,filename,sha256,size_bytes,drive_id"
    rows=read("studio_r5_final_artifact_reservations?"+urlencode({"or":scope,"select":fields,"limit":"25"}))
    need(isinstance(rows,list) and len(rows)<=len(pairs),"reservation_scope")
    n=len(json.dumps(rows,separators=(",",":")).encode())
    need(n<65536,"reservation_budget")
    seen=set()
    for r in rows:
        need(isinstance(r,dict) and set(r)==set(fields.split(",")),"reservation_fields")
        pair=(r["output_id"],r["job_id"])
        need(pair in pairs and pair not in seen
             and re.fullmatch(r"rec[A-Za-z0-9]{14}",str(r["output_record_id"] or ""))
             and re.fullmatch(r"[a-f0-9]{64}",str(r["sha256"] or ""))
             and re.fullmatch(r"[A-Za-z0-9_-]{10,200}",str(r["drive_id"] or ""))
             and type(r["size_bytes"]) is int and 0<r["size_bytes"]<=2147483648
             and r["status_url"] in ("https://render.chicagoshining.com/status/"+pair[1],"http://127.0.0.1:3333/status/"+pair[1])
             and isinstance(r["filename"],str) and 5<=len(r["filename"])<=244 and r["filename"].lower().endswith(".mp4")
             and not any(c in r["filename"] for c in ("/",chr(92))) and not any(ord(c)<32 for c in r["filename"]),"reservation_identity")
        seen.add(pair)
    # Provider identifiers and filenames stay on the host; proof hashes are sufficient.
    safe_rows=[{"output_id":r["output_id"],"job_id":r["job_id"],"sha256":r["sha256"],
               "size_bytes":r["size_bytes"],"drive_id_sha256":hashlib.sha256(r["drive_id"].encode()).hexdigest(),
               "output_record_sha256":hashlib.sha256(r["output_record_id"].encode()).hexdigest(),
               "filename_sha256":hashlib.sha256(r["filename"].encode()).hexdigest()} for r in rows]
    return {"rows":sorted(safe_rows,key=lambda r:r["job_id"]),"missing_pairs":sorted(pairs-seen),"projected_bytes":n}

def claim_preflight(root,jobs,observation):
    # No idle DB queries. A missing spool row is NOT release authority.
    scope={"candidate_count":len(jobs),"scope_sha256":hashlib.sha256(
        json.dumps(sorted(jobs),separators=(",",":")).encode()).hexdigest(),
        "last_job_id":max(jobs) if jobs else None}
    calls=0; stage="bootstrap"; governor=None
    def stopped(state):
        return dict(scope,state=state,rows=[],missing_job_ids=[],projected_bytes=None,
                    supabase_calls=calls,release_authority=False,stage=stage)
    if not jobs:return stopped("idle")
    if not observation.get("spool_exists") or not observation.get("cleanup_authorization_configured") or not observation.get("native_private_enabled"):
        return stopped("protected_authority")
    try:
        run=root/"pipeline-runner"/"service"
        sys.path.insert(0,str(run))
        stage="dotenv_import"
        from dotenv import load_dotenv
        stage="dotenv_config"
        need((run/".env").is_file(),"runner_env_missing")
        load_dotenv(run/".env",override=False)
        stage="runner_import"
        from airtable.constants import PLATFORM_OUTPUTS_TABLE
        from studio_produce import workload_governor as governor
        from supabase_reads import runner_table_read_source
        from supabase_pipeline import _rest
        stage="governor_config"
        if not governor.enabled():return stopped("protected_governor")
        if not governor.database_path().is_file():return stopped("protected_governor_store")
        stage="governor_admission"
        with governor.resource_slot("qa_artifact_release",limit=1,wait_seconds=0):
            stage="governor_snapshot"
            g=governor.snapshot()
            if (g.get("enabled") is not True or g.get("admission_paused") is not False
                or g.get("database_circuit_phase")!="closed" or g.get("supabase_quota_cooldown_until") is not None
                or g.get("smv1_maintenance_active") is not False or g.get("active_exact_preparation")
                or g.get("exact_preparation_waiter_pending") or g.get("runnable_queued_jobs")
                or type(g.get("combined_heavy_active")) is not int or type(g.get("max_jobs")) is not int
                or g["combined_heavy_active"]>=g["max_jobs"]):
                return stopped("deferred_pressure")
            stage="canonical_settings"
            # This read-only operation requires only the two canonical connection
            # values, not unrelated OpenAI/port/publishing settings parsers.
            settings={"supabase_url":os.getenv("SUPABASE_URL",""),
                      "supabase_service_role_key":os.getenv("SUPABASE_SERVICE_ROLE_KEY","")}
            if (str(settings.get("supabase_url") or "").rstrip("/")!="https://vkwvscgisqsbuwagdvtb.supabase.co"
                or runner_table_read_source(settings,PLATFORM_OUTPUTS_TABLE)!="supabase"):
                return stopped("protected_canonical_authority")
            def read(query):
                nonlocal calls
                need(calls<2,"projection_query_budget")
                calls+=1
                return _rest(settings,query,"GET")
            stage="claim_projection"
            result=claim_projection(jobs,read)
            stage="reservation_projection"
            reservations=reservation_projection(result["rows"],read)
            return dict(result,reservations=reservations,supabase_calls=calls,release_authority=False,stage="observed")
    except Exception as exc:
        # Fixed stage and category only; never paths, exception bodies or credentials.
        if governor is not None and isinstance(exc,governor.AdmissionDeferred):
            return stopped("deferred_admission")
        kind=("import" if isinstance(exc,ImportError) else "sqlite" if isinstance(exc,sqlite3.Error)
              else "filesystem" if isinstance(exc,OSError) else "validation" if isinstance(exc,(ValueError,RuntimeError,TypeError)) else "other")
        return stopped("preflight_"+kind+"_failed")


# Exact prior readback #6218/job 164657961577: bounded cohort, never widen.
PROTECTED_SCOPE = frozenset(["02c0aa9d22977d5f83c3a4435e54796600083cf0b1187657dbd4fb54e429f6d6","04ba38c898126c50d47e53cb19d8594d5378eba4a4d551d1c3cedc622f4a5a00","150697ef11f6989620a7093e7a381d422ee6b1edb2c794703d08ea1354551fba","1744beb3141ddbb854f9999ada688955870cf2970cf4ce4606173832a89731dd","18f13b6bb5c4cff59c1dc6499b287786ead45b37db51a9e1c3ab647caadbb773","2663b15e8851e5f25e5f3b3df81ec5db6455dfe06ed1071f8368c2c01d7bd38f","282d649762d381fa4959cb0e7f2620137a12e54098488561b43693fba2a73773","34475ff4672b24dae9f6396a2f230bd81cb1f7e022425e1516432d84facf2d13","453b354aaf8a4641bf0767f7a620148b1acdc425acd48cdb26c2156fbea24ae5","6bc121e531318efa5a07379075a4c6d9aea16ec2029edb9a29d39262248a10c7","6c55a5e0d51fa8ce2d5ce96a48bf33f3421c5ceb22b303ace72429d3e096a935","a0573ba735345bf2c47e0fae3be2ee6650ba11faeeb393306edbe24f8540fa97","a827527dafc0f6b4ba071286906346fcbffeb1d9b114a6a940bcbbe486ce5569","a93b705166f9e28e6bbe6496f3f0f3fea3d70dd4151b84a02406e43c680701a6","aa5bf195f40c1efac9e0ce66874153c52e7d7726a1301cfd02aa096ba8109a14","bf0a8e631247f36fecc9eeadc80c937cbeef8a35fde74c22af53e0024e3f9bb2","ce4403440fc98d40b0dd86dbe0d58489b11bf25eb4e6f76f99fc3602c16407ec","d1ac8f3e29597b4723da31a5b3344486f9281b6c4bbcedf9bab8c910fd1fc529","de9001e8d8844614566a2ec30dc18eb761528296bd0b2887062766a85a3f5e76","e30175d44c44b3b3ee71cf67abad5c9c02cc64d13ace59e17f53d1a11dfbe6d9","eb8d9b9bdc9c8ab0aa1e5b818cc1000e5490aa99f3cad06f49973b2a67f09e41"])
PROTECTED_COLUMNS="airtable_record_id,remotion_job_id,final_file_url,final_file_storage_status,studio_preview_url,drive_id:error_messages->Final_File_ID,preview_key:error_messages->Studio_Preview_R2_Key"
def protected_candidates(root,h,scope,valid):
    need(isinstance(scope,(set,frozenset)) and 0<len(scope)<=25 and all(re.fullmatch(r"[a-f0-9]{64}",x) for x in scope),"protected_scope")
    jobs=h.get("remotionJobs")
    need(h.get("ok") is True and h.get("service")=="SM Pipeline V2 Remotion Render Server" and isinstance(jobs,list) and len(jobs)<=LIMIT,"health_contract_or_budget")
    renderer=root/"Remotion_Renderer";db=root/"pipeline-runner"/"service"/"logs"/"remotion-release-3498.sqlite3"
    roots={k:renderer/v for k,v in {"private":"managed-render-temp-v1","ledger":"managed-render-temp-ledger-v1","receipts":"artifact-release-receipts-v1"}.items()}
    for p in (db,*roots.values()):safe(p)
    need(db.is_file(),"protected_spool_missing")
    reasons={x:"current_owner_unavailable" for x in scope}; candidates={}; seen=set()
    with sqlite3.connect(db.as_uri()+"?mode=ro",uri=True,timeout=3) as c:
        c.execute("PRAGMA query_only=ON")
        for j in jobs:
            job=j.get("jobId")
            if not isinstance(job,str) or not JOB.fullmatch(job):continue
            key=hashlib.sha256(job.encode()).hexdigest()
            if key not in scope:continue
            need(key not in seen,"duplicate_job");seen.add(key)
            if j.get("status")!="completed" or j.get("holdsRemotionSlot") or not re.fullmatch("managed-v1-"+re.escape(job)+r"-[a-f0-9]{32}\.mp4",str(j.get("filename") or "")):continue
            private=roots["private"]/job
            safe(private)
            if not private.is_dir():reasons[key]="private_directory_changed";continue
            owner=small_json(roots["ledger"]/(job+".owner.json"))
            if not isinstance(owner,dict) or owner.get("schema")!=1 or owner.get("jobId")!=job or not re.fullmatch(r"[a-f0-9]{32}",str(owner.get("nonce") or "")):
                reasons[key]="owner_identity_unverified";continue
            if not all(absent(p) for p in (roots["ledger"]/(job+".complete.json"),roots["ledger"]/(job+".intent.json"),roots["receipts"]/(job+".json"))):
                reasons[key]="receipt_or_intent_changed";continue
            row=c.execute("SELECT state,CASE WHEN length(payload)<=65536 THEN payload END FROM releases WHERE job=?",(job,)).fetchone()
            if not row or row[0]!="protected":reasons[key]="spool_state_changed";continue
            try:p=json.loads(row[1])
            except (ValueError,TypeError):reasons[key]="invalid_spool_payload";continue
            if not valid(p) or p["job_id"]!=job or p["filename"]!=j["filename"] or not re.fullmatch(r"rec[A-Za-z0-9]{14}",p["output_id"]):
                reasons[key]="invalid_spool_identity";continue
            candidates[key]=p;reasons[key]="not_checked"
    return candidates,reasons

def protected_projection(candidates,reasons,read,drive_read,allow):
    # One exact indexed airtable_record_id projection. No fallback or mutation.
    from urllib.parse import urlencode
    need(len(candidates)<=25 and set(candidates)<=set(reasons),"protected_scope")
    if not candidates:return 0,0,0
    if not allow():return 0,0,0
    ids=collections.Counter(p["output_id"] for p in candidates.values())
    unique={k:p for k,p in candidates.items() if ids[p["output_id"]]==1}
    for k in set(candidates)-set(unique):reasons[k]="ambiguous_output_identity"
    if not unique:return 0,0,0
    requested={p["output_id"] for p in unique.values()}
    q="platform_outputs?"+urlencode({"airtable_record_id":"in.("+",".join(sorted(requested))+")","select":PROTECTED_COLUMNS,"limit":"25"})
    rows=read(q)
    need(isinstance(rows,list) and len(rows)<=len(requested),"protected_projection_scope")
    n=len(json.dumps(rows,separators=(",",":")).encode());need(n<65536,"protected_projection_budget")
    indexed={}
    fields={"airtable_record_id","remotion_job_id","final_file_url","final_file_storage_status","studio_preview_url","drive_id","preview_key"}
    for r in rows:
        need(isinstance(r,dict) and set(r)==fields and r["airtable_record_id"] in requested and r["airtable_record_id"] not in indexed,"protected_projection_identity")
        indexed[r["airtable_record_id"]]=r
    remote_calls=0
    for k,p in sorted(unique.items()):
        r=indexed.get(p["output_id"])
        if r is None:reasons[k]="canonical_owner_missing";continue
        if r["remotion_job_id"]!=p["job_id"]:reasons[k]="canonical_job_changed";continue
        if r["final_file_storage_status"]!="Uploaded":reasons[k]="canonical_not_uploaded";continue
        if any(r[f]!=v for f,v in {"final_file_url":p["final_url"],"drive_id":p["drive_file_id"],"preview_key":p["preview_key"],"studio_preview_url":"https://media.chicagoshining.com/"+p["preview_key"]}.items()):
            reasons[k]="canonical_artifact_identity_changed";continue
        if not allow():reasons[k]="deferred_pressure";break
        try:
            remote_calls+=1
            d=drive_read(p["drive_file_id"])
            if not isinstance(d,dict):reasons[k]="drive_readback_unverified";break
            same=(d.get("id")==p["drive_file_id"] and d.get("trashed") is False and str(d.get("size"))==str(p["size_bytes"]) and d.get("md5Checksum")==p["drive_md5"] and d.get("sha256Checksum")==p["sha256"])
            reasons[k]="current_identity_matches_requires_local_and_dependency_proof" if same else "drive_identity_mismatch"
        except Exception:reasons[k]="drive_readback_unavailable";break
    return len(rows),n,remote_calls

def protected_preflight(root,h):
    scope=PROTECTED_SCOPE; reasons={x:"not_checked" for x in scope}
    calls=rows=projected=remote=0;state="unavailable";stage="bootstrap";governor=None
    try:
        run=root/"pipeline-runner"/"service";sys.path.insert(0,str(run))
        from dotenv import load_dotenv
        need((run/".env").is_file(),"runner_env_missing")
        load_dotenv(run/".env",override=False)
        from quality_agent.artifact_release import valid,fast_release_allowed
        from airtable.constants import PLATFORM_OUTPUTS_TABLE
        from studio_produce import workload_governor as governor
        from supabase_reads import runner_table_read_source
        from supabase_pipeline import _rest
        from integrations.google_drive import GoogleDriveClient
        stage="local_exact_candidates"
        candidates,reasons=protected_candidates(root,h,scope,valid)
        if not candidates:state="no_current_exact_candidates"
        elif not governor.enabled() or not governor.database_path().is_file():state="protected_governor"
        else:
            stage="governor_admission"
            with governor.resource_slot("qa_artifact_release",limit=1,wait_seconds=0):
                allow=lambda:fast_release_allowed(governor.snapshot())
                if not allow():state="deferred_pressure"
                else:
                    stage="canonical_settings"
                    settings={"supabase_url":os.getenv("SUPABASE_URL",""),"supabase_service_role_key":os.getenv("SUPABASE_SERVICE_ROLE_KEY","")}
                    need(str(settings["supabase_url"]).rstrip("/")=="https://vkwvscgisqsbuwagdvtb.supabase.co" and runner_table_read_source(settings,PLATFORM_OUTPUTS_TABLE)=="supabase","protected_canonical_authority")
                    def read(q):
                        nonlocal calls
                        need(calls==0,"projection_query_budget");calls+=1
                        return _rest(settings,q,"GET")
                    stage="protected_projection"
                    drive=None
                    def drive_read(file_id):
                        nonlocal drive
                        if drive is None:drive=GoogleDriveClient()
                        return drive.get_file(file_id,fields="id,size,md5Checksum,sha256Checksum,trashed")
                    rows,projected,remote=protected_projection(candidates,reasons,read,drive_read,allow)
                    state="observed_only" if calls else "deferred_or_ambiguous"
    except Exception as exc:
        state=("deferred_admission" if governor is not None and isinstance(exc,governor.AdmissionDeferred) else
               "protected_readback_"+("sqlite" if isinstance(exc,sqlite3.Error) else "filesystem" if isinstance(exc,OSError) else "validation" if isinstance(exc,(ValueError,RuntimeError,TypeError)) else "other"))
        # A failed request's bytes cannot be inferred.
        if calls:projected=None
    return {"schema":1,"scope_count":len(scope),"scope_sha256":hashlib.sha256(json.dumps(sorted(scope),separators=(",",":")).encode()).hexdigest(),
        "status":state,"stage":stage,"cases":[{"job_sha256":k,"reason":reasons[k]} for k in sorted(scope)],"reason_counts":dict(collections.Counter(reasons.values())),
        "supabase_calls":calls,"canonical_rows":rows,"projected_bytes":projected,"drive_metadata_calls":remote,"release_authority":False,"mutations":0}

def protected_self_test():
    from urllib.parse import parse_qs
    def p(i):return {"output_id":"rec"+str(i)*14,"job_id":"job-"+str(i),"final_url":"https://drive.google.com/x","drive_file_id":"drive123456","preview_key":"studio/previews/x","size_bytes":10,"drive_md5":"a"*32,"sha256":"b"*64}
    c={"a":p(1),"b":p(2)};rs={k:"not_checked" for k in c};calls=[]
    def read(q):
        calls.append(q);x=c["a"];return [{"airtable_record_id":x["output_id"],"remotion_job_id":x["job_id"],"final_file_url":x["final_url"],"final_file_storage_status":"Uploaded","studio_preview_url":"https://media.chicagoshining.com/"+x["preview_key"],"drive_id":x["drive_file_id"],"preview_key":x["preview_key"]}]
    def drive(fid):return {"id":fid,"size":"10","md5Checksum":"a"*32,"sha256Checksum":"b"*64,"trashed":False}
    a,b,d=protected_projection(c,rs,read,drive,lambda:True)
    assert a==d==1 and 0<b<65536 and len(calls)==1 and rs=={"a":"current_identity_matches_requires_local_and_dependency_proof","b":"canonical_owner_missing"}
    assert parse_qs(calls[0].split("?",1)[1])["airtable_record_id"]==["in.("+c["a"]["output_id"]+","+c["b"]["output_id"]+")"]
    assert protected_projection({},rs,read,drive,lambda:True)==(0,0,0) and len(calls)==1
    assert protected_projection(c,rs,read,drive,lambda:False)==(0,0,0) and len(calls)==1
    rs={k:"not_checked" for k in c}
    assert protected_projection({"a":p(1),"b":p(1)},rs,read,drive,lambda:True)==(0,0,0) and set(rs.values())=={"ambiguous_output_identity"}
    try:protected_projection(c,rs,lambda q:[{"airtable_record_id":"wrong"}],drive,lambda:True)
    except RuntimeError:pass
    else:raise AssertionError("out-of-scope row accepted")
    # Fixed local scope: exact completed owner, protected spool row and no receipt.
    import tempfile
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp);renderer=root/"Remotion_Renderer"
        job="job-20270101010203-12345678-"+"a"*32;filename="managed-v1-"+job+"-"+"b"*32+".mp4"
        key=hashlib.sha256(job.encode()).hexdigest()
        for name in ("managed-render-temp-v1","managed-render-temp-ledger-v1","artifact-release-receipts-v1"):(renderer/name).mkdir(parents=True)
        (renderer/"managed-render-temp-v1"/job).mkdir()
        (renderer/"managed-render-temp-ledger-v1"/(job+".owner.json")).write_text(json.dumps({"schema":1,"jobId":job,"nonce":"c"*32}))
        db=root/"pipeline-runner"/"service"/"logs"/"remotion-release-3498.sqlite3";db.parent.mkdir(parents=True)
        payload={**p(1),"job_id":job,"filename":filename}
        with sqlite3.connect(db) as conn:
            conn.execute("CREATE TABLE releases(job TEXT PRIMARY KEY,state TEXT,payload TEXT)")
            conn.execute("INSERT INTO releases VALUES(?,?,?)",(job,"protected",json.dumps(payload)))
        h={"ok":True,"service":"SM Pipeline V2 Remotion Render Server","remotionJobs":[{"status":"completed","jobId":job,"filename":filename}]}
        found,reasons=protected_candidates(root,h,{key},lambda x:True)
        assert found=={key:payload} and reasons=={key:"not_checked"}
        with sqlite3.connect(db) as conn:conn.execute("UPDATE releases SET state='pending' WHERE job=?",(job,))
        found,reasons=protected_candidates(root,h,{key},lambda x:True)
        assert not found and reasons=={key:"spool_state_changed"}

def self_test():
    protected_self_test()
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        root=Path(d);p=root/"Remotion_Renderer"; job="job-20270101010203-12345678-"+"a"*32; filename="managed-v1-"+job+"-"+"b"*32+".mp4"
        for name in ("managed-render-temp-v1","managed-render-temp-ledger-v1","artifact-release-receipts-v1"): (p/name).mkdir(parents=True)
        (p/"managed-render-temp-v1"/job).mkdir()
        (p/"managed-render-temp-ledger-v1"/(job+".owner.json")).write_text(json.dumps({"jobId":job}))
        h={"ok":True,"service":"SM Pipeline V2 Remotion Render Server","remotionJobs":[{"jobId":job,"filename":filename,"status":"completed"}]}
        r=inspect(root,h);assert r["private_owned"]["missing_receipt_missing"]==1 and not r["spool_exists"] and r["mutations"]==0
        assert r["queue_evidence"]=={"pending_current_owners":0,"oldest_pending_age_seconds":None,"protected_current_samples":[],"eligibility_verified":False} and r["supabase_calls"]==0
        # Exact pending/protected current-owner spool evidence, without any network.
        db=root/"pipeline-runner"/"service"/"logs"/"remotion-release-3498.sqlite3"
        db.parent.mkdir(parents=True)
        with sqlite3.connect(db) as c:
            c.execute("CREATE TABLE releases(job TEXT PRIMARY KEY,payload TEXT,state TEXT,attempts INTEGER,next_at REAL,lease_until REAL,updated REAL,created REAL)")
            t=time.time()
            c.execute("INSERT INTO releases VALUES(?,?,?,?,?,?,?,?)",(job,"{}","pending",1,t,0,t,t-3600))
        q=inspect(root,h)["queue_evidence"]
        assert q["pending_current_owners"]==1 and 3599<=q["oldest_pending_age_seconds"]<=3660
        with sqlite3.connect(db) as c:
            c.execute("UPDATE releases SET state='protected' WHERE job=?",(job,))
        q=inspect(root,h)["queue_evidence"]
        assert q["pending_current_owners"]==0 and q["oldest_pending_age_seconds"] is None
        assert q["protected_current_samples"]==[{"job_sha256":hashlib.sha256(job.encode()).hexdigest(),"attempts":1,"reason":"protected_spool_no_persisted_cause"}]
        with sqlite3.connect(db) as c:
            c.execute("CREATE TABLE release_outcomes(job TEXT PRIMARY KEY,reason TEXT,updated REAL)")
            c.execute("INSERT INTO release_outcomes VALUES(?,?,?)",(job,"canonical_identity_mismatch",t))
        fresh=inspect(root,h)
        assert fresh["enrollment_evidence"]["outcome_table_present"] is True
        assert fresh["enrollment_evidence"]["current_owner_outcome_counts"]=={"canonical_identity_mismatch":1}
        assert fresh["queue_evidence"]["protected_current_samples"][0]["reason"]=="canonical_identity_mismatch"
        with sqlite3.connect(db) as c:
            c.execute("UPDATE release_outcomes SET reason='untrusted value' WHERE job=?",(job,))
        assert inspect(root,h)["queue_evidence"]["protected_current_samples"][0]["reason"]=="protected_spool_no_persisted_cause"
        private=p/"managed-render-temp-v1"/job
        assert private.is_dir()
        private.rmdir()
        ledger=p/"managed-render-temp-ledger-v1"
        owner={"schema":1,"jobId":job,"nonce":"c"*32}
        done={"schema":1,"jobId":job,"nonce":"c"*32,"release_sha256":"d"*64,"files_removed":2,"bytes_removed":123}
        receipt={"version":1,"job_id":job,"filename":filename,"state":"retained_pending_dependency_fence","output_id":"rec_test","drive_file_id":"drive_test","preview_key":"studio/previews/test.mp4","sha256":"d"*64,"size_bytes":100}
        (ledger/(job+".owner.json")).write_text(json.dumps(owner))
        (ledger/(job+".complete.json")).write_text(json.dumps(done))
        rp=p/"artifact-release-receipts-v1"/(job+".json")
        rp.write_text(json.dumps(receipt))
        v=inspect(root,h)["physical_completion"];assert v["unique_completions"]==1 and v["files"]==2 and v["bytes"]==123
        roots={"private":p/"managed-render-temp-v1","ledger":ledger,"receipts":rp.parent}
        (p/"out").mkdir();(p/"out"/filename).write_bytes(b"X"*100)
        payload=dict(receipt,canonical_readback=True,drive_readback=True)
        proof={"receipt_mtime_ms":1798791200000}
        spool=("recorded",1,0,0,1798791199,json.dumps(payload))
        assert native_chain(roots,h["remotionJobs"][0],spool,proof)
        assert enrollment_origin(spool,time.time())=="not_recorded"
        origin_payload=dict(payload)
        digest=hashlib.sha256(json.dumps(origin_payload,sort_keys=True,separators=(",",":")).encode()).hexdigest()
        with sqlite3.connect(db) as c:
            c.execute("CREATE TABLE release_enrollment_origin(job TEXT PRIMARY KEY,origin TEXT,identity_sha256 TEXT,created REAL)")
            c.execute("UPDATE releases SET state='recorded',payload=?,updated=?,created=? WHERE job=?",(json.dumps(origin_payload),1798791199,1798791198,job))
            c.execute("UPDATE release_outcomes SET reason='receipt_recorded' WHERE job=?",(job,))
            c.execute("INSERT INTO release_enrollment_origin VALUES(?,?,?,?)",(job,"precommit_intent",digest,1798791198))
        e=inspect(root,h)["enrollment_evidence"]
        assert e["first_origin_identity_counts"]=={"precommit_intent":1}
        assert e["first_origin_linked_precommit_completions"]==1
        assert e["first_origin_linked_files"]==2 and e["executor_attribution_verified"] is False
        staged=dict(origin_payload,precommit=True,canonical_readback=False,drive_readback=False)
        assert enrollment_origin(("pending",1,0,0,t,json.dumps(staged),1,None,None,"precommit_intent",digest,1),t)=="precommit_intent"
        assert enrollment_origin(("pending",1,0,0,t,json.dumps(staged),1,None,None,"verified_enqueue",digest,1),t)=="identity_mismatch"
        with sqlite3.connect(db) as c:
            c.execute("UPDATE release_enrollment_origin SET identity_sha256=?",("0"*64,))
        e=inspect(root,h)["enrollment_evidence"]
        assert e["first_origin_identity_counts"]=={"identity_mismatch":1} and e["first_origin_linked_physical_completions"]==0
        # A successful scheduled record acknowledgement is separate from physical
        # execution. Only a receipt inside the exact claim window is linked.
        # Set deterministic ordering for record-only and later physical receipts.
        mt=rp.stat().st_mtime_ns//1000000
        os.utime(ledger/(job+".complete.json"),ns=((mt+1)*1000000,(mt+1)*1000000))
        with sqlite3.connect(db) as c:
            c.execute("CREATE TABLE release_native_ack(job TEXT PRIMARY KEY,identity_sha256 TEXT,claimed_at REAL,recorded_at REAL,attempts INTEGER)")
            c.execute("UPDATE releases SET updated=? WHERE job=?",(mt/1000,job))
            c.execute("INSERT INTO release_native_ack VALUES(?,?,?,?,?)",(job,digest,1798791198,mt/1000,1))
        e=inspect(root,h)["enrollment_evidence"]
        assert e["native_ack_identity_counts"]=={"scheduled_record_ack":1}
        assert e["native_ack_window_linked_completions"]==1 and e["executor_attribution_verified"] is False
        with sqlite3.connect(db) as c:
            c.execute("UPDATE release_native_ack SET attempts=2 WHERE job=?",(job,))
        e=inspect(root,h)["enrollment_evidence"]
        assert e["native_ack_identity_counts"]=={"identity_mismatch":1} and e["native_ack_window_linked_completions"]==0
        assert not native_chain(roots,h["remotionJobs"][0],("pending",*spool[1:]),proof)
        assert not native_chain(roots,h["remotionJobs"][0],spool,{"receipt_mtime_ms":1798791100000})
        private.mkdir()
        assert not native_chain(roots,h["remotionJobs"][0],spool,proof)
        assert inspect(root,h)["physical_completion"]["unique_completions"]==0
        private.rmdir()
        receipt["sha256"]="e"*64;rp.write_text(json.dumps(receipt))
        assert inspect(root,h)["physical_completion"]["unique_completions"]==0
    # Pure fixtures: exact index selector, one read, no idle read, mismatches fail closed.
    j1="job-20270101010203-12345678-"+"a"*32
    j2="job-20270101010204-12345678-"+"b"*32
    calls=[]
    def read(q):
        calls.append(q)
        return [{"job_id":j1,"claim_id":"a"*8+"-aaaa-aaaa-aaaa-"+"a"*12,
                 "output_id":"b"*8+"-bbbb-bbbb-bbbb-"+"b"*12,"state":"settled"}]
    from urllib.parse import parse_qs
    proof=claim_projection([j2,j1],read)
    assert len(calls)==1 and proof["missing_job_ids"]==[j2] and proof["projected_bytes"]<65536
    query=parse_qs(calls[0].split("?",1)[1])
    assert query=={"job_id":["in.("+j1+","+j2+")"],"select":["job_id,claim_id,output_id,state"],"limit":["25"]}
    assert claim_projection([],read)["state"]=="idle" and len(calls)==1
    for invalid in ([j1,j1],["bad"]):
        try:claim_projection(invalid,read)
        except RuntimeError:pass
        else:raise AssertionError("invalid scope accepted")
    try:claim_projection([j2],read)
    except RuntimeError:pass
    else:raise AssertionError("out-of-scope row accepted")
    rc=proof["rows"]; seen=[]
    def reserve(q):
        seen.append(q);return [{"output_id":rc[0]["output_id"],"output_record_id":"rec"+"C"*14,
            "job_id":j1,"status_url":"http://127.0.0.1:3333/status/"+j1,"filename":"file.mp4",
            "sha256":"d"*64,"size_bytes":123,"drive_id":"A"*12}]
    assert reservation_projection(rc,reserve)["missing_pairs"]==[] and len(seen)==1
    assert parse_qs(seen[0].split("?",1)[1])["or"]==["(and(output_id.eq."+rc[0]["output_id"]+",job_id.eq."+j1+"))"]
    assert not reservation_projection([],reserve)["rows"] and len(seen)==1
    print("receipt and indexed claim/reservation scope fixtures passed")
def main():
    if sys.argv[1:]==["--self-test"]:self_test();return
    need(os.name=="nt" and sys.argv[1:] in ([],["--claim-preflight"],["--protected-preflight"]),"windows_host_scope")
    req=urllib.request.Request("http://127.0.0.1:3333/health")
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req,timeout=15) as r:
        need(r.status==200,"renderer_health");raw=r.read(4*1024*1024+1)
    need(len(raw)<=4*1024*1024,"health_payload_budget")
    root=Path.cwd()/"Services"
    if sys.argv[1:]==["--protected-preflight"]:
        result=protected_preflight(root,json.loads(raw))
        print("EFFICIENCY6124_PROTECTED="+json.dumps(result,separators=(",",":")),flush=True);return
    missing=[] if sys.argv[1:]==["--claim-preflight"] else None
    result=inspect(root,json.loads(raw),missing)
    if missing is not None:
        result["missing_claim_preflight"]=claim_preflight(root,missing,result)
        result["supabase_calls"]=result["missing_claim_preflight"]["supabase_calls"]
    else:
        result["missing_claim_preflight"]={"candidate_count":0,"state":"physical_only_no_claim_replay",
            "supabase_calls":0,"release_authority":False,"projected_bytes":None}
    print("EFFICIENCY6124_SPOOL="+json.dumps(result,separators=(",",":")),flush=True)
if __name__=="__main__":main()
