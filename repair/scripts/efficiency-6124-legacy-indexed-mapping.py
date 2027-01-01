"""#6124 offline-tested legacy mapping candidate; no production entrypoint.

Only the existing protected lane may supply read and admission callbacks, after
an independently verified valid index receipt and exact immutable local owner
selection. Returns private in-memory proof candidates; never log raw rows.
No release, provider call, enrollment, mutation, scan or authorization.
"""
import collections,hashlib,json,re
from urllib.parse import urlencode
JOB=re.compile(r"job-\d{14}-[a-f0-9]{8}-[a-f0-9]{32}")
UUID=re.compile(r"[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}")
REC=re.compile(r"rec[A-Za-z0-9]{14}")
DRIVE=re.compile(r"[A-Za-z0-9_-]{10,200}")
SHA=re.compile(r"[a-f0-9]{64}")
# 12 exact owners; 25-row result cap deliberately leaves room for ambiguity.
# At cap, completeness is unknown: protect the whole batch, never paginate.
MAX_JOBS=12
MAX_ROWS=25
MAX_BYTES=65536
FIELDS="id,airtable_record_id,remotion_job_id,final_file_url,final_file_storage_status,studio_preview_url,drive_id:error_messages->Final_File_ID,preview_key:error_messages->Studio_Preview_R2_Key"
ROW_FIELDS={"id","airtable_record_id","remotion_job_id","final_file_url","final_file_storage_status","studio_preview_url","drive_id","preview_key"}
RES_FIELDS="output_id,output_record_id,job_id,status_url,filename,sha256,size_bytes,drive_id"

def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def key(job):return hashlib.sha256(job.encode()).hexdigest()
def valid(value,pattern):return isinstance(value,str) and pattern.fullmatch(value) is not None
def check_scope(jobs):
    need(isinstance(jobs,list) and len(jobs)<=MAX_JOBS,"legacy_scope")
    out={}
    for j in jobs:
        need(isinstance(j,dict) and set(j)=={"job_id","filename"} and valid(j["job_id"],JOB),"legacy_identity")
        job=j["job_id"]
        need(job not in out and valid(j["filename"],re.compile("managed-v1-"+re.escape(job)+r"-[a-f0-9]{32}\.mp4")),"legacy_identity")
        out[job]=j["filename"]
    return out

def legacy_indexed_mapping(jobs,read,allowed,index_verified=False):
    """Two exact projected reads maximum, zero when idle/pressure/no index.
    Result candidates are NOT eligible for release: fresh local final SHA,
    Drive SHA/MD5/size, current authority and dependency proof remain required.
    """
    scope=check_scope(jobs)
    reasons={job:"not_checked" for job in scope}
    calls=0;rows_returned=[];decoded_bytes=[];candidates={}
    def report(status):
        return {"status":status,"scope_count":len(scope),"calls":calls,
            "rows_returned":rows_returned,"decoded_bytes":decoded_bytes,
            "reason_counts":dict(collections.Counter(reasons.values())),
            "cases":[{"job_sha256":key(j),"reason":reasons[j]} for j in sorted(scope)],
            "private_candidates":candidates,"release_authority":False,"mutations":0}
    if not scope:return report("idle")
    if index_verified is not True:return report("protected_index_unverified")
    def fetch(q):
        nonlocal calls
        need(calls<2,"legacy_call_budget")
        if not allowed():return None
        calls+=1
        try:rows=read(q)
        except Exception:
            rows_returned.append(None);decoded_bytes.append(None);return False
        # A response exceeding bounds cannot be partially trusted.
        try:n=len(json.dumps(rows,separators=(",",":")).encode())
        except (TypeError,ValueError):
            rows_returned.append(None);decoded_bytes.append(None);return False
        rows_returned.append(len(rows) if isinstance(rows,list) else None);decoded_bytes.append(n)
        return rows if isinstance(rows,list) and len(rows)<=MAX_ROWS and n<MAX_BYTES else False
    q="platform_outputs?"+urlencode({"remotion_job_id":"in.("+",".join(sorted(scope))+")","select":FIELDS,"limit":str(MAX_ROWS)})
    rows=fetch(q)
    if rows is None:return report("deferred_pressure")
    if rows is False:return report("protected_projection_unavailable")
    if len(rows)==MAX_ROWS:
        for job in scope:reasons[job]="projection_saturated"
        return report("protected_projection_saturated")
    by_job=collections.defaultdict(list);seen=set()
    for r in rows:
        if not isinstance(r,dict) or set(r)!=ROW_FIELDS or not isinstance(r["remotion_job_id"],str) or r["remotion_job_id"] not in scope or not valid(r["id"],UUID) or r["id"] in seen:
            return report("protected_projection_identity")
        seen.add(r["id"]);by_job[r["remotion_job_id"]].append(r)
    owners={}
    for job in scope:
        group=by_job[job]
        if not group:reasons[job]="canonical_owner_missing";continue
        if len(group)!=1:reasons[job]="ambiguous_current_owner";continue
        r=group[0]
        if not valid(r["airtable_record_id"],REC):reasons[job]="canonical_record_identity_unverified";continue
        if r["final_file_storage_status"]!="Uploaded":reasons[job]="canonical_not_uploaded";continue
        d=r["drive_id"];p=r["preview_key"]
        if (not valid(d,DRIVE) or r["final_file_url"]!="https://drive.google.com/file/d/"+d+"/view"
            or not isinstance(p,str) or not p.startswith("studio/previews/") or len(p)>1024
            or any(part in ("",".","..") for part in p.split("/")) or "\\" in p
            or r["studio_preview_url"]!="https://media.chicagoshining.com/"+p):
            reasons[job]="canonical_artifact_identity_unverified";continue
        owners[job]=r;reasons[job]="reservation_not_checked"
    if not owners:return report("observed_only")
    pairs="("+",".join("and(output_id.eq."+r["id"]+",job_id.eq."+j+")" for j,r in sorted(owners.items()))+")"
    reserves=fetch("studio_r5_final_artifact_reservations?"+urlencode({"or":pairs,"select":RES_FIELDS,"limit":str(MAX_ROWS)}))
    if reserves is None:return report("deferred_pressure")
    if reserves is False or len(reserves)>len(owners):return report("protected_reservation_unavailable")
    exact={}
    for r in reserves:
        if not isinstance(r,dict) or set(r)!=set(RES_FIELDS.split(",")) or not isinstance(r["job_id"],str) or r["job_id"] not in owners or r["job_id"] in exact or r["output_id"]!=owners[r["job_id"]]["id"]:
            return report("protected_reservation_identity")
        exact[r["job_id"]]=r
    for job,o in owners.items():
        r=exact.get(job)
        if r is None:reasons[job]="reservation_missing";continue
        if (r["output_record_id"]!=o["airtable_record_id"] or r["filename"]!=scope[job]
            or r["status_url"] not in ("https://render.chicagoshining.com/status/"+job,"http://127.0.0.1:3333/status/"+job)
            or not valid(r["sha256"],SHA) or type(r["size_bytes"]) is not int or not 0<r["size_bytes"]<=2147483648
            or r["drive_id"]!=o["drive_id"]):
            reasons[job]="reservation_identity_mismatch";continue
        reasons[job]="mapped_requires_fresh_final_provider_dependency_proof"
        candidates[job]={"canonical":o,"reservation":r}
    return report("observed_only")

def self_test():
    from urllib.parse import parse_qs
    def job(i):return "job-20270101010203-12345678-"+str(i)*32
    def f(j):return "managed-v1-"+j+"-"+"f"*32+".mp4"
    j1,j2,j3=job(1),job(2),job(3)
    scope=[{"job_id":j,"filename":f(j)} for j in (j1,j2,j3)]
    def row(j,i):
        return {"id":str(i)*8+"-"+str(i)*4+"-"+str(i)*4+"-"+str(i)*4+"-"+str(i)*12,
            "airtable_record_id":"rec"+str(i)*14,"remotion_job_id":j,
            "final_file_url":"https://drive.google.com/file/d/drive123456/view","final_file_storage_status":"Uploaded",
            "studio_preview_url":"https://media.chicagoshining.com/studio/previews/x",
            "drive_id":"drive123456","preview_key":"studio/previews/x"}
    def reservation(r):
        j=r["remotion_job_id"]
        return {"output_id":r["id"],"output_record_id":r["airtable_record_id"],"job_id":j,
            "status_url":"http://127.0.0.1:3333/status/"+j,"filename":f(j),"sha256":"a"*64,
            "size_bytes":123,"drive_id":r["drive_id"]}
    calls=[];r1=row(j1,1);r2=row(j2,2)
    def read(q):
        calls.append(q)
        return [r1,r2,row(j2,4)] if q.startswith("platform_outputs?") else [reservation(r1)]
    assert legacy_indexed_mapping([],read,lambda:True,True)["status"]=="idle" and not calls
    assert legacy_indexed_mapping(scope,read,lambda:True)["status"]=="protected_index_unverified" and not calls
    assert legacy_indexed_mapping(scope,read,lambda:False,True)["status"]=="deferred_pressure" and not calls
    proof=legacy_indexed_mapping(scope,read,lambda:True,True)
    assert proof["calls"]==2 and proof["release_authority"] is False and set(proof["private_candidates"])=={j1}
    assert proof["reason_counts"]=={"mapped_requires_fresh_final_provider_dependency_proof":1,"ambiguous_current_owner":1,"canonical_owner_missing":1}
    assert parse_qs(calls[0].split("?",1)[1])["remotion_job_id"]==["in.("+",".join((j1,j2,j3))+")"]
    assert parse_qs(calls[1].split("?",1)[1])["or"]==["(and(output_id.eq."+r1["id"]+",job_id.eq."+j1+"))"]
    assert all(0<n<MAX_BYTES for n in proof["decoded_bytes"])
    for raw in ([r1]*25,[row(job(9),9)], [{"bad":"x"*MAX_BYTES}]):
        p=legacy_indexed_mapping(scope,lambda q:raw,lambda:True,True)
        assert p["calls"]==1 and not p["private_candidates"]
    admitted=iter((True,False))
    p=legacy_indexed_mapping(scope,read,lambda:next(admitted),True)
    assert p["calls"]==1 and p["status"]=="deferred_pressure" and not p["private_candidates"]
    p=legacy_indexed_mapping(scope,lambda q:[r1] if q.startswith("platform_outputs?") else [],lambda:True,True)
    assert p["reason_counts"]["reservation_missing"]==1 and not p["private_candidates"]
    p=legacy_indexed_mapping(scope,lambda q:[r1] if q.startswith("platform_outputs?") else [{**reservation(r1),"drive_id":"wrong123456"}],lambda:True,True)
    assert p["reason_counts"]["reservation_identity_mismatch"]==1 and not p["private_candidates"]
    try:legacy_indexed_mapping([scope[0],scope[0]],read,lambda:True,True)
    except RuntimeError:pass
    else:raise AssertionError("duplicate scope accepted")
    print("6124 legacy exact projection fixtures passed")
if __name__=="__main__":self_test()
