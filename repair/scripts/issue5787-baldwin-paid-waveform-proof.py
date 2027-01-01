"""Read-only proof for previously paid Baldwin narration C2891 (exact history and file name)."""
import hashlib,json,re,sys
from pathlib import Path
ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
HISTORY="28oS3T09uHqx5jw68JJS"
REQUEST="17WBdzGEiy8brCrHsv7o"
TEXT_SHA="70c380ad8a60ad4cf2951e478e9d20f526b068ad70802fe4282658469e9e99fd"
AUDIO_SHA="abd2a36d4772f59723f15442c652be34b8b5809d36126aa143f75b4e2ef850c6"
def sha(data):return hashlib.sha256(data).hexdigest()
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def alignment_summary(meta):
    for key in ("alignment","normalized_alignment","character_alignment"):
        x=meta.get(key)
        if not isinstance(x,dict):continue
        chars=x.get("characters")
        starts=x.get("character_start_times_seconds")
        ends=x.get("character_end_times_seconds")
        if all(isinstance(a,list) for a in (chars,starts,ends)) and len(chars)==len(starts)==len(ends)>0:
            if all(isinstance(c,str) for c in chars) and all(isinstance(t,(int,float)) for t in starts+ends):
                return {"present":True,"characterCount":len(chars),"textSha256":sha("".join(chars).encode()),"lastEndSeconds":ends[-1],"field":key}
    return {"present":False}
def run():
    import requests
    from dotenv import dotenv_values
    from audio.voiceover_duration import probe_audio_duration_bytes
    from integrations.google_drive import GoogleDriveClient
    from p2.constants import VOICEOVER_DRIVE_FOLDER_ID
    env=dotenv_values(ROOT/".env")
    key=str(env.get("ELEVENLABS_API_KEY") or "").strip().strip('"').strip("'")
    need(bool(key),"provider_credential_missing")
    session=requests.Session()
    session.trust_env=False
    def read(url,headers,limit,params=None):
        with session.get(url,headers=headers,params=params,stream=True,timeout=(5,20),allow_redirects=False) as r:
            need(r.status_code==200,"exact_read_failed")
            data=bytearray()
            for chunk in r.iter_content(65536):
                data.extend(chunk)
                need(len(data)<=limit,"read_bound_exceeded")
            return bytes(data)
    base="https://api.elevenlabs.io/v1/history/"+HISTORY
    meta=json.loads(read(base,{"xi-api-key":key,"Accept":"application/json"},512*1024))
    need(meta.get("history_item_id")==HISTORY and meta.get("request_id")==REQUEST and meta.get("source")=="TTS" and meta.get("model_id")=="eleven_multilingual_v2" and sha(meta["text"].encode())==TEXT_SHA,"history_identity_changed")
    wave=read(base+"/audio",{"xi-api-key":key,"Accept":"audio/mpeg"},1024*1024)
    need(sha(wave)==AUDIO_SHA,"paid_audio_hash_mismatch")
    duration=None
    try:duration=probe_audio_duration_bytes(wave)
    except Exception:pass
    row={"content":2891,"verifiedPaidAudio":True,"byteCount":len(wave),"durationSeconds":duration if isinstance(duration,(int,float)) else None,"providerAlignment":alignment_summary(meta),"timedSceneReceiptVerified":False,"canonicalAdoptionAuthorized":False}
    try:
        drive=GoogleDriveClient()
        q="trashed = false and '"+VOICEOVER_DRIVE_FOLDER_ID+"' in parents and (name = '2891_voice_normalized.mp3' or name = 'C2891_voice_normalized.mp3')"
        data=json.loads(read("https://www.googleapis.com/drive/v3/files",{"Authorization":"Bearer "+drive.access_token()},65536,{"q":q,"pageSize":10,"fields":"nextPageToken,files(id,name,size,md5Checksum,createdTime,modifiedTime)","supportsAllDrives":"true","includeItemsFromAllDrives":"true"}))
        files=data.get("files")
        need(isinstance(files,list) and not data.get("nextPageToken") and len(files)<=10,"drive_lookup_incomplete")
        row["exactDriveCandidates"]=[{k:f.get(k) for k in ("id","name","size","md5Checksum","createdTime","modifiedTime")} for f in files]
    except Exception as e:row["driveLookupUnavailable"]=type(e).__name__
    print("JUDYLAHISTORY="+json.dumps(row,separators=(",",":")),flush=True)
    print("JUDYLAHISTORY_READONLY_COMPLETE=PASS",flush=True)
def selftest():
    a=alignment_summary({"alignment":{"characters":["a"],"character_start_times_seconds":[0],"character_end_times_seconds":[1]}})
    assert a["present"] and a["characterCount"]==1 and a["lastEndSeconds"]==1
    assert not alignment_summary({"alignment":{"characters":[]}})["present"]
    print("JUDYLAHISTORY_SELFTEST=PASS")
if __name__=="__main__":
    if sys.argv[1:]==["--self-test"]:selftest()
    else:run()
