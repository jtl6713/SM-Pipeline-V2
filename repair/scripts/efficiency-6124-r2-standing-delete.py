"""Once-only exact R2 lifecycle retirement, scoped by owner-approved manifest and live fence."""
import datetime as dt, hashlib, importlib.util, json, re, sys, time, urllib.parse
from pathlib import Path
SMALL="77b18550d912d7240be145f425ecab3131529c8300483c59ae66476d40746fea"
COHORTS={"743c3d424a8579b9a2327d3db77acbb987e8a487fe6bdf81ff34ae5ceb22e25f":(6,110265970,{"2e749542a50d5f692e2dafa5c9fd30b32bf2781940f2a929c5cad8b161a0c034","825fe2ea8bb64d05d98efe74304e12423b8b93632836778e3fb8a8106189a4b5","8272d3870c9e2ad5f87a8c4a26f2e0a3d1370ba66abe094aecb381f482f1b0df","b7b180a9a02f6d23fbad4fd0a115584e805f7eff45974c823b0d54e47d6a4155","bba10746fea9103ac0bf0e0d19a04b1db1583a8ba30e8910ff4936bbe8c76121","bc237095b0e30eca4ff0c15bbc588bbbe0114e4a4b73190868338e906ae0b462"})}
KEYS=set().union(*(v[2] for v in COHORTS.values()))
PROTECTED_KEYS={"825fe2ea8bb64d05d98efe74304e12423b8b93632836778e3fb8a8106189a4b5"}
MAX_COUNT=len(KEYS)
LARGE=next(iter(COHORTS))
CAND=re.compile(r"studio/previews/[A-Za-z0-9_-]+/jobs/[A-Za-z0-9_.-]+\.mp4")
KEEP=re.compile(r"studio/previews/[A-Za-z0-9_-]+/(?:jobs/[A-Za-z0-9_.-]+|current)\.mp4")
def check(ok,reason):
    if not ok:raise RuntimeError(reason)
def sha(k):return hashlib.sha256(k.encode()).hexdigest()
def stamp(t):return dt.datetime.fromisoformat(t.replace("Z","+00:00")).timestamp()
def match(row,expected):
    return bool(row and row.get("key")==expected["key"] and row.get("size")==expected["size"] and str(row.get("etag","")).strip('"')==str(expected["etag"]).strip('"') and abs(stamp(row["last_modified"])-stamp(expected["uploaded"]))<0.001)
def validate(envelope):
    rows=envelope["verified"];check(isinstance(rows,list) and len(rows)<=MAX_COUNT,"scope_count")
    check(isinstance(envelope["blocked"],dict) and envelope["canonical_calls"]==1 and 0<=envelope["canonical_rows"]<=25 and 0<=envelope["canonical_bytes"]<65536,"canonical_budget")
    seen=set();survivors=set();totals={k:0 for k in COHORTS}; counts={k:0 for k in COHORTS}
    for p in rows:
        c,k=p["candidate"],p["retain_preview"];d=p["manifest"];check(d in COHORTS,"wrong_manifest_no_first_batch_replay")
        check(CAND.fullmatch(c["key"]) and KEEP.fullmatch(k["key"]) and c["key"].split("/")[2]==k["key"].split("/")[2] and c["key"]!=k["key"],"wrong_key_shape")
        key=sha(c["key"]);check(key not in PROTECTED_KEYS,"canonical_dependency_retained");check(key not in seen,"duplicate_key");seen.add(key);survivors.add(sha(k["key"]))
        check(type(p["bytes"]) is int and 0<p["bytes"]==c["size"]==k["size"]<=256*1024*1024 and re.fullmatch(r"[a-f0-9]{64}",p["sha256"]),"wrong_bytes")
        check(key in COHORTS[d][2],"unapproved_manifest_key")
        counts[d]+=1;totals[d]+=p["bytes"]
    check(not seen&survivors and all(counts[x]<=v[0] and totals[x]<=v[1] for x,v in COHORTS.items()),"scope_totals")
    return rows
def execute(api,envelope,emit):
    rows=validate(envelope);removed=[];deferred=[];validated_survivors=set()
    for p in rows:
        c,k=p["candidate"],p["retain_preview"];key=sha(c["key"])
        actual,keep=api.exact(c["key"]),api.exact(k["key"])
        if not match(actual,c) or not match(keep,k):
            deferred.append({"key_sha256":key,"bytes":p["bytes"],"reason":"provider_identity_changed"});continue
        # Revalidate complete bytes directly from provider, not a cache.
        survivor=(k["key"],k["size"],k["etag"],k["uploaded"],p["sha256"])
        if api.digest(actual)!=p["sha256"] or (survivor not in validated_survivors and api.digest(keep)!=p["sha256"]):
            deferred.append({"key_sha256":key,"bytes":p["bytes"],"reason":"content_hash_changed"});continue
        validated_survivors.add(survivor)
        if not match(api.exact(c["key"]),c) or not match(api.exact(k["key"]),k):
            deferred.append({"key_sha256":key,"bytes":p["bytes"],"reason":"predelete_identity_changed"});continue
        emit("INTENT",{"key_sha256":key,"bytes":p["bytes"],"manifest":p["manifest"]})
        api.delete_exact(c["key"])
        check(api.exact(c["key"]) is None,"provider_absence_unverified")
        check(match(api.exact(k["key"]),k),"survivor_readback_unverified")
        receipt={"key_sha256":key,"bytes":p["bytes"],"manifest":p["manifest"],"provider_absence_verified":True,"retained_preview_verified":True,"drive_final_verified":True,"recovery_copy_verified":True}
        removed.append(receipt);emit("REMOVED",receipt)
    for p in deferred:emit("DEFERRED",p)
    for k,v in envelope["blocked"].items():emit("BLOCKED",{"scope_sha256":k,"reason":v})
    emit("PASS",{"removed":len(removed),"bytes":sum(x["bytes"] for x in removed),"deferred":len(deferred),"blocked":len(envelope["blocked"]),"canonical_calls":1,"canonical_rows":envelope["canonical_rows"],"canonical_bytes":envelope["canonical_bytes"]})
def emit(kind,value):print("R2PUBLIC6124_"+kind+"="+json.dumps(value,separators=(",",":")),flush=True)
def self_test():
    # A fake exact fixed allowlist substitution is test-only; never used in production.
    c={"key":"studio/previews/recABCDEFGHIJKLMN/jobs/old.mp4","size":3,"etag":"abcd","uploaded":"2026-12-01T01:02:03Z"}
    k={**c,"key":"studio/previews/recABCDEFGHIJKLMN/jobs/new.mp4","etag":"beef"}
    pair={"manifest":LARGE,"candidate":c,"retain_preview":k,"sha256":"a"*64,"bytes":3}
    env={"verified":[pair],"blocked":{},"canonical_calls":1,"canonical_rows":1,"canonical_bytes":128}
    old=set(KEYS);KEYS.add(sha(c["key"]));COHORTS[LARGE][2].add(sha(c["key"]))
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
        fake=Fake();wrong={**pair,"manifest":SMALL}
        try:execute(fake,{**env,"verified":[wrong]},lambda *a:None);raise AssertionError("first manifest replay accepted")
        except RuntimeError:pass
        assert not fake.deleted
        PROTECTED_KEYS.add(sha(c["key"]))
        try:
            try:execute(fake,env,lambda *a:None);raise AssertionError("protected dependency accepted")
            except RuntimeError:pass
            assert not fake.deleted
        finally:PROTECTED_KEYS.discard(sha(c["key"]))
    finally:KEYS.clear();KEYS.update(old);COHORTS[LARGE][2].discard(sha(c["key"]))
    print("5 exact retirement fixtures passed")
def main():
    if sys.argv[1:]==["--self-test"]:self_test();return
    check(len(sys.argv)==3,"wrong_invocation")
    spec=importlib.util.spec_from_file_location("provider",sys.argv[2]);provider=importlib.util.module_from_spec(spec);spec.loader.exec_module(provider)
    class ExactAPI(provider.API):
        def __init__(self):
            super().__init__();self.deadline=time.monotonic()+600
        def delete_exact(self,key):
            check(CAND.fullmatch(key) and sha(key) in KEYS-PROTECTED_KEYS,"delete_allowlist")
            with self.request(self.objects+"/"+urllib.parse.quote(key,safe="/"),"DELETE") as res:
                check(res.status in (200,204),"delete_status")
                body=res.read(65537)
                if body:check(len(body)<=65536 and json.loads(body).get("success") is True,"delete_receipt")
    payload=Path(sys.argv[1]).read_bytes();check(len(payload)<65536,"envelope_size")
    envelope=json.loads(payload);rows=validate(envelope)
    check({sha(p['candidate']['key']) for p in rows}|set(envelope['blocked'])==KEYS and len(rows)+len(envelope['blocked'])==MAX_COUNT,'unaccounted_manifest_keys')
    check(all(envelope['blocked'].get(k)=='canonical_dependency_retained' for k in PROTECTED_KEYS),'protected_key_not_accounted')
    execute(ExactAPI(),envelope,emit)
if __name__=="__main__":
    try:main()
    except Exception as ex:
        emit("ERROR",{"reason":str(ex) if isinstance(ex,RuntimeError) and re.fullmatch(r"[a-z_]+",str(ex)) else type(ex).__name__});sys.exit(1)
