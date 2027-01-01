"""#6091 one-time exact owner-approved retirement. Uses prior #3498 protected Ops path.
No scans, renderer calls, permanent deletion, or replay. Canonical fence and provider receipts.
"""
import json,os,sys,hashlib,datetime
from pathlib import Path
PAIRS=json.loads("[{\"id\":\"1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ\",\"survivor\":\"1RhyO6sh0wb_yLJqHQDjRRiy7nTpIQhbo\",\"bytes\":764149732,\"sha256\":\"92c76284b4896630deb60ed913f9a1dbb7a7827b6612ce85fe2d805cd13101b7\",\"md5\":\"edc3c04c4d814856507bf570480ea53a\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-31T14:35:00.338Z\",\"survivor_modified\":\"2026-10-31T14:34:46.195Z\"},{\"id\":\"1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-\",\"survivor\":\"1RhyO6sh0wb_yLJqHQDjRRiy7nTpIQhbo\",\"bytes\":764149732,\"sha256\":\"92c76284b4896630deb60ed913f9a1dbb7a7827b6612ce85fe2d805cd13101b7\",\"md5\":\"edc3c04c4d814856507bf570480ea53a\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-31T14:35:58.516Z\",\"survivor_modified\":\"2026-10-31T14:34:46.195Z\"},{\"id\":\"1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB\",\"survivor\":\"1RhyO6sh0wb_yLJqHQDjRRiy7nTpIQhbo\",\"bytes\":764149732,\"sha256\":\"92c76284b4896630deb60ed913f9a1dbb7a7827b6612ce85fe2d805cd13101b7\",\"md5\":\"edc3c04c4d814856507bf570480ea53a\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-31T14:37:15.681Z\",\"survivor_modified\":\"2026-10-31T14:34:46.195Z\"},{\"id\":\"1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe\",\"survivor\":\"1RhyO6sh0wb_yLJqHQDjRRiy7nTpIQhbo\",\"bytes\":764149732,\"sha256\":\"92c76284b4896630deb60ed913f9a1dbb7a7827b6612ce85fe2d805cd13101b7\",\"md5\":\"edc3c04c4d814856507bf570480ea53a\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-31T14:35:51.342Z\",\"survivor_modified\":\"2026-10-31T14:34:46.195Z\"},{\"id\":\"1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2\",\"survivor\":\"1-RZ56hWfbhqj5glEcaqj6wUp2p-SlHD9\",\"bytes\":612436827,\"sha256\":\"6aa3646ae7d0b20d72f9b317a4bc54dd3861b35407c934df289ed7935981060b\",\"md5\":\"5ef4baeb2a25f8efec2577f6cad01a6e\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-18T21:39:31.773Z\",\"survivor_modified\":\"2026-10-18T21:39:20.611Z\"},{\"id\":\"1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL\",\"survivor\":\"1-RZ56hWfbhqj5glEcaqj6wUp2p-SlHD9\",\"bytes\":612436827,\"sha256\":\"6aa3646ae7d0b20d72f9b317a4bc54dd3861b35407c934df289ed7935981060b\",\"md5\":\"5ef4baeb2a25f8efec2577f6cad01a6e\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-18T21:40:19.775Z\",\"survivor_modified\":\"2026-10-18T21:39:20.611Z\"},{\"id\":\"1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F\",\"survivor\":\"1-RZ56hWfbhqj5glEcaqj6wUp2p-SlHD9\",\"bytes\":612436827,\"sha256\":\"6aa3646ae7d0b20d72f9b317a4bc54dd3861b35407c934df289ed7935981060b\",\"md5\":\"5ef4baeb2a25f8efec2577f6cad01a6e\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-18T21:40:06.978Z\",\"survivor_modified\":\"2026-10-18T21:39:20.611Z\"},{\"id\":\"18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk\",\"survivor\":\"1-RZ56hWfbhqj5glEcaqj6wUp2p-SlHD9\",\"bytes\":612436827,\"sha256\":\"6aa3646ae7d0b20d72f9b317a4bc54dd3861b35407c934df289ed7935981060b\",\"md5\":\"5ef4baeb2a25f8efec2577f6cad01a6e\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-18T21:40:51.123Z\",\"survivor_modified\":\"2026-10-18T21:39:20.611Z\"},{\"id\":\"1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go\",\"survivor\":\"1lteXbbRJreoR4j7GoWdFQYA_db7H7yyG\",\"bytes\":423745093,\"sha256\":\"8e4c102affe635c8fbe680b98694c611f5644a28665291cdfb88dea279638936\",\"md5\":\"46eaafbd6f8700c0c3c9250fcd81ad7e\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-13T02:41:10.855Z\",\"survivor_modified\":\"2026-10-13T02:37:12.370Z\"},{\"id\":\"1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD\",\"survivor\":\"1lteXbbRJreoR4j7GoWdFQYA_db7H7yyG\",\"bytes\":423745093,\"sha256\":\"8e4c102affe635c8fbe680b98694c611f5644a28665291cdfb88dea279638936\",\"md5\":\"46eaafbd6f8700c0c3c9250fcd81ad7e\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-13T02:40:52.798Z\",\"survivor_modified\":\"2026-10-13T02:37:12.370Z\"},{\"id\":\"1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B\",\"survivor\":\"1fRI-1_-_XGzREhWCeFEdt5E2OzLOgn3v\",\"bytes\":335352927,\"sha256\":\"33393ca7aac26945741e5e3115485b079757c8c813a87fe300e5ea32386deb66\",\"md5\":\"2f084e745146717ca326a86600d2d6ef\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-11T04:10:45.486Z\",\"survivor_modified\":\"2026-10-11T04:09:05.533Z\"},{\"id\":\"1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7\",\"survivor\":\"1fRI-1_-_XGzREhWCeFEdt5E2OzLOgn3v\",\"bytes\":335352927,\"sha256\":\"33393ca7aac26945741e5e3115485b079757c8c813a87fe300e5ea32386deb66\",\"md5\":\"2f084e745146717ca326a86600d2d6ef\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-11T04:09:25.133Z\",\"survivor_modified\":\"2026-10-11T04:09:05.533Z\"},{\"id\":\"1BveoHphClxPivwhG9Gom4p5oK4WpDlGs\",\"survivor\":\"1fRI-1_-_XGzREhWCeFEdt5E2OzLOgn3v\",\"bytes\":335352927,\"sha256\":\"33393ca7aac26945741e5e3115485b079757c8c813a87fe300e5ea32386deb66\",\"md5\":\"2f084e745146717ca326a86600d2d6ef\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-11T04:10:29.290Z\",\"survivor_modified\":\"2026-10-11T04:09:05.533Z\"},{\"id\":\"1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5\",\"survivor\":\"1fRI-1_-_XGzREhWCeFEdt5E2OzLOgn3v\",\"bytes\":335352927,\"sha256\":\"33393ca7aac26945741e5e3115485b079757c8c813a87fe300e5ea32386deb66\",\"md5\":\"2f084e745146717ca326a86600d2d6ef\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-11T04:09:50.093Z\",\"survivor_modified\":\"2026-10-11T04:09:05.533Z\"},{\"id\":\"1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h\",\"survivor\":\"1fRI-1_-_XGzREhWCeFEdt5E2OzLOgn3v\",\"bytes\":335352927,\"sha256\":\"33393ca7aac26945741e5e3115485b079757c8c813a87fe300e5ea32386deb66\",\"md5\":\"2f084e745146717ca326a86600d2d6ef\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-11T04:10:05.741Z\",\"survivor_modified\":\"2026-10-11T04:09:05.533Z\"},{\"id\":\"1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J\",\"survivor\":\"1wqLcTF0kpjPCuBCkIgKspseq4vpMa9v-\",\"bytes\":259218601,\"sha256\":\"62fdcd02cf2c2594642c6734cf982ef74c2b199459e0ec222015b57e73062eb1\",\"md5\":\"5ded7437508f9f218d45713e9b66c67e\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-11T05:39:43.058Z\",\"survivor_modified\":\"2026-10-11T05:38:27.324Z\"},{\"id\":\"1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO\",\"survivor\":\"1wqLcTF0kpjPCuBCkIgKspseq4vpMa9v-\",\"bytes\":259218601,\"sha256\":\"62fdcd02cf2c2594642c6734cf982ef74c2b199459e0ec222015b57e73062eb1\",\"md5\":\"5ded7437508f9f218d45713e9b66c67e\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-11T05:40:06.089Z\",\"survivor_modified\":\"2026-10-11T05:38:27.324Z\"},{\"id\":\"1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt\",\"survivor\":\"1wqLcTF0kpjPCuBCkIgKspseq4vpMa9v-\",\"bytes\":259218601,\"sha256\":\"62fdcd02cf2c2594642c6734cf982ef74c2b199459e0ec222015b57e73062eb1\",\"md5\":\"5ded7437508f9f218d45713e9b66c67e\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-11T05:40:37.902Z\",\"survivor_modified\":\"2026-10-11T05:38:27.324Z\"},{\"id\":\"1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP\",\"survivor\":\"1w5uGtOAkVvLvyMiFyTcynvgdAuwlJNRh\",\"bytes\":194574397,\"sha256\":\"ef633488bb991e8d8a077b499be79428b22b9d0df0648c0cbd516034fb9527ea\",\"md5\":\"4667782ead94349546ee9553d5cb2b1b\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-10T20:46:44.769Z\",\"survivor_modified\":\"2026-10-10T20:45:26.960Z\"},{\"id\":\"1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg\",\"survivor\":\"1w5uGtOAkVvLvyMiFyTcynvgdAuwlJNRh\",\"bytes\":194574397,\"sha256\":\"ef633488bb991e8d8a077b499be79428b22b9d0df0648c0cbd516034fb9527ea\",\"md5\":\"4667782ead94349546ee9553d5cb2b1b\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-10T21:59:05.933Z\",\"survivor_modified\":\"2026-10-10T20:45:26.960Z\"},{\"id\":\"1tizhzQnWoJqjYEXPgHYW_txwN2foAc56\",\"survivor\":\"1w5uGtOAkVvLvyMiFyTcynvgdAuwlJNRh\",\"bytes\":194574397,\"sha256\":\"ef633488bb991e8d8a077b499be79428b22b9d0df0648c0cbd516034fb9527ea\",\"md5\":\"4667782ead94349546ee9553d5cb2b1b\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-10T21:27:22.694Z\",\"survivor_modified\":\"2026-10-10T20:45:26.960Z\"},{\"id\":\"1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV\",\"survivor\":\"1w5uGtOAkVvLvyMiFyTcynvgdAuwlJNRh\",\"bytes\":194574397,\"sha256\":\"ef633488bb991e8d8a077b499be79428b22b9d0df0648c0cbd516034fb9527ea\",\"md5\":\"4667782ead94349546ee9553d5cb2b1b\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-10T21:58:58.874Z\",\"survivor_modified\":\"2026-10-10T20:45:26.960Z\"},{\"id\":\"1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d\",\"survivor\":\"1w5uGtOAkVvLvyMiFyTcynvgdAuwlJNRh\",\"bytes\":194574397,\"sha256\":\"ef633488bb991e8d8a077b499be79428b22b9d0df0648c0cbd516034fb9527ea\",\"md5\":\"4667782ead94349546ee9553d5cb2b1b\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-10T21:25:56.255Z\",\"survivor_modified\":\"2026-10-10T20:45:26.960Z\"},{\"id\":\"1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8\",\"survivor\":\"1w5uGtOAkVvLvyMiFyTcynvgdAuwlJNRh\",\"bytes\":194574397,\"sha256\":\"ef633488bb991e8d8a077b499be79428b22b9d0df0648c0cbd516034fb9527ea\",\"md5\":\"4667782ead94349546ee9553d5cb2b1b\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-10T21:26:11.379Z\",\"survivor_modified\":\"2026-10-10T20:45:26.960Z\"},{\"id\":\"1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku\",\"survivor\":\"1w5uGtOAkVvLvyMiFyTcynvgdAuwlJNRh\",\"bytes\":194574397,\"sha256\":\"ef633488bb991e8d8a077b499be79428b22b9d0df0648c0cbd516034fb9527ea\",\"md5\":\"4667782ead94349546ee9553d5cb2b1b\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-10T21:59:00.761Z\",\"survivor_modified\":\"2026-10-10T20:45:26.960Z\"}]")
COUNT=25
TOTAL=10170277639
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
def emit(kind,value):
    print("RETIRE6091_"+kind+"="+json.dumps(value,separators=(",",":")),flush=True)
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
    previous=dest/"drive-6091-retire25-v1.jsonl"
    # Prior protected run stopped on provider_revision_or_etag_unavailable
    # BEFORE any claim or per-file intent. Verify exact journal before starting.
    require(previous.is_file(),"previous_preflight_journal_missing")
    old=[json.loads(line) for line in previous.read_text(encoding="utf-8").splitlines()]
    require(len(old)==1 and old[0].get("event")=="owner_approved_intent" and old[0].get("count")==COUNT and old[0].get("bytes")==TOTAL,"previous_intent_requires_reconciliation")
    journal=dest/"drive-6091-retire25-v2.jsonl"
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
