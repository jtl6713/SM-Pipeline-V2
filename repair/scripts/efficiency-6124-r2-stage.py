"""#6124: bounded native R2 render-preview staging retirement, no DB or renderer."""
import datetime as dt, hashlib, json, os, re, sys, time, urllib.request, urllib.parse
from collections import Counter
PREFIX="_studio-render-staging/v1/"
TARGET=r"studio/previews/(?:rec[A-Za-z0-9]{14}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/jobs/job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}\.mp4"
PAT=re.compile(re.escape(PREFIX)+"("+TARGET+r")/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})")
MAX_ROWS=100
MAX_OBJECT=1024**3
MAX_HASH_BYTES=2*1024**3
MAX_ATTEMPTS=8
MIN_AGE=7*86400
def check(ok,msg):
    if not ok: raise RuntimeError(msg)
def meta(row):
    raw=row.get("custom_metadata") or {}
    check(isinstance(raw,dict),"invalid_metadata")
    result={str(k).lower():v for k,v in raw.items()}
    check(len(result)==len(raw),"metadata_collision")
    return result
def ident(row):
    return (row["key"],row["size"],row["etag"],row["last_modified"],meta(row),row.get("http_metadata"))
def valid(row):
    return type(row.get("size")) is int and 0<row["size"]<=MAX_OBJECT and isinstance(row.get("etag"),str) and bool(re.fullmatch(r"[A-Fa-f0-9]+(?:-[0-9]+)?",row["etag"])) and isinstance(row.get("last_modified"),str)
def parse_list(result,limit):
    rows=result.get("result"); info=result.get("result_info") or {}
    check(isinstance(rows,list) and isinstance(info,dict),"invalid_list_response")
    flag=info.get("is_truncated"); cursor=info.get("cursor")
    # Both pagination properties are optional in the provider contract.
    # Absence of both means a short page only; at the limit retain ambiguity.
    check(flag is None or type(flag) is bool,"invalid_truncated_flag")
    check(cursor is None or isinstance(cursor,str),"invalid_cursor")
    return rows, bool(cursor) or flag is True or (flag is None and len(rows)>=limit)
def stage_match(row,now):
    m=PAT.fullmatch(row.get("key",""))
    if not m or not valid(row):return None
    t=dt.datetime.fromisoformat(row["last_modified"].replace("Z","+00:00")).timestamp()
    cm=meta(row)
    if now-t<MIN_AGE or cm.get("managedrendertarget")!=m[1] or cm.get("managedrenderstage")!=m[2] or (row.get("http_metadata") or {}).get("contentType")!="video/mp4":return None
    return m[1]
def final_matches(stage,final,target):
    if not final or not valid(final) or final["key"]!=target or final["size"]!=stage["size"]:return False
    return meta(final).get("uploadedby")=="chicagoshining-r2-upload" and meta(final).get("retainclass")=="preview" and (final.get("http_metadata") or {}).get("contentType")=="video/mp4"
def run(api,now,emit):
    rows,truncated=api.list(PREFIX,MAX_ROWS)
    check(len(rows)<=MAX_ROWS and len({r["key"] for r in rows})==len(rows) and all(r["key"].startswith(PREFIX) for r in rows),"list_scope")
    counts=Counter(); removed=0; total=0; charged=0; attempts=0
    for stage in sorted(rows,key=lambda r:(-r.get("size",0),r["key"])):
        target=stage_match(stage,now)
        if not target:counts["protected_or_young"]+=1;continue
        if attempts>=MAX_ATTEMPTS or charged+2*stage["size"]>MAX_HASH_BYTES:counts["budget_deferred"]+=1;continue
        attempts+=1
        final=api.exact(target)
        if not final_matches(stage,final,target):counts["missing_or_different_final"]+=1;continue
        current=api.exact(stage["key"])
        if not current or ident(current)!=ident(stage):counts["stage_changed"]+=1;continue
        charged+=2*stage["size"]
        if api.digest(stage)!=api.digest(final):counts["different_bytes"]+=1;continue
        # Native managed staging keys are UUID-scoped and never a published
        # preview. Both objects have matching current bytes; preserve final.
        s2=api.exact(stage["key"]); f2=api.exact(target)
        if not s2 or not f2 or ident(s2)!=ident(stage) or ident(f2)!=ident(final):counts["identity_changed"]+=1;continue
        # Exact one-time delete. No retry after any ambiguous response.
        kid=hashlib.sha256(stage["key"].encode()).hexdigest()
        emit("INTENT",{"key_sha256":kid,"bytes":stage["size"]})
        api.delete(stage["key"])
        check(api.exact(stage["key"]) is None,"stage_delete_unverified")
        f3=api.exact(target)
        check(f3 is not None and ident(f3)==ident(final),"retained_final_unverified")
        removed+=1;total+=stage["size"]
        emit("REMOVED",{"key_sha256":kid,"bytes":stage["size"],"final_retained":True,"provider_absence_verified":True})
    summary={"listed":len(rows),"list_complete":not truncated,"removed":removed,"bytes":total,"hash_bytes_budgeted":charged,"attempts":attempts,"protected":dict(counts),"supabase_requests":0}
    emit("PASS",summary);return summary
class API:
    def __init__(self):
        self.account=os.environ["CLOUDFLARE_ACCOUNT_ID"]; self.token=os.environ["CLOUDFLARE_API_TOKEN"]
        check(re.fullmatch(r"[a-f0-9]{32}",self.account) is not None and bool(self.token),"credentials_missing")
        self.base="https://api.cloudflare.com/client/v4/accounts/"+self.account
        settings=self.json(self.base+"/workers/scripts/chicagoshining-r2-upload/settings")
        bindings=settings["result"]["bindings"]
        choices=[b for name in ("PUBLISH_BUCKET","STUDIO_MEDIA","MEDIA_BUCKET","BUCKET") for b in bindings if b.get("name")==name and b.get("type")=="r2_bucket"]
        check(bool(choices) and len({b.get("bucket_name") for b in choices})==1,"bucket_binding_ambiguity")
        bucket=choices[0]["bucket_name"];check(re.fullmatch(r"[a-z0-9][a-z0-9-]{1,62}[a-z0-9]",bucket) is not None,"bucket_identity")
        self.objects=self.base+"/r2/buckets/"+bucket+"/objects"
        self.deadline=time.monotonic()+420
    def request(self,url,method="GET"):
        check(url.startswith(self.base+"/"),"url_scope")
        req=urllib.request.Request(url,method=method,headers={"Authorization":"Bearer "+self.token,"Accept-Encoding":"identity"})
        # Prevent secret forwarding on redirects; exact CF API only.
        class NoRedirect(urllib.request.HTTPRedirectHandler):
            def redirect_request(self,*a,**kw):return None
        return urllib.request.build_opener(NoRedirect()).open(req,timeout=35)
    def json(self,url,method="GET"):
        with self.request(url,method) as res:
            raw=res.read(1024*1024+1)
        check(len(raw)<=1024*1024,"response_budget")
        value=json.loads(raw)
        check(value.get("success") is True,"provider_api_failed")
        return value
    def list(self,prefix,limit):
        result=self.json(self.objects+"?"+urllib.parse.urlencode({"prefix":prefix,"per_page":limit}))
        return parse_list(result,limit)
    def exact(self,key):
        rows,more=self.list(key,2)
        check(all(r["key"].startswith(key) for r in rows),"exact_prefix_escape")
        hits=[r for r in rows if r["key"]==key]
        check(len(hits)<=1 and (hits or not more),"ambiguous_exact_read")
        return hits[0] if hits else None
    def digest(self,row):
        check(time.monotonic()<self.deadline,"hash_deadline")
        h=hashlib.sha256();n=0
        with self.request(self.objects+"/"+urllib.parse.quote(row["key"],safe="/")) as res:
            check(res.status==200 and res.headers.get("ETag","").strip('"')==row["etag"] and res.headers.get("Content-Encoding","identity")=="identity","stream_identity")
            for buf in iter(lambda:res.read(1024*1024),b""):
                n+=len(buf);check(n<=row["size"] and time.monotonic()<self.deadline,"stream_budget");h.update(buf)
        check(n==row["size"],"stream_size")
        return h.hexdigest()
    def delete(self,key):
        check(PAT.fullmatch(key) is not None and time.monotonic()<self.deadline,"delete_scope")
        # Cloudflare DELETE has no conditional semantics. Native stage UUID
        # identity + age + retained identical immutable final are the scope.
        with self.request(self.objects+"/"+urllib.parse.quote(key,safe="/"),"DELETE") as res:
            check(res.status in (200,204),"provider_delete_status")
            body=res.read(65537)
            if body:check(len(body)<=65536 and json.loads(body).get("success") is True,"provider_delete_receipt")
def self_test():
    now=dt.datetime.now(dt.timezone.utc)
    old=(now-dt.timedelta(days=8)).isoformat(); young=now.isoformat()
    target="studio/previews/recABCDEFGHIJKLMN/jobs/job-20261201010101-12345678-"+("a"*32)+".mp4"
    token="12345678-1234-4123-8123-123456789012"
    key=PREFIX+target+"/"+token
    stage={"key":key,"size":100,"etag":"abcd-2","last_modified":old,"http_metadata":{"contentType":"video/mp4"},"custom_metadata":{"managedRenderTarget":target,"managedRenderStage":token}}
    final={**stage,"key":target,"etag":"bbbb","custom_metadata":{"uploadedBy":"chicagoshining-r2-upload","retainClass":"preview"}}
    class Fake:
        def __init__(self,rows,match=True):self.rows={r["key"]:r for r in rows};self.match=match;self.deleted=[]
        def list(self,p,l):return [r for r in self.rows.values() if r["key"].startswith(p)][:l],False
        def exact(self,k):return self.rows.get(k)
        def digest(self,r):return "same" if self.match or r["key"]==key else "different"
        def delete(self,k):assert k==key;self.deleted.append(k);del self.rows[k]
    for rows,match,n in [([stage,final],True,1),([stage,final],False,0),([stage],True,0),([{**stage,"last_modified":young},final],True,0),([{**stage,"custom_metadata":{}},final],True,0),([stage,{**final,"size":120}],True,0),([],True,0)]:
        fake=Fake(rows,match);summary=run(fake,now.timestamp(),lambda *a:None)
        assert summary["removed"]==n and len(fake.deleted)==n
        if final in rows:assert target in fake.rows
    assert parse_list({"result":[]},100)==([],False)
    assert parse_list({"result":[{}],"result_info":{"cursor":"next"}},100)[1]
    assert parse_list({"result":[{}],"result_info":{}},1)[1]
    assert not parse_list({"result":[{}],"result_info":{"is_truncated":False}},1)[1]
    print("7 staging retirement and 4 pagination fixtures passed")
def emit(kind,row):print("R2STAGE6124_"+kind+"="+json.dumps(row,separators=(",",":")),flush=True)
if __name__=="__main__":
    try:
        if sys.argv[1:]==["--self-test"]:self_test()
        else:
            check(not sys.argv[1:],"invalid_invocation");run(API(),time.time(),emit)
    except Exception as e:
        emit("ERROR",{"reason":str(e) if isinstance(e,RuntimeError) and re.fullmatch(r"[a-z_]+",str(e)) else type(e).__name__})
        sys.exit(1)
