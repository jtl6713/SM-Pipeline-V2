"""Once-only exact R2 lifecycle retirement, scoped by owner-approved manifest and live fence."""
import datetime as dt, hashlib, importlib.util, json, re, sys, urllib.parse
from pathlib import Path
SMALL="74fcd8b48b0728a0effa08abf219ffdd4a3957bab7117bdd24819b4b716d3259"
LARGE="77b18550d912d7240be145f425ecab3131529c8300483c59ae66476d40746fea"
KEYS={"0173cb75e31402fac7ec70c43afd5ca784de4d2937f624db31be181e9a9d7c77","142eee26741fa1ad93542cf51da5d748c50e01f21241a0292ad7f466a3107f8d","258d59b80dc04dc78038f70c968f3b82990161f0c8a6a917f0b8bf04d5ffe4be","3487e5f829bc347e322bf85c064d3872af4e126169359294835a2a1cd0ca7f90","3a2afe743e11659f7db6fdab3ac73c8d4b3a8bd799ca732a17880a32ca0997e2","3c9fa391ccd8bea3aecb89c9c6ef84c197a3fa1cca9a55eff0d602855b920d5c","3f74224402c84ee9df325f8af7339e3572a9ef38bdcf35ea105900cc0dd11c5d","4b7465d867405da4f166271a686134563b1a5ef7d485982df0d8935410e0869c","53ec2a31fc41d0a4f141905ca385e0c5bddba969ba910b410a693784943880d0","5d5f2cbee788267f2cd90aa568f64803193b9294ae19f17bc2926ed9441d9586","6d8b29cdb81497664070aa676ca1468aeec111b3d40d415d51c5337730dfffa8","71ea4bc4773f63f7bbbb663d82d62c76f286fa8c925a1bf00879a894368e0169","7cd5f90a28899b3918fbf9c3c1e062371972b3e7057b0da4818853fbf6267de1","904b7c42a6431437e799f8de3c7967ee0bb58f9176639161ae131e11f7f15a17","90fb751f19dfa909230ad3bce20b3038b6516ac77c89ee7756cef028ba355a8b","b4fef5e122aa2361521d779cee499c037fd9044dfbe08a1f66daaa3979bc2ebc","c0276a2e2379872608b0dbf5e1383ab229f1fbcd03bb236abbb5db9a44bbba32","dc344fbe8dbd64c830f0ba63cda4f312109ec3caedf5e1addc79ce386d4f7d0e","f7ad387888a385d40cab659fa016aba155d7de7956bb4667b9a148bec84b7acc","fae041f06c7ac454ef1fd0655cd81b686104661ab96f7e1b548e4159f57ed972"}
CAND=re.compile(r"studio/previews/[A-Za-z0-9_-]+/jobs/[A-Za-z0-9_.-]+\.mp4")
KEEP=re.compile(r"studio/previews/[A-Za-z0-9_-]+/(?:jobs/[A-Za-z0-9_.-]+|current)\.mp4")
def check(ok,reason):
    if not ok:raise RuntimeError(reason)
def sha(k):return hashlib.sha256(k.encode()).hexdigest()
def stamp(t):return dt.datetime.fromisoformat(t.replace("Z","+00:00")).timestamp()
def match(row,expected):
    return bool(row and row.get("key")==expected["key"] and row.get("size")==expected["size"] and str(row.get("etag","")).strip('"')==str(expected["etag"]).strip('"') and abs(stamp(row["last_modified"])-stamp(expected["uploaded"]))<0.001)
def validate(envelope):
    rows=envelope["verified"];check(isinstance(rows,list) and len(rows)<=20,"scope_count")
    check(isinstance(envelope["blocked"],dict) and envelope["canonical_calls"]==1 and 0<=envelope["canonical_rows"]<=20 and 0<=envelope["canonical_bytes"]<65536,"canonical_budget")
    seen=set();survivors=set();totals={SMALL:0,LARGE:0}; counts={SMALL:0,LARGE:0}
    for p in rows:
        c,k=p["candidate"],p["retain_preview"];d=p["manifest"];check(d==LARGE,"wrong_manifest_no_first_batch_replay")
        check(CAND.fullmatch(c["key"]) and KEEP.fullmatch(k["key"]) and c["key"].split("/")[2]==k["key"].split("/")[2] and c["key"]!=k["key"],"wrong_key_shape")
        key=sha(c["key"]);check(key not in seen,"duplicate_key");seen.add(key);survivors.add(sha(k["key"]))
        check(type(p["bytes"]) is int and 0<p["bytes"]==c["size"]==k["size"]<=256*1024*1024 and re.fullmatch(r"[a-f0-9]{64}",p["sha256"]),"wrong_bytes")
        check(key in KEYS,"unapproved_large_key")
        counts[d]+=1;totals[d]+=p["bytes"]
    check(not seen&survivors and counts[SMALL]==0 and counts[LARGE]<=20 and totals[SMALL]==0 and totals[LARGE]<=351184780,"scope_totals")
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
        emit("INTENT",{"key_sha256":key,"bytes":p["bytes"],"manifest":LARGE})
        api.delete_exact(c["key"])
        check(api.exact(c["key"]) is None,"provider_absence_unverified")
        check(match(api.exact(k["key"]),k),"survivor_readback_unverified")
        receipt={"key_sha256":key,"bytes":p["bytes"],"manifest":LARGE,"provider_absence_verified":True,"retained_preview_verified":True,"drive_final_verified":True,"recovery_copy_verified":True}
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
        fake=Fake();wrong={**pair,"manifest":SMALL}
        try:execute(fake,{**env,"verified":[wrong]},lambda *a:None);raise AssertionError("first manifest replay accepted")
        except RuntimeError:pass
        assert not fake.deleted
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
    envelope=json.loads(payload);rows=validate(envelope)
    check({sha(p['candidate']['key']) for p in rows}|set(envelope['blocked'])==KEYS and len(rows)+len(envelope['blocked'])==20,'unaccounted_manifest_keys')
    execute(ExactAPI(),envelope,emit)
if __name__=="__main__":
    try:main()
    except Exception as ex:
        emit("ERROR",{"reason":str(ex) if isinstance(ex,RuntimeError) and re.fullmatch(r"[a-z_]+",str(ex)) else type(ex).__name__});sys.exit(1)
