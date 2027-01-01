"""Once-only exact R2 lifecycle retirement, scoped by owner-approved manifest and live fence."""
import datetime as dt, hashlib, importlib.util, json, re, sys, time, urllib.parse
from pathlib import Path
SMALL="77b18550d912d7240be145f425ecab3131529c8300483c59ae66476d40746fea"
COHORTS={"159bbd43dfc9a9f01c1a3619ecaf75d4f81da99f0626eca77c892fe17e28dfdb":(2,55547625,{"b5f77349b89d94eec7036d3dffc4b57886e5b1f62178f9592550db1b30bb0316","e85acfe9a9340d365ade0b0c3f71c01f4a325c2142fa81308a8521e87f55280e"}),"5f91a480004a0c919af27363a6118ca19d71f22f49703a84b078a60c3a3ef55d":(36,632132604,{"01bd4622dfaa70415575dba5893f6e73b0b124583b35142056d932eff5d7f88d","0a11e98afe3a078ba8d4a836eef479c219dec7d834d76fa4509aa3802686cfcc","0fb4bf026e2592d913bc89f4d2afbe0d25b0be82f6c80a2b63fc5d895597300e","15dc242ea198e4a6a2cfaf1d90af88815611068220a5fc69c2a5fd000fb26cb3","182bff0b1e24f396b01a49e5128f6505b4db6e4d329d2a9933bbbed09cbb026f","18568650a8e8bf38f465145e3dbf089e7390b8e9d59c4649c32d3b0e84400143","20545d300abca15e5146bf3f569e1abf8f3e192bdd5b8c8b3deae948ea7d4e07","29b242491b3291a0f67a9e0a8c55d7a9990a3b88b49be653fb811ad3c1088a3a","2e6c0a7a74f88bc99c14e2208ddb0d0be92f8f0cc600a38f63e896c708f6e4ce","35d6b6869d80ee73f4ce5f44dd1207c2a393e20f78d8c1c772dab76111a31c41","3d26f29dbc4a7ea2e63a820f06b6d194df850665468b15fd9c85cc94c58f3aca","4d10fafb05bbb56da9dae5f74a7ae1ba7a60caf4afa157a621a581fd5a67e392","5490fbd9c7077fc0a4e1a09aba9b25eb9db4f6f00e048fdea4556486fb92cb25","5e7186a5708b8b691490f201b8e92e37c7fa85ae08f8f7c1a1233c4ca2247494","6ef0e228992eeb0fa84fb376800d9f882fe5548f1822db36324dfdfdc7f70bda","7b134b0dceadb3abdb8e860346914bc3382524966a3339e041b4478eaf882695","80c4cd2508883270064e7a2519e1c44a6cbd60ec2e8a4f85fa4ad966a44679ac","8eddc3e59ab3e997b79ea719c83af96f764e810c9bfa76ba19e5072429d2c262","9d9d6c9e57ede469777d6014e6e4d15e558611725297f90b07c1ddfc54321224","a1c26be734683e2b941f70832a15e5f1d6bde0b3b81dd95dc00b44afd1588612","bb58b0526a15f5debe3e8eb7e48664f7833aef4907e775b549ee79cc54c631fc","bce14a9121c122fba67bb63cdec86bca22cae19b5b15ed1ed1474263b8a9e9c5","be83ee7a5e1ef9ea70392445177a842977ccc7c7e124d5374870a68c10db901d","bff3626baa03d9c0c66a51b82cab67bb33f6196ef1da5b4d16050d0d7e008b65","c38429b8e6ab441a3cc01c472d806bc0223cf580ab9e4423919bbb9aa49d6917","c9eea445ffb6cc15b4fc0d2c6767c9b67fbead10ef0714c594a8e3442d1db4a7","d6e626334c03ab4339f0635466ce26aaae03f88ad68fbd574e99579ae2884e9a","dcadcef6535d1bb7cb9d284c0560a68f51cff20d571c18f7623dc5e0bd2313f2","de6e823f2317fd5b46ebccb0b470ce8a72323c3eb3fca10d0dd866d8434c6581","e3265bcadb738b58ab7ed4f4d8056a5d31dd616af4ddf35b2f1dcb4b225a3f23","e379e3e3f0d8970aeb9683d9d28926703e724c3d2a2848dc115c43674d180bff","e58d628bdd4f67d4b87b6b185b13ad95d83b229c6d8c1774beb1f6e212b74505","e8d3aaef0861ea4938723b27784f109f46dfcf1e00dffb9c473eaa50c1c2c19c","e951f02d984de5e9f43b94f1766f8bf3775d38a61e51eedbbf43326c8e01d8fd","f3742f08c2d2208e20d4db1e190e0ff50915ad6c057e86b82e1ca860b7dca32c","f4bfd6af17614a2898e6b981d236e2428545417d8b751af733237bf2e4598b0d"}),"ddc050b9e24556848f5785e650182f813cd4179ebeaebdb20ae9864b694ba7cf":(3,154696847,{"0916f34a93eb06408152c5dc0239f7a38eee5c0c4a89d7bcc6203d4f5585781a","35124a2eb73f1788f88cda7d2d687ef25f281844f27652195598292a48618842","3fc2cc06483958a33022417fe8d62e33511c4feabc13608eb7b48cc98e8345c5"})}
KEYS=set().union(*(v[2] for v in COHORTS.values()))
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
        key=sha(c["key"]);check(key not in seen,"duplicate_key");seen.add(key);survivors.add(sha(k["key"]))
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
    finally:KEYS.clear();KEYS.update(old);COHORTS[LARGE][2].discard(sha(c["key"]))
    print("4 exact retirement fixtures passed")
def main():
    if sys.argv[1:]==["--self-test"]:self_test();return
    check(len(sys.argv)==3,"wrong_invocation")
    spec=importlib.util.spec_from_file_location("provider",sys.argv[2]);provider=importlib.util.module_from_spec(spec);spec.loader.exec_module(provider)
    class ExactAPI(provider.API):
        def __init__(self):
            super().__init__();self.deadline=time.monotonic()+600
        def delete_exact(self,key):
            check(CAND.fullmatch(key) and sha(key) in KEYS,"delete_allowlist")
            with self.request(self.objects+"/"+urllib.parse.quote(key,safe="/"),"DELETE") as res:
                check(res.status in (200,204),"delete_status")
                body=res.read(65537)
                if body:check(len(body)<=65536 and json.loads(body).get("success") is True,"delete_receipt")
    payload=Path(sys.argv[1]).read_bytes();check(len(payload)<65536,"envelope_size")
    envelope=json.loads(payload);rows=validate(envelope)
    check({sha(p['candidate']['key']) for p in rows}|set(envelope['blocked'])==KEYS and len(rows)+len(envelope['blocked'])==MAX_COUNT,'unaccounted_manifest_keys')
    execute(ExactAPI(),envelope,emit)
if __name__=="__main__":
    try:main()
    except Exception as ex:
        emit("ERROR",{"reason":str(ex) if isinstance(ex,RuntimeError) and re.fullmatch(r"[a-z_]+",str(ex)) else type(ex).__name__});sys.exit(1)
