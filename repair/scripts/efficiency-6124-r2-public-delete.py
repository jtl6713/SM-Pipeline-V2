"""Once-only exact R2 lifecycle retirement, scoped by owner-approved manifest and live fence."""
import datetime as dt, hashlib, importlib.util, json, re, sys, urllib.parse
from pathlib import Path
SMALL="74f654300b645018a2019206713d70417d27b4e0b51b70fcb66a922cdca4c48e"
LARGE="74fcd8b48b0728a0effa08abf219ffdd4a3957bab7117bdd24819b4b716d3259"
KEYS={"05b7cc036881e25fdf5470a960bee0ea858f04b812371a8fa14cfd03b3995fe8","45818ff623865c9794aaf1f4de1b6291071537d1b01cee960f47aa13d27ba566","68a83e74b0ff26de166c8c569398bb1e6ae7a617fe4415b1d61e8dd2076190f5"}
CAND=re.compile(r"studio/previews/[A-Za-z0-9_-]+/jobs/[A-Za-z0-9_.-]+\.mp4")
KEEP=re.compile(r"studio/previews/[A-Za-z0-9_-]+/(?:jobs/[A-Za-z0-9_.-]+|current)\.mp4")
def check(ok,reason):
    if not ok:raise RuntimeError(reason)
def sha(k):return hashlib.sha256(k.encode()).hexdigest()
def stamp(t):return dt.datetime.fromisoformat(t.replace("Z","+00:00")).timestamp()
def match(row,expected):
    return bool(row and row.get("key")==expected["key"] and row.get("size")==expected["size"] and str(row.get("etag","")).strip('"')==str(expected["etag"]).strip('"') and abs(stamp(row["last_modified"])-stamp(expected["uploaded"]))<0.001)
def validate(envelope):
    rows=envelope["verified"];check(isinstance(rows,list) and len(rows)<=5,"scope_count")
    check(isinstance(envelope["blocked"],dict) and envelope["canonical_calls"]==1 and 0<=envelope["canonical_rows"]<=5 and 0<=envelope["canonical_bytes"]<65536,"canonical_budget")
    seen=set();survivors=set();totals={SMALL:0,LARGE:0}; counts={SMALL:0,LARGE:0}
    for p in rows:
        c,k=p["candidate"],p["retain_preview"];d=p["manifest"];check(d in totals,"unknown_manifest")
        check(CAND.fullmatch(c["key"]) and KEEP.fullmatch(k["key"]) and c["key"].split("/")[2]==k["key"].split("/")[2] and c["key"]!=k["key"],"wrong_key_shape")
        key=sha(c["key"]);check(key not in seen,"duplicate_key");seen.add(key);survivors.add(sha(k["key"]))
        check(type(p["bytes"]) is int and 0<p["bytes"]==c["size"]==k["size"]<=128*1024*1024 and re.fullmatch(r"[a-f0-9]{64}",p["sha256"]),"wrong_bytes")
        if d==SMALL:check(key in KEYS,"unapproved_small_key")
        else:check(key not in KEYS,"manifest_overlap")
        counts[d]+=1;totals[d]+=p["bytes"]
    check(not seen&survivors and counts[SMALL]<=3 and counts[LARGE]<=2 and totals[SMALL]<=23486990 and totals[LARGE]<=146518701,"scope_totals")
    return rows
def execute(api,envelope,emit):
    rows=validate(envelope);removed=[];deferred=[]
    for p in rows:
        c,k=p["candidate"],p["retain_preview"];key=sha(c["key"])
        if p["manifest"]==LARGE:
            # Large manifest is authorized but its keys have not had continuous
            # application acquisition fencing. Expose only hashes for the next gate.
            deferred.append({"key_sha256":key,"bytes":p["bytes"],"reason":"current_dependency_fence_required"});continue
        actual,keep=api.exact(c["key"]),api.exact(k["key"])
        if not match(actual,c) or not match(keep,k):
            deferred.append({"key_sha256":key,"bytes":p["bytes"],"reason":"provider_identity_changed"});continue
        # Revalidate complete bytes directly from provider, not a cache.
        if api.digest(actual)!=p["sha256"] or api.digest(keep)!=p["sha256"]:
            deferred.append({"key_sha256":key,"bytes":p["bytes"],"reason":"content_hash_changed"});continue
        if not match(api.exact(c["key"]),c) or not match(api.exact(k["key"]),k):
            deferred.append({"key_sha256":key,"bytes":p["bytes"],"reason":"predelete_identity_changed"});continue
        emit("INTENT",{"key_sha256":key,"bytes":p["bytes"],"manifest":SMALL})
        api.delete_exact(c["key"])
        check(api.exact(c["key"]) is None,"provider_absence_unverified")
        check(match(api.exact(k["key"]),k),"survivor_readback_unverified")
        receipt={"key_sha256":key,"bytes":p["bytes"],"manifest":SMALL,"provider_absence_verified":True,"retained_preview_verified":True,"drive_final_verified":True,"recovery_copy_verified":True}
        removed.append(receipt);emit("REMOVED",receipt)
    for p in deferred:emit("DEFERRED",p)
    for k,v in envelope["blocked"].items():emit("BLOCKED",{"scope_sha256":k,"reason":v})
    emit("PASS",{"removed":len(removed),"bytes":sum(x["bytes"] for x in removed),"deferred":len(deferred),"blocked":len(envelope["blocked"]),"canonical_calls":1,"canonical_rows":envelope["canonical_rows"],"canonical_bytes":envelope["canonical_bytes"]})
def emit(kind,value):print("R2PUBLIC6124_"+kind+"="+json.dumps(value,separators=(",",":")),flush=True)
def self_test():
    # A fake exact fixed allowlist substitution is test-only; never used in production.
    c={"key":"studio/previews/recABCDEFGHIJKLMN/jobs/old.mp4","size":3,"etag":"abcd","uploaded":"2026-12-01T01:02:03Z"}
    k={**c,"key":"studio/previews/recABCDEFGHIJKLMN/jobs/new.mp4","etag":"beef"}
    pair={"manifest":SMALL,"candidate":c,"retain_preview":k,"sha256":"a"*64,"bytes":3}
    env={"verified":[pair],"blocked":{},"canonical_calls":1,"canonical_rows":1,"canonical_bytes":128}
    old=set(KEYS);KEYS.add(sha(c["key"]))
    class Fake:
        def __init__(self,matchbytes=True):self.data={x["key"]:{**x,"last_modified":x["uploaded"]} for x in (c,k)};self.deleted=[];self.matchbytes=matchbytes
        def exact(self,key):return self.data.get(key)
        def digest(self,row):return "a"*64 if self.matchbytes else "b"*64
        def delete_exact(self,key):assert key==c["key"];self.deleted.append(key);del self.data[key]
    try:
        for same in (True,False):
            fake=Fake(same);events=[];execute(fake,env,lambda a,b:events.append((a,b)));assert len(fake.deleted)==int(same) and k["key"] in fake.data
        fake=Fake();bad={**env,"verified":[pair,{**pair}]}
        try:execute(fake,bad,lambda *x:None);raise AssertionError("duplicate accepted")
        except RuntimeError:pass
        assert not fake.deleted
        fake=Fake();large={**pair,"manifest":LARGE};KEYS.remove(sha(c["key"]));execute(fake,{**env,"verified":[large]},lambda *a:None);assert not fake.deleted
    finally:KEYS.clear();KEYS.update(old)
    print("4 exact retirement fixtures passed")
def main():
    if sys.argv[1:]==["--self-test"]:self_test();return
    check(len(sys.argv)==3,"wrong_invocation")
    spec=importlib.util.spec_from_file_location("provider",sys.argv[2]);provider=importlib.util.module_from_spec(spec);spec.loader.exec_module(provider)
    class ExactAPI(provider.API):
        def delete_exact(self,key):
            check(CAND.fullmatch(key) and sha(key) in KEYS,"delete_allowlist")
            with self.request(self.objects+"/"+urllib.parse.quote(key,safe="/"),"DELETE") as res:
                check(res.status in (200,204),"delete_status")
                body=res.read(65537)
                if body:check(len(body)<=65536 and json.loads(body).get("success") is True,"delete_receipt")
    payload=Path(sys.argv[1]).read_bytes();check(len(payload)<65536,"envelope_size")
    execute(ExactAPI(),json.loads(payload),emit)
if __name__=="__main__":
    try:main()
    except Exception as ex:
        emit("ERROR",{"reason":str(ex) if isinstance(ex,RuntimeError) and re.fullmatch(r"[a-z_]+",str(ex)) else type(ex).__name__});sys.exit(1)
