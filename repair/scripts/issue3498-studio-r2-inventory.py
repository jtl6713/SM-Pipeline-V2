"""GET-only inventory of exact deployed Studio R2 binding. No diagnostic Worker,
no credential changes, no object mutation. Authorization failure is terminal.
"""
import collections
import datetime as dt
import json
import os
import re
import sys
import time
from urllib.parse import urlencode
from urllib.request import Request,build_opener,HTTPRedirectHandler
from urllib.error import HTTPError

def emit(kind,row):
    print("STUDIOR2_3498_"+kind+"="+json.dumps(row,separators=(",",":")),flush=True)

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None

def role(key):
    for prefix,name in (("studio/previews/branding/","branding_protected"),("studio/previews/item4/","item4_protected"),("studio/previews/story-voiceover/","story_voiceover_protected"),("studio/previews/","preview_protected"),("publish/","publish_protected"),("studio/recovery/","recovery_protected"),("studio/","studio_other_unknown")):
        if key.startswith(prefix):return name
    return "unknown_protected"

def age(value,now):
    try:
        parsed=dt.datetime.fromisoformat(value.replace("Z","+00:00"))
        days=(now-parsed).total_seconds()/86400
        return "unknown" if days<0 else "under_2d" if days<2 else "2_to_7d" if days<7 else "7_to_30d" if days<30 else "30d_plus"
    except (ValueError,TypeError,AttributeError):return "unknown"

def census(read,bucket,clock=time.monotonic,now=None):
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,62}[a-z0-9]",bucket):raise RuntimeError("binding_unverified")
    result={"status":"partial","pages":0,"objects":0,"bytes":0,"unknown_sizes":0,"duplicate_keys":0,
            "by_role":{},"by_age":{},"deletion_candidates":0,"reclaimable_bytes_verified":0}
    seen=set();cursors=set();cursor=""
    groups={k:collections.defaultdict(lambda:[0,0]) for k in ("role","age")}
    deadline=clock()+300
    now=now or dt.datetime.now(dt.timezone.utc)
    for _ in range(500):
        if clock()>deadline:
            result["reason"]="bounded_runtime";break
        q={"per_page":500}
        if cursor:q["cursor"]=cursor
        code,d=read("/r2/buckets/"+bucket+"/objects?"+urlencode(q))
        if code!=200 or not isinstance(d,dict) or d.get("success") is not True:
            result["reason"]="provider_http_"+str(code);break
        rows=d.get("result");info=d.get("result_info")
        # A null result is only accepted with explicit provider end-of-list
        # evidence. Missing continuation information must remain partial.
        if rows is None and "result" in d and isinstance(info,dict) and info.get("is_truncated") is False and not info.get("cursor"):
            rows=[]
        terminal_probe = info is None and isinstance(rows,list) and 0<len(rows)<500
        if not isinstance(rows,list) or len(rows)>500 or (not isinstance(info,dict) and not terminal_probe):
            result["reason"]="response_unverified"
            result["response_shape"]={"result_present":"result" in d,"result_type":type(rows).__name__,
                "result_count":len(rows) if isinstance(rows,list) else None,
                "result_info_type":type(info).__name__,
                "truncated":info.get("is_truncated") if isinstance(info,dict) and type(info.get("is_truncated")) is bool else None,
                "cursor_present":bool(info.get("cursor")) if isinstance(info,dict) else False}
            break
        result["pages"]+=1
        for row in rows:
            if not isinstance(row,dict):raise RuntimeError("invalid_object")
            key=row.get("key")
            if not isinstance(key,str) or not key:raise RuntimeError("invalid_key")
            if key in seen:
                result["duplicate_keys"]+=1;continue
            seen.add(key)
            size=row.get("size")
            if type(size) is not int or size<0:
                result["unknown_sizes"]+=1;size=0
            result["objects"]+=1;result["bytes"]+=size
            for dimension,value in (("role",role(key)),("age",age(row.get("last_modified"),now))):
                groups[dimension][value][0]+=1;groups[dimension][value][1]+=size
        if terminal_probe:
            # Cloudflare documents result_info as optional and start_after as
            # lexicographic continuation. Confirm no successor independently.
            last_key=rows[-1]["key"]
            if last_key!=max(seen):
                result["reason"]="terminal_key_order_unverified";break
            probe_code,probe=read("/r2/buckets/"+bucket+"/objects?"+urlencode({"per_page":1,"start_after":last_key}))
            pi=probe.get("result_info") if isinstance(probe,dict) else None
            pr=probe.get("result") if isinstance(probe,dict) else None
            if probe_code!=200 or not isinstance(probe,dict) or probe.get("success") is not True or pr!=[] or (pi is not None and (not isinstance(pi,dict) or pi.get("is_truncated") is True or pi.get("cursor"))):
                result["reason"]="terminal_successor_unverified";break
            result["terminal_probe_empty"]=True
            result["status"]="complete_pagination" if not result["duplicate_keys"] and not result["unknown_sizes"] else "partial_unverified";break
        if info.get("is_truncated") is False:
            result["status"]="complete_pagination" if not result["duplicate_keys"] and not result["unknown_sizes"] else "partial_unverified";break
        cursor=info.get("cursor")
        if info.get("is_truncated") is not True or not isinstance(cursor,str) or not cursor or len(cursor)>8192 or cursor in cursors:
            result["reason"]="continuation_unverified";break
        cursors.add(cursor)
    else:result["reason"]="page_cap"
    for k,v in groups.items():result["by_"+k]=dict(v)
    return result

def main():
    account=os.environ["CLOUDFLARE_ACCOUNT_ID"]
    token=os.environ.get("CLOUDFLARE_API_TOKEN","")
    audit_token=os.environ.get("CLOUDFLARE_R2_AUDIT_TOKEN","")
    if not re.fullmatch(r"[a-fA-F0-9]{32}",account) or not token:raise RuntimeError("binding_credential_unavailable")
    if not audit_token:raise RuntimeError("separate_r2_read_credential_unavailable")
    if audit_token==token:raise RuntimeError("separate_r2_read_credential_required")
    base="https://api.cloudflare.com/client/v4/accounts/"+account
    opener=build_opener(NoRedirect())
    def read(path):
        if path=="/workers/scripts/chicagoshining-studio-api/settings":credential=token
        elif re.fullmatch(r"/r2/buckets/[a-z0-9][a-z0-9-]{1,62}[a-z0-9]/objects\?.+",path):credential=audit_token
        else:raise RuntimeError("unexpected_read_scope")
        req=Request(base+path,method="GET",headers={"Authorization":"Bearer "+credential,"Accept":"application/json"})
        try:
            with opener.open(req,timeout=20) as response:
                raw=response.read(10_000_001)
                if len(raw)>10_000_000:raise RuntimeError("oversize")
                return response.status,json.loads(raw)
        except HTTPError as exc:return exc.code,{}
    code,d=read("/workers/scripts/chicagoshining-studio-api/settings")
    if code!=200 or d.get("success") is not True:raise RuntimeError("binding_http_"+str(code))
    matches=[x.get("bucket_name") for x in d.get("result",{}).get("bindings",[]) if x.get("name")=="STUDIO_MEDIA" and x.get("type")=="r2_bucket"]
    if len(matches)!=1 or not isinstance(matches[0],str):raise RuntimeError("binding_unverified")
    row=census(read,matches[0])
    emit("RESULT",row)
    if row["status"]!="complete_pagination":raise RuntimeError("direct_inventory_unverified")
    emit("PASS",{"read_only":True,"binding":"STUDIO_MEDIA","method":"cloudflare_rest_get","objects":row["objects"],"bytes":row["bytes"],"deleted":0,"reclaimable_bytes_verified":0,"diagnostic_worker_created":False})

def self_test():
    bucket="fixture-bucket"
    def read(path):
        assert path.startswith("/r2/buckets/"+bucket+"/objects?")
        second="cursor=" in path
        return 200,{"success":True,"result":[{"key":"studio/previews/"+("b" if second else "a"),"size":7}],"result_info":{"is_truncated":not second,"cursor":"next" if not second else None}}
    result=census(read,bucket,clock=lambda:0)
    assert result["status"]=="complete_pagination" and result["objects"]==2 and result["bytes"]==14
    assert census(lambda path:(403,{}),bucket,clock=lambda:0)["reason"]=="provider_http_403"
    assert census(lambda path:(200,{"success":True,"result":[],"result_info":{}}),bucket,clock=lambda:0)["status"]=="partial"
    assert census(lambda path:(200,{"success":True,"result":[],"result_info":{"is_truncated":True,"cursor":"repeat"}}),bucket,clock=lambda:0)["reason"]=="continuation_unverified"
    terminal=census(lambda path:(200,{"success":True,"result":None,"result_info":{"is_truncated":False}}),bucket,clock=lambda:0)
    assert terminal["status"]=="complete_pagination" and terminal["objects"]==0
    ambiguous=census(lambda path:(200,{"success":True,"result":None}),bucket,clock=lambda:0)
    assert ambiguous["status"]=="partial" and ambiguous["response_shape"]["result_type"]=="NoneType"
    def short_page(path):
        if "start_after=" in path:
            return 200,{"success":True,"result":[]}
        return 200,{"success":True,"result":[{"key":"last","size":7}]}
    short=census(short_page,bucket,clock=lambda:0)
    assert short["status"]=="complete_pagination" and short["terminal_probe_empty"] and short["objects"]==1
    def successor(path):
        return 200,{"success":True,"result":[{"key":"next" if "start_after=" in path else "last","size":7}]}
    assert census(successor,bucket,clock=lambda:0)["reason"]=="terminal_successor_unverified"
    def denied(path):
        return (403,{}) if "start_after=" in path else short_page(path)
    assert census(denied,bucket,clock=lambda:0)["status"]=="partial"
    print("direct GET fixtures passed")

if __name__=="__main__":
    try:
        if sys.argv[1:]==["--self-test"]:self_test()
        else:main()
    except Exception as exc:
        detail=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z0-9_]{1,100}",str(exc)) else type(exc).__name__
        emit("ERROR",{"category":detail})
        raise SystemExit(1)
