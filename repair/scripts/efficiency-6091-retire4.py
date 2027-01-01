"""#6091 one-time exact owner-approved retirement. Uses prior #3498 protected Ops path.
No scans, renderer calls, permanent deletion, or replay. Canonical fence and provider receipts.
"""
import json,os,sys,hashlib,datetime
from pathlib import Path
PAIRS=json.loads("[{\"id\":\"1q92eTd9b9_eiickEJgsArjmiPE98cUYn\",\"survivor\":\"1RhyO6sh0wb_yLJqHQDjRRiy7nTpIQhbo\",\"bytes\":764149732,\"sha256\":\"92c76284b4896630deb60ed913f9a1dbb7a7827b6612ce85fe2d805cd13101b7\",\"md5\":\"edc3c04c4d814856507bf570480ea53a\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-31T14:37:18.880Z\",\"survivor_modified\":\"2026-10-31T14:34:46.195Z\"},{\"id\":\"19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE\",\"survivor\":\"1-RZ56hWfbhqj5glEcaqj6wUp2p-SlHD9\",\"bytes\":612436827,\"sha256\":\"6aa3646ae7d0b20d72f9b317a4bc54dd3861b35407c934df289ed7935981060b\",\"md5\":\"5ef4baeb2a25f8efec2577f6cad01a6e\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-18T21:39:58.552Z\",\"survivor_modified\":\"2026-10-18T21:39:20.611Z\"},{\"id\":\"15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3\",\"survivor\":\"1lteXbbRJreoR4j7GoWdFQYA_db7H7yyG\",\"bytes\":423745093,\"sha256\":\"8e4c102affe635c8fbe680b98694c611f5644a28665291cdfb88dea279638936\",\"md5\":\"46eaafbd6f8700c0c3c9250fcd81ad7e\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-13T02:38:23.521Z\",\"survivor_modified\":\"2026-10-13T02:37:12.370Z\"},{\"id\":\"1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9\",\"survivor\":\"1RrhOIhzpmvPOz7aGX9Hse-APyNIBUNqJ\",\"bytes\":712335425,\"sha256\":\"cbe997690366756c1e40aeb681a366f308122cc3f750a0f192b05e4ad3768c89\",\"md5\":\"0720e302c26d24f75e65d42a1f365e25\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-11-01T20:56:01.259Z\",\"survivor_modified\":\"2026-11-01T20:52:07.300Z\"}]")
COUNT=4
TOTAL=2512667077
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
def emit(kind,value):
    print("RETIRE6091_FOUR_"+kind+"="+json.dumps(value,separators=(",",":")),flush=True)
def require(ok,reason):
    if not ok: raise RuntimeError(reason)
def check_manifest():
    ids={p["id"] for p in PAIRS}
    require(len(PAIRS)==len(ids)==COUNT and sum(p["bytes"] for p in PAIRS)==TOTAL,"manifest_size")
    require(not ids & {p["survivor"] for p in PAIRS},"survivor_overlap")
    require(all(len(p["sha256"])==64 and len(p["md5"])==32 and p["parent"]=="1l5VyNuNiePjIa1HETfGJhVfit2zr3plY" for p in PAIRS),"manifest_identity")
def matches(x,p,survivor=False,trashed=False,check_modified=True):
    return x.get("id")==p["survivor" if survivor else "id"] and x.get("parents")==[p["parent"]] and x.get("trashed") is trashed and x.get("mimeType")==p["mime"] and str(x.get("size"))==str(p["bytes"]) and x.get("sha256Checksum")==p["sha256"] and x.get("md5Checksum")==p["md5"] and x.get("shared") is False and (trashed or not check_modified or x.get("modifiedTime")==p["survivor_modified" if survivor else "modified"]) and (survivor or trashed or x.get("capabilities",{}).get("canTrash") is True)
def meta(drive,fid):
    r=drive.get("https://www.googleapis.com/drive/v3/files/"+fid,params={"fields":"id,mimeType,size,md5Checksum,sha256Checksum,modifiedTime,parents,trashed,capabilities(canTrash),shared,version","supportsAllDrives":"true"},timeout=20,allow_redirects=False)
    require(r.status_code==200,"provider_metadata_unavailable")
    x=r.json(); require(x.get("id")==fid,"provider_identity")
    return x,r.headers.get("ETag")
def rpc(db,p,action,state):
    r=db.post(PROJECT+"/rest/v1/rpc/efficiency_6091_retire25",json={"p_id":p["id"],"p_action":action},timeout=10,allow_redirects=False)
    require(r.status_code==200,"canonical_"+action+"_unverified")
    x=r.json()
    require(x.get("id")==p["id"] and x.get("state")==state and x.get("survivor")==p["survivor"] and x.get("bytes")==p["bytes"] and x.get("sha256")==p["sha256"],"canonical_receipt_mismatch")
def append(log,kind,**data):
    log.write(json.dumps({"event":kind,"at":datetime.datetime.now(datetime.timezone.utc).isoformat(),**data},separators=(",",":"))+"\n");log.flush();os.fsync(log.fileno())
def patch(drive,fid,trashed,etag):
    # The exact historical #3498 process is compare/readback/recoverable; Drive v3
    # does not expose an ETag for these files. Never send a permanent delete.
    headers={"If-Match":etag} if etag else {}
    return drive.patch("https://www.googleapis.com/drive/v3/files/"+fid,params={"supportsAllDrives":"true","fields":"id,trashed"},json={"trashed":trashed},headers=headers,timeout=25,allow_redirects=False)
def retire(db,drive,p,log):
    # Read both exact objects while still accessible. Never run a broad provider or DB scan.
    c,etag=meta(drive,p["id"]);k,_=meta(drive,p["survivor"])
    require(matches(c,p) and matches(k,p,True),"provider_preflight_changed")
    # Exact approved historical exception: same provider identity/modifiedTime
    # and readback protocol used by completed #3498, with a new canonical fence.
    # ETag used if available; no claim of atomic provider conditional semantics.
    first_version=c.get("version");keep_version=k.get("version")
    rpc(db,p,"claim","claimed")
    append(log,"claim",file_id=p["id"],survivor=p["survivor"])
    c,etag=meta(drive,p["id"]);k,_=meta(drive,p["survivor"])
    if not (matches(c,p) and matches(k,p,True) and c.get("version")==first_version and k.get("version")==keep_version):
        rpc(db,p,"restored","restored");raise RuntimeError("provider_changed_after_claim")
    rpc(db,p,"intent","intent")
    append(log,"intent",file_id=p["id"],candidate_version=c.get("version"),survivor_version=k.get("version"),conditional=bool(etag))
    provider_verified=False
    try:
        r=patch(drive,p["id"],True,etag)
        require(r.status_code==200 and r.json().get("id")==p["id"] and r.json().get("trashed") is True,"provider_mutation_unverified")
        actual,_=meta(drive,p["id"]);keep,_=meta(drive,p["survivor"])
        require(matches(actual,p,trashed=True) and matches(keep,p,True) and keep.get("version")==k["version"],"provider_readback_unverified")
        provider_verified=True
        rpc(db,p,"verified","trashed")
        append(log,"verified",file_id=p["id"],survivor=p["survivor"],bytes=p["bytes"],version=actual.get("version"))
        emit("FILE",{"id":p["id"],"survivor":p["survivor"],"bytes":p["bytes"],"trashed":True,"catalog_tombstone":True})
    except Exception:
        # If the final DB receipt may already have committed, do not restore or
        # replay; independently reconcile. Otherwise only restore the exact
        # unchanged object if provider readback proves that a trash happened.
        if not provider_verified:
            try:
                actual,restore_tag=meta(drive,p["id"])
                if actual.get("trashed") is True:
                    require(matches(actual,p,trashed=True),"rollback_identity_changed")
                    rr=patch(drive,p["id"],False,restore_tag)
                    require(rr.status_code==200 and rr.json().get("id")==p["id"] and rr.json().get("trashed") is False,"restore_response_unverified")
                restored,_=meta(drive,p["id"])
                require(matches(restored,p,check_modified=False),"restore_readback_unverified")
                rpc(db,p,"restored","restored")
                append(log,"rollback_verified",file_id=p["id"])
            except Exception:
                append(log,"ambiguous",file_id=p["id"])
                try:rpc(db,p,"ambiguous","ambiguous")
                except Exception:pass
        else:
            append(log,"ambiguous",file_id=p["id"])
        raise
def main():
    import requests
    from dotenv import dotenv_values
    check_manifest()
    env=dotenv_values(Path.cwd()/"Services"/"pipeline-runner"/"service"/".env")
    require(str(env.get("SUPABASE_URL") or "").rstrip("/")==PROJECT,"wrong_project")
    key=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    creds={k:str(env.get(k) or "").strip() for k in ("GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET","GOOGLE_REFRESH_TOKEN")}
    require(bool(key) and all(creds.values()),"missing_auth")
    dest=Path.cwd()/"Deployment Logs"/"Asset Purge Review"
    require(dest.is_dir(),"journal_folder_unavailable")
    previous=dest/"drive-6091-retire25-v2.jsonl"
    # The previous 25 are complete and must not be replayed.
    require(previous.is_file(),"prior_25_journal_missing")
    old=[json.loads(line) for line in previous.read_text(encoding="utf-8").splitlines()]
    require(old and old[-1].get("event")=="verified_complete" and old[-1].get("count")==25 and old[-1].get("bytes")==10170277639,"prior_25_not_verified")
    journal=dest/"drive-6091-retire4-v1.jsonl"
    # One new run only; ambiguous or prior completed journal must never replay.
    with journal.open("x",encoding="utf-8") as log,requests.Session() as db,requests.Session() as drive:
        append(log,"owner_approved_intent",count=COUNT,bytes=TOTAL)
        db.trust_env=False;drive.trust_env=False
        db.headers.update({"apikey":key,"Authorization":"Bearer "+key})
        r=drive.post("https://oauth2.googleapis.com/token",data={"client_id":creds["GOOGLE_CLIENT_ID"],"client_secret":creds["GOOGLE_CLIENT_SECRET"],"refresh_token":creds["GOOGLE_REFRESH_TOKEN"],"grant_type":"refresh_token"},timeout=30,allow_redirects=False)
        require(r.status_code==200,"oauth_unavailable")
        token=r.json().get("access_token");require(isinstance(token,str) and bool(token),"oauth_unavailable")
        drive.headers.update({"Authorization":"Bearer "+token})
        for p in PAIRS:retire(db,drive,p,log)
        append(log,"verified_complete",count=COUNT,bytes=TOTAL)
        emit("PASS",{"trashed":COUNT,"bytes":TOTAL,"permanent_deleted":0,"survivors_verified":COUNT,"catalog_tombstones":COUNT})
def self_test():
    check_manifest()
    p=PAIRS[0];x={"id":p["id"],"parents":[p["parent"]],"trashed":False,"mimeType":p["mime"],"size":str(p["bytes"]),"sha256Checksum":p["sha256"],"md5Checksum":p["md5"],"shared":False,"modifiedTime":p["modified"],"capabilities":{"canTrash":True}}
    assert matches(x,p) and not matches({**x,"shared":True},p) and not matches({**x,"sha256Checksum":"bad"},p) and not matches({**x,"trashed":True},p)
    assert matches({**x,"trashed":True},p,trashed=True)
    class FixtureDrive:
        def patch(self,url,**kwargs):
            assert kwargs["json"]=={"trashed":True}
            assert kwargs["headers"] in ({},{"If-Match":"fixture"})
            return kwargs
    assert patch(FixtureDrive(),p["id"],True,None)["headers"]=={}
    assert patch(FixtureDrive(),p["id"],True,"fixture")["headers"]=={"If-Match":"fixture"}
    assert not matches({**x,"modifiedTime":"changed"},p)
    print("6091 exact provider fixtures passed")
if __name__=="__main__":
    try:
        if sys.argv[1:]==["--self-test"]:self_test()
        else:
            require(len(sys.argv)==1,"unexpected_argument")
            main()
    except Exception as e:
        emit("ERROR",{"reason":str(e) if isinstance(e,RuntimeError) else type(e).__name__})
        raise SystemExit(1)
