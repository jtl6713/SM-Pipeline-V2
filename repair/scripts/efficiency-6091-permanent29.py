"""Owner-authorized permanent deletion of the exact #6091 cohort only."""
import datetime, json, os, sys
from pathlib import Path
PAIRS=json.loads("[{\"id\":\"1ukykH7_3QbIzR6PXSUjw2KuhyYJuPyBQ\",\"survivor\":\"1RhyO6sh0wb_yLJqHQDjRRiy7nTpIQhbo\",\"bytes\":764149732,\"sha256\":\"92c76284b4896630deb60ed913f9a1dbb7a7827b6612ce85fe2d805cd13101b7\",\"md5\":\"edc3c04c4d814856507bf570480ea53a\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-31T14:35:00.338Z\",\"survivor_modified\":\"2026-10-31T14:34:46.195Z\"},{\"id\":\"1s_66Z9y9LgWpA46R6jsHZAf5UCqYKU8-\",\"survivor\":\"1RhyO6sh0wb_yLJqHQDjRRiy7nTpIQhbo\",\"bytes\":764149732,\"sha256\":\"92c76284b4896630deb60ed913f9a1dbb7a7827b6612ce85fe2d805cd13101b7\",\"md5\":\"edc3c04c4d814856507bf570480ea53a\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-31T14:35:58.516Z\",\"survivor_modified\":\"2026-10-31T14:34:46.195Z\"},{\"id\":\"1mjrC-oMgnNPJVW_fHrLwZwrXDiMT7LAB\",\"survivor\":\"1RhyO6sh0wb_yLJqHQDjRRiy7nTpIQhbo\",\"bytes\":764149732,\"sha256\":\"92c76284b4896630deb60ed913f9a1dbb7a7827b6612ce85fe2d805cd13101b7\",\"md5\":\"edc3c04c4d814856507bf570480ea53a\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-31T14:37:15.681Z\",\"survivor_modified\":\"2026-10-31T14:34:46.195Z\"},{\"id\":\"1kvtTvnXrwtudNoouO8TmobddiMaGT3Xe\",\"survivor\":\"1RhyO6sh0wb_yLJqHQDjRRiy7nTpIQhbo\",\"bytes\":764149732,\"sha256\":\"92c76284b4896630deb60ed913f9a1dbb7a7827b6612ce85fe2d805cd13101b7\",\"md5\":\"edc3c04c4d814856507bf570480ea53a\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-31T14:35:51.342Z\",\"survivor_modified\":\"2026-10-31T14:34:46.195Z\"},{\"id\":\"1gtlNB4_xO326Cen2pRpHSsmPLgR8giC2\",\"survivor\":\"1-RZ56hWfbhqj5glEcaqj6wUp2p-SlHD9\",\"bytes\":612436827,\"sha256\":\"6aa3646ae7d0b20d72f9b317a4bc54dd3861b35407c934df289ed7935981060b\",\"md5\":\"5ef4baeb2a25f8efec2577f6cad01a6e\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-18T21:39:31.773Z\",\"survivor_modified\":\"2026-10-18T21:39:20.611Z\"},{\"id\":\"1c-YSZfwTlPRpqydV2FwEReyD_bQQl_jL\",\"survivor\":\"1-RZ56hWfbhqj5glEcaqj6wUp2p-SlHD9\",\"bytes\":612436827,\"sha256\":\"6aa3646ae7d0b20d72f9b317a4bc54dd3861b35407c934df289ed7935981060b\",\"md5\":\"5ef4baeb2a25f8efec2577f6cad01a6e\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-18T21:40:19.775Z\",\"survivor_modified\":\"2026-10-18T21:39:20.611Z\"},{\"id\":\"1ZYd1_9e5KX98aG4ecYfCk6pRrf_TgA9F\",\"survivor\":\"1-RZ56hWfbhqj5glEcaqj6wUp2p-SlHD9\",\"bytes\":612436827,\"sha256\":\"6aa3646ae7d0b20d72f9b317a4bc54dd3861b35407c934df289ed7935981060b\",\"md5\":\"5ef4baeb2a25f8efec2577f6cad01a6e\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-18T21:40:06.978Z\",\"survivor_modified\":\"2026-10-18T21:39:20.611Z\"},{\"id\":\"18g-UUUt4QpZE-1U2sEd2tqDQMAOm6Cdk\",\"survivor\":\"1-RZ56hWfbhqj5glEcaqj6wUp2p-SlHD9\",\"bytes\":612436827,\"sha256\":\"6aa3646ae7d0b20d72f9b317a4bc54dd3861b35407c934df289ed7935981060b\",\"md5\":\"5ef4baeb2a25f8efec2577f6cad01a6e\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-18T21:40:51.123Z\",\"survivor_modified\":\"2026-10-18T21:39:20.611Z\"},{\"id\":\"1bW1nBCgv2cM0-aA9xZyAj0GdpaSNA4go\",\"survivor\":\"1lteXbbRJreoR4j7GoWdFQYA_db7H7yyG\",\"bytes\":423745093,\"sha256\":\"8e4c102affe635c8fbe680b98694c611f5644a28665291cdfb88dea279638936\",\"md5\":\"46eaafbd6f8700c0c3c9250fcd81ad7e\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-13T02:41:10.855Z\",\"survivor_modified\":\"2026-10-13T02:37:12.370Z\"},{\"id\":\"1LFlrVs5N-A7hnlr5nS6vIWZYAf1D70VD\",\"survivor\":\"1lteXbbRJreoR4j7GoWdFQYA_db7H7yyG\",\"bytes\":423745093,\"sha256\":\"8e4c102affe635c8fbe680b98694c611f5644a28665291cdfb88dea279638936\",\"md5\":\"46eaafbd6f8700c0c3c9250fcd81ad7e\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-13T02:40:52.798Z\",\"survivor_modified\":\"2026-10-13T02:37:12.370Z\"},{\"id\":\"1lopf-Xs6xRUwI8r-RAbb0m8Y_f3A3l1B\",\"survivor\":\"1fRI-1_-_XGzREhWCeFEdt5E2OzLOgn3v\",\"bytes\":335352927,\"sha256\":\"33393ca7aac26945741e5e3115485b079757c8c813a87fe300e5ea32386deb66\",\"md5\":\"2f084e745146717ca326a86600d2d6ef\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-11T04:10:45.486Z\",\"survivor_modified\":\"2026-10-11T04:09:05.533Z\"},{\"id\":\"1hhb22KDUY-fp33maD7ZV7_yKVOnMfJT7\",\"survivor\":\"1fRI-1_-_XGzREhWCeFEdt5E2OzLOgn3v\",\"bytes\":335352927,\"sha256\":\"33393ca7aac26945741e5e3115485b079757c8c813a87fe300e5ea32386deb66\",\"md5\":\"2f084e745146717ca326a86600d2d6ef\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-11T04:09:25.133Z\",\"survivor_modified\":\"2026-10-11T04:09:05.533Z\"},{\"id\":\"1BveoHphClxPivwhG9Gom4p5oK4WpDlGs\",\"survivor\":\"1fRI-1_-_XGzREhWCeFEdt5E2OzLOgn3v\",\"bytes\":335352927,\"sha256\":\"33393ca7aac26945741e5e3115485b079757c8c813a87fe300e5ea32386deb66\",\"md5\":\"2f084e745146717ca326a86600d2d6ef\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-11T04:10:29.290Z\",\"survivor_modified\":\"2026-10-11T04:09:05.533Z\"},{\"id\":\"1A58F-oLSuIdUJ05dzvG4zxbyEsI9Nio5\",\"survivor\":\"1fRI-1_-_XGzREhWCeFEdt5E2OzLOgn3v\",\"bytes\":335352927,\"sha256\":\"33393ca7aac26945741e5e3115485b079757c8c813a87fe300e5ea32386deb66\",\"md5\":\"2f084e745146717ca326a86600d2d6ef\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-11T04:09:50.093Z\",\"survivor_modified\":\"2026-10-11T04:09:05.533Z\"},{\"id\":\"1-xNFA2wDjdY2aFbpfCa8vSLOG3MZKu0h\",\"survivor\":\"1fRI-1_-_XGzREhWCeFEdt5E2OzLOgn3v\",\"bytes\":335352927,\"sha256\":\"33393ca7aac26945741e5e3115485b079757c8c813a87fe300e5ea32386deb66\",\"md5\":\"2f084e745146717ca326a86600d2d6ef\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-11T04:10:05.741Z\",\"survivor_modified\":\"2026-10-11T04:09:05.533Z\"},{\"id\":\"1zDqvSL39jdl6X_hF8b2ozHVcQqyk589J\",\"survivor\":\"1wqLcTF0kpjPCuBCkIgKspseq4vpMa9v-\",\"bytes\":259218601,\"sha256\":\"62fdcd02cf2c2594642c6734cf982ef74c2b199459e0ec222015b57e73062eb1\",\"md5\":\"5ded7437508f9f218d45713e9b66c67e\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-11T05:39:43.058Z\",\"survivor_modified\":\"2026-10-11T05:38:27.324Z\"},{\"id\":\"1sAxLcMQ-4XsvdCUIul8DiOrDKZ5WWXvO\",\"survivor\":\"1wqLcTF0kpjPCuBCkIgKspseq4vpMa9v-\",\"bytes\":259218601,\"sha256\":\"62fdcd02cf2c2594642c6734cf982ef74c2b199459e0ec222015b57e73062eb1\",\"md5\":\"5ded7437508f9f218d45713e9b66c67e\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-11T05:40:06.089Z\",\"survivor_modified\":\"2026-10-11T05:38:27.324Z\"},{\"id\":\"1QnEsljfhozhLSki9NTG0yzhFBxM0fSkt\",\"survivor\":\"1wqLcTF0kpjPCuBCkIgKspseq4vpMa9v-\",\"bytes\":259218601,\"sha256\":\"62fdcd02cf2c2594642c6734cf982ef74c2b199459e0ec222015b57e73062eb1\",\"md5\":\"5ded7437508f9f218d45713e9b66c67e\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-11T05:40:37.902Z\",\"survivor_modified\":\"2026-10-11T05:38:27.324Z\"},{\"id\":\"1wY9k2FD1fg_Xnzkau3H5PvVgWel45fuP\",\"survivor\":\"1w5uGtOAkVvLvyMiFyTcynvgdAuwlJNRh\",\"bytes\":194574397,\"sha256\":\"ef633488bb991e8d8a077b499be79428b22b9d0df0648c0cbd516034fb9527ea\",\"md5\":\"4667782ead94349546ee9553d5cb2b1b\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-10T20:46:44.769Z\",\"survivor_modified\":\"2026-10-10T20:45:26.960Z\"},{\"id\":\"1v8cxYhr9tUWDT-WYMtwJTlV8ZU7HhJYg\",\"survivor\":\"1w5uGtOAkVvLvyMiFyTcynvgdAuwlJNRh\",\"bytes\":194574397,\"sha256\":\"ef633488bb991e8d8a077b499be79428b22b9d0df0648c0cbd516034fb9527ea\",\"md5\":\"4667782ead94349546ee9553d5cb2b1b\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-10T21:59:05.933Z\",\"survivor_modified\":\"2026-10-10T20:45:26.960Z\"},{\"id\":\"1tizhzQnWoJqjYEXPgHYW_txwN2foAc56\",\"survivor\":\"1w5uGtOAkVvLvyMiFyTcynvgdAuwlJNRh\",\"bytes\":194574397,\"sha256\":\"ef633488bb991e8d8a077b499be79428b22b9d0df0648c0cbd516034fb9527ea\",\"md5\":\"4667782ead94349546ee9553d5cb2b1b\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-10T21:27:22.694Z\",\"survivor_modified\":\"2026-10-10T20:45:26.960Z\"},{\"id\":\"1oOz_ld1Try9L62nZJTl8ydS1MtHCcjiV\",\"survivor\":\"1w5uGtOAkVvLvyMiFyTcynvgdAuwlJNRh\",\"bytes\":194574397,\"sha256\":\"ef633488bb991e8d8a077b499be79428b22b9d0df0648c0cbd516034fb9527ea\",\"md5\":\"4667782ead94349546ee9553d5cb2b1b\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-10T21:58:58.874Z\",\"survivor_modified\":\"2026-10-10T20:45:26.960Z\"},{\"id\":\"1lpzciocNs5CMAEYRjvCjY5ySqLR8QG9d\",\"survivor\":\"1w5uGtOAkVvLvyMiFyTcynvgdAuwlJNRh\",\"bytes\":194574397,\"sha256\":\"ef633488bb991e8d8a077b499be79428b22b9d0df0648c0cbd516034fb9527ea\",\"md5\":\"4667782ead94349546ee9553d5cb2b1b\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-10T21:25:56.255Z\",\"survivor_modified\":\"2026-10-10T20:45:26.960Z\"},{\"id\":\"1kVYv-zbMTOR1maly7gV7n9XtUzGwK_H8\",\"survivor\":\"1w5uGtOAkVvLvyMiFyTcynvgdAuwlJNRh\",\"bytes\":194574397,\"sha256\":\"ef633488bb991e8d8a077b499be79428b22b9d0df0648c0cbd516034fb9527ea\",\"md5\":\"4667782ead94349546ee9553d5cb2b1b\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-10T21:26:11.379Z\",\"survivor_modified\":\"2026-10-10T20:45:26.960Z\"},{\"id\":\"1iEyZIre7WnLV6Vnf5CvQvEr78i2StZku\",\"survivor\":\"1w5uGtOAkVvLvyMiFyTcynvgdAuwlJNRh\",\"bytes\":194574397,\"sha256\":\"ef633488bb991e8d8a077b499be79428b22b9d0df0648c0cbd516034fb9527ea\",\"md5\":\"4667782ead94349546ee9553d5cb2b1b\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-10T21:59:00.761Z\",\"survivor_modified\":\"2026-10-10T20:45:26.960Z\"},{\"id\":\"1q92eTd9b9_eiickEJgsArjmiPE98cUYn\",\"survivor\":\"1RhyO6sh0wb_yLJqHQDjRRiy7nTpIQhbo\",\"bytes\":764149732,\"sha256\":\"92c76284b4896630deb60ed913f9a1dbb7a7827b6612ce85fe2d805cd13101b7\",\"md5\":\"edc3c04c4d814856507bf570480ea53a\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-31T14:37:18.880Z\",\"survivor_modified\":\"2026-10-31T14:34:46.195Z\"},{\"id\":\"19UumeGoJC2a4-J6VOE5Kohm1iNJc3vcE\",\"survivor\":\"1-RZ56hWfbhqj5glEcaqj6wUp2p-SlHD9\",\"bytes\":612436827,\"sha256\":\"6aa3646ae7d0b20d72f9b317a4bc54dd3861b35407c934df289ed7935981060b\",\"md5\":\"5ef4baeb2a25f8efec2577f6cad01a6e\",\"mime\":\"video/quicktime\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-18T21:39:58.552Z\",\"survivor_modified\":\"2026-10-18T21:39:20.611Z\"},{\"id\":\"15tiMP0vOGgyZlVnbSttaQvo1Vr2EsO_3\",\"survivor\":\"1lteXbbRJreoR4j7GoWdFQYA_db7H7yyG\",\"bytes\":423745093,\"sha256\":\"8e4c102affe635c8fbe680b98694c611f5644a28665291cdfb88dea279638936\",\"md5\":\"46eaafbd6f8700c0c3c9250fcd81ad7e\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-10-13T02:38:23.521Z\",\"survivor_modified\":\"2026-10-13T02:37:12.370Z\"},{\"id\":\"1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9\",\"survivor\":\"1RrhOIhzpmvPOz7aGX9Hse-APyNIBUNqJ\",\"bytes\":712335425,\"sha256\":\"cbe997690366756c1e40aeb681a366f308122cc3f750a0f192b05e4ad3768c89\",\"md5\":\"0720e302c26d24f75e65d42a1f365e25\",\"mime\":\"video/mp4\",\"parent\":\"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY\",\"modified\":\"2026-11-01T20:56:01.259Z\",\"survivor_modified\":\"2026-11-01T20:52:07.300Z\"}]")
COUNT=29
TOTAL=12682944716
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
BASE="https://www.googleapis.com/drive/v3/"
def require(ok,reason):
    if not ok: raise RuntimeError(reason)
def emit(kind,data):
    print("PERM6091_"+kind+"="+json.dumps(data,separators=(",",":")),flush=True)
def append(log,event,**data):
    log.write(json.dumps({"event":event,"at":datetime.datetime.now(datetime.timezone.utc).isoformat(),**data},separators=(",",":"))+"\n");log.flush();os.fsync(log.fileno())
def check():
    ids={p["id"] for p in PAIRS}; keep={p["survivor"] for p in PAIRS}
    require(len(PAIRS)==len(ids)==COUNT and len(keep)==7 and not(ids&keep) and sum(p["bytes"] for p in PAIRS)==TOTAL,"manifest")
def match(x,p,keep=False):
    return (x.get("id")==p["survivor" if keep else "id"] and x.get("parents")==[p["parent"]] and
            x.get("trashed") is (not keep) and x.get("mimeType")==p["mime"] and str(x.get("size"))==str(p["bytes"]) and
            x.get("sha256Checksum")==p["sha256"] and x.get("md5Checksum")==p["md5"] and x.get("shared") is False and
            x.get("ownedByMe") is True and (x.get("modifiedTime")==p["survivor_modified"] if keep else
            x.get("explicitlyTrashed") is True and x.get("capabilities",{}).get("canDelete") is True))
def meta(drive,fid,absent=False):
    r=drive.get(BASE+"files/"+fid,params={"fields":"id,mimeType,size,quotaBytesUsed,md5Checksum,sha256Checksum,modifiedTime,parents,trashed,explicitlyTrashed,ownedByMe,capabilities(canDelete),shared,version","supportsAllDrives":"true"},timeout=20,allow_redirects=False)
    if absent:
        require(r.status_code==404,"permanent_absence_not_verified");return None,None
    require(r.status_code==200,"provider_metadata_unavailable")
    x=r.json();require(x.get("id")==fid and x.get("version") is not None,"provider_identity");return x,r.headers.get("ETag")
def quota(drive):
    r=drive.get(BASE+"about",params={"fields":"storageQuota(limit,usage,usageInDrive,usageInDriveTrash)"},timeout=20,allow_redirects=False)
    require(r.status_code==200,"quota_unavailable")
    q=r.json().get("storageQuota",{});require(all(k in q for k in ("usage","usageInDrive","usageInDriveTrash")),"quota_incomplete")
    return {k:int(v) for k,v in q.items()}
def gate(db):
    r=db.post(PROJECT+"/rest/v1/rpc/efficiency_6091_permanent_preflight",json={},timeout=15,allow_redirects=False)
    require(r.status_code==200 and r.json()=={"count":COUNT,"bytes":TOTAL,"clear":True},"canonical_preflight_unverified")
def journals(dest):
    versions={}
    for name,count,total in [("drive-6091-retire25-v2.jsonl",25,10170277639),("drive-6091-retire4-v1.jsonl",4,2512667077)]:
        old=[json.loads(line) for line in (dest/name).read_text(encoding="utf-8").splitlines()]
        require(old and old[-1].get("event")=="verified_complete" and old[-1].get("count")==count and old[-1].get("bytes")==total,"prior_journal_unverified")
        rows=[x for x in old if x.get("event")=="verified"];require(len(rows)==count,"prior_receipts")
        for x in rows:
            require(x["file_id"] not in versions and x.get("version") is not None,"prior_version")
            versions[x["file_id"]]=x
    for p in PAIRS:
        x=versions[p["id"]];require(x["survivor"]==p["survivor"] and x["bytes"]==p["bytes"],"prior_identity")
    return versions
def main():
    import requests
    from dotenv import dotenv_values
    check()
    env=dotenv_values(Path.cwd()/"Services"/"pipeline-runner"/"service"/".env")
    require(str(env.get("SUPABASE_URL") or "").rstrip("/")==PROJECT,"wrong_project")
    key=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    creds={k:str(env.get(k) or "").strip() for k in ("GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET","GOOGLE_REFRESH_TOKEN")}
    require(bool(key) and all(creds.values()),"missing_auth")
    dest=Path.cwd()/"Deployment Logs"/"Asset Purge Review";versions=journals(dest)
    journal=dest/"drive-6091-permanent29-v1.jsonl";require(not journal.exists(),"prior_run_no_replay")
    with requests.Session() as db,requests.Session() as drive:
        db.trust_env=False;drive.trust_env=False
        db.headers.update({"apikey":key,"Authorization":"Bearer "+key})
        r=drive.post("https://oauth2.googleapis.com/token",data={"client_id":creds["GOOGLE_CLIENT_ID"],"client_secret":creds["GOOGLE_CLIENT_SECRET"],"refresh_token":creds["GOOGLE_REFRESH_TOKEN"],"grant_type":"refresh_token"},timeout=30,allow_redirects=False)
        require(r.status_code==200,"oauth_unavailable")
        token=r.json().get("access_token");require(isinstance(token,str) and bool(token),"oauth_unavailable")
        drive.headers.update({"Authorization":"Bearer "+token})
        gate(db);before=quota(drive);keepers={};candidates={}
        for p in PAIRS:
            c,tag=meta(drive,p["id"])
            require(match(c,p) and c["version"]==versions[p["id"]]["version"],"candidate_changed_since_trash")
            require(int(c.get("quotaBytesUsed",-1))>=0,"quota_bytes_missing")
            candidates[p["id"]]=c
            if p["survivor"] not in keepers:
                k,_=meta(drive,p["survivor"]);require(match(k,p,True),"survivor_unverified");keepers[p["survivor"]]=k
            else: require(match(keepers[p["survivor"]],p,True),"survivor_identity")
        with journal.open("x",encoding="utf-8") as log:
            append(log,"owner_approved_permanent_intent",count=COUNT,bytes=TOTAL,quota_before=before)
            gate(db)
            for i,p in enumerate(PAIRS):
                if i and i%10==0: gate(db)
                c,etag=meta(drive,p["id"]);k,_=meta(drive,p["survivor"])
                require(match(c,p) and c==candidates[p["id"]] and match(k,p,True) and k==keepers[p["survivor"]],"provider_changed_after_preflight")
                append(log,"delete_intent",file_id=p["id"],version=c["version"],conditional=bool(etag))
                try:
                    r=drive.delete(BASE+"files/"+p["id"],params={"supportsAllDrives":"true"},headers={"If-Match":etag} if etag else {},timeout=30,allow_redirects=False)
                    require(r.status_code==204,"provider_delete_unconfirmed")
                    meta(drive,p["id"],absent=True)
                    k,_=meta(drive,p["survivor"]);require(k==keepers[p["survivor"]],"survivor_changed")
                    receipt={"id":p["id"],"survivor":p["survivor"],"bytes":p["bytes"],"quota_bytes":int(c["quotaBytesUsed"]),"deleted":True,"provider_absent":True,"conditional":bool(etag)}
                    append(log,"permanent_verified",**receipt);emit("FILE",receipt)
                except Exception:
                    append(log,"ambiguous_stop_no_replay",file_id=p["id"]);raise
            for p in PAIRS:meta(drive,p["id"],absent=True)
            for fid,prior in keepers.items():
                k,_=meta(drive,fid);require(k==prior,"final_survivor_changed")
            gate(db);after=quota(drive)
            summary={"count":COUNT,"bytes":TOTAL,"quota_file_bytes":sum(int(c["quotaBytesUsed"]) for c in candidates.values()),"survivors":len(keepers),"quota_before":before,"quota_after":after,"catalog_tombstones":COUNT}
            append(log,"verified_complete",**summary);emit("PASS",summary)
def self_test():
    check();p=PAIRS[0]
    c={"id":p["id"],"parents":[p["parent"]],"trashed":True,"explicitlyTrashed":True,"mimeType":p["mime"],"size":str(p["bytes"]),"sha256Checksum":p["sha256"],"md5Checksum":p["md5"],"shared":False,"ownedByMe":True,"capabilities":{"canDelete":True}}
    assert match(c,p) and not match({**c,"trashed":False},p) and not match({**c,"ownedByMe":False},p) and not match({**c,"sha256Checksum":"wrong"},p) and not match({**c,"explicitlyTrashed":False},p) and not match({**c,"capabilities":{"canDelete":False}},p)
if __name__=="__main__":
    if sys.argv[1:]==["--self-test"]:self_test()
    elif len(sys.argv)==1:main()
    else:raise SystemExit("invalid arguments")
