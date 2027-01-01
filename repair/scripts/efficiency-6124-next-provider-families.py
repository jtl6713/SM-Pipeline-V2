"""One bounded provider metadata read of distinct delivery keys and remaining preview groups.
No object download, deletion, Supabase call, or declaration of eligibility."""
import collections,hashlib,importlib.util,json,re,sys,urllib.parse
PREFIX="studio/previews/"
DELIVERY="publish/platform-output-"
NESTED=re.compile(r"publish/platform-output-(\d+)/([A-Za-z0-9_-]{10,200})\.mp4")
SAFE_FAMILY=re.compile(r"(?:item\d+|(?:legacy|producer|render|output|platform-output|job|preview|video)(?:[-_][a-z]{1,24})?|story-voiceover|branding)")
def require(ok,why):
    if not ok:raise RuntimeError(why)
def sha(s):return hashlib.sha256(s.encode()).hexdigest()
def page(api,prefix,limit,**extra):
    data=api.json(api.objects+"?"+urllib.parse.urlencode({"prefix":prefix,"per_page":limit,**extra}))
    rows=data.get("result");info=data.get("result_info") or {};groups=info.get("delimited") or []
    require(isinstance(rows,list) and len(rows)<=limit and len({x["key"] for x in rows})==len(rows) and all(x["key"].startswith(prefix) for x in rows),"row_scope")
    require(isinstance(groups,list) and len(groups)<=limit and len(set(groups))==len(groups) and all(isinstance(x,str) and x.startswith(prefix) and x.endswith("/") for x in groups),"group_scope")
    return rows,groups,info
def discover(api):
    # Group-only lookup: skip earlier completed lower-case hex and rec owner
    # namespaces by start boundaries; do not enumerate their object contents.
    windows=[]
    for boundary in ("9~","f~","rec~"):
        rows,groups,info=page(api,PREFIX,100,delimiter="/",start_after=PREFIX+boundary)
        counts=collections.Counter();semantic=set()
        for x in groups:
            token=x[len(PREFIX):-1]
            if re.fullmatch(r"rec[A-Za-z0-9]{14}",token):kind="ordinary_owner_group_skipped"
            elif re.fullmatch(r"[a-f0-9-]{36}",token):kind="uuid_owner_group_skipped"
            elif SAFE_FAMILY.fullmatch(token):kind="named_family";semantic.add(token)
            else:kind="other_group"
            counts[kind]+=1
        # Flat keys are metadata only; avoid reporting object names or IDs.
        flat=[r for r in rows if "/" not in r["key"][len(PREFIX):]]
        windows.append({"boundary":boundary,"groups":dict(counts),"semantic_families":sorted(semantic),"flat_objects":len(flat),"flat_bytes":sum(r.get("size",0) for r in flat),"truncated":bool(info.get("cursor") or info.get("is_truncated"))})
    # Exact publish producer prefix, separate from rec and UUID previews.
    seen=set();delivery=[];cursor=None;pages=0
    for _ in range(3):
        rows,groups,info=page(api,DELIVERY,1000,**({"cursor":cursor} if cursor else {}))
        require(not groups and not (seen&{r["key"] for r in rows}),"delivery_overlap")
        seen.update(r["key"] for r in rows);delivery+=rows;pages+=1
        next_cursor=info.get("cursor")
        if not next_cursor:
            complete=info.get("is_truncated") is not True and (info.get("is_truncated") is False or len(rows)<1000);break
        require(isinstance(next_cursor,str) and next_cursor!=cursor,"cursor")
        cursor=next_cursor
    else:complete=False
    shortlist=[];owners=set()
    for r in sorted(delivery,key=lambda r:(-r.get("size",0),r["key"])):
        m=NESTED.fullmatch(r["key"])
        if not m or not isinstance(r.get("size"),int) or r["size"]<=0 or not r.get("etag") or not r.get("last_modified"):continue
        owner=int(m[1])
        if owner in owners or len(owners)>=25:continue
        owners.add(owner);shortlist.append({"output_number":owner,"key_sha256":sha(r["key"]),"drive_id_sha256":sha(m[2]),"bytes":r["size"]})
    return {"preview_group_windows":windows,"delivery_pages":pages,"delivery_objects":len(delivery),"delivery_bytes":sum(r.get("size",0) for r in delivery),"delivery_complete":complete,"shortlist":shortlist,"supabase_calls":0,"removed":0,"eligible":False}
def self_test():
    class Fake:
        objects="https://fixture/objects"
        def json(self,url):
            p=urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)
            if p["prefix"]==[PREFIX]:return {"result":[],"result_info":{"delimited":[PREFIX+"item4/"],"is_truncated":False}}
            return {"result":[{"key":DELIVERY+"123/ABCDEFGHIJKLM.mp4","size":20,"etag":"abc","last_modified":"2026-12-01"}],"result_info":{"is_truncated":False}}
    x=discover(Fake());assert x["delivery_objects"]==1 and x["shortlist"][0]["output_number"]==123 and x["removed"]==0 and x["eligible"] is False
    print("provider family fixtures passed")
def main():
    if sys.argv[1:]==["--self-test"]:self_test();return
    require(len(sys.argv)==2,"provider_source")
    spec=importlib.util.spec_from_file_location("provider",sys.argv[1]);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
    print("EFFICIENCY6124_NEXT_PROVIDER="+json.dumps(discover(m.API()),separators=(",",":")),flush=True)
if __name__=="__main__":main()
