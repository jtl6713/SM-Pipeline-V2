"""Read-only exact terminal and production Drive-transport proof for #11575."""
import hashlib
import json
from pathlib import Path

ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
RENDER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\Remotion_Renderer")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
OUTPUT="d8c76428-eb21-40d6-9bca-884ab10ab83b"
RECORD="recSwBadUCOvGD2O3"
JOB="job-20261208212348-a143c20d-03485f77b317e5684b80c398059710ee"
FILENAME="studio-PR-20261208210042-7PFYCV-facebook-reel.mp4"
DRIVE="1kZvQgeJSIjlfBV50FfiAKrX0y87Au7JS"
SIZE=245761
SHA="d8129b3f0a012a38a8e2687fcbe66ae0c57257eefe95ea95913f791ded07085e"
TERMINAL={"failed","error","cancelled","canceled"}

def require(ok,reason):
    if not ok:
        raise ValueError(reason)

def main():
    import requests
    from dotenv import dotenv_values
    cfg=dotenv_values(ROOT/".env")
    require(str(cfg.get("SUPABASE_URL","")).rstrip("/")==PROJECT,"wrong_project")
    key=cfg.get("SUPABASE_SERVICE_ROLE_KEY") or ""
    require(len(key)>=32,"credential_missing")
    def canonical():
        r=requests.get(PROJECT+"/rest/v1/platform_outputs",headers={"apikey":key,"Authorization":"Bearer "+key},params={"id":"eq."+OUTPUT,"select":"id,output_number,airtable_record_id,output_filename,remotion_job_id,render_status,output_status,do_not_publish,publish_hold_reason,final_file_url,studio_preview_url,error_messages,updated_at","limit":2},timeout=20,allow_redirects=False)
        require(r.status_code==200,"canonical_unavailable")
        data=r.json()
        require(len(data)==1,"identity_ambiguous")
        o=data[0]
        require(o["output_number"]==11575 and o["airtable_record_id"]==RECORD and o["output_filename"]==FILENAME and o["remotion_job_id"]==JOB and o["render_status"]=="Failed" and o["output_status"]=="In Production" and o["do_not_publish"] is False and not o["publish_hold_reason"] and not o["final_file_url"] and not o["studio_preview_url"],"output_changed")
        require((o["error_messages"] or {}).get("Remotion_Error_Message")=="Download failed 500: http://127.0.0.1:3350/internal/drive-media/"+DRIVE,"failure_identity_changed")
        return o
    before=canonical()
    proof={"output":11575,"job":JOB,"write_actions":0,"render_submissions":0,"terminal_verified":False,"drive_verified":False}
    # Confirm exact historical state from the local renderer or its retained archive.
    r=requests.get("http://127.0.0.1:3333/status/"+JOB,timeout=15,allow_redirects=False)
    proof["status_http"]=r.status_code
    live=None
    if r.status_code==200:
        live=r.json()
        require(live.get("jobId")==JOB,"live_identity_mismatch")
        proof["live_state"]=str(live.get("status") or "").lower()
        proof["live_active"]=bool(live.get("holdsRemotionSlot") or live.get("childPid"))
    elif r.status_code!=404:
        require(False,"status_unavailable")
    archive=RENDER/"render-props"/"terminal-status-handoff-4403.json"
    archived=None
    if archive.is_file():
        require(0<archive.stat().st_size<=32*1024*1024,"archive_size_invalid")
        b=archive.read_bytes()
        digest=hashlib.sha256(b).hexdigest()
        obj=json.loads(b)
        require(obj.get("schema")==1 and isinstance(obj.get("jobs"),list),"archive_shape_invalid")
        matches=[x for x in obj["jobs"] if x.get("jobId")==JOB]
        require(len(matches)<=1,"archive_identity_ambiguous")
        if matches:
            archived=matches[0]
            require(not archived.get("filename") or archived["filename"]==FILENAME,"archive_filename_mismatch")
            proof["archive_state"]=str(archived.get("status") or "").lower()
        proof["archive_sha256"]=digest
        require(hashlib.sha256(archive.read_bytes()).hexdigest()==digest,"archive_changed")
    proof["output_file_present"]=(RENDER/"out"/FILENAME).is_file()
    proof["props_present"]=(RENDER/"render-props"/(JOB+".json")).is_file()
    states=[str(x.get("status") or "").lower() for x in (live,archived) if x is not None]
    proof["terminal_verified"]=bool(states) and all(x in TERMINAL for x in states) and not proof.get("live_active",False) and not proof["output_file_present"]
    # This loopback route retrieves the source with the actual Runner's Drive credential.
    # No OAuth token is read or printed by the observation script.
    h=requests.get("http://127.0.0.1:3350/health",timeout=15,allow_redirects=False)
    require(h.status_code==200 and h.json().get("ok") is True and h.json().get("studio_write_source")=="supabase","runner_authority_unverified")
    digest=hashlib.sha256()
    count=0
    with requests.get("http://127.0.0.1:3350/internal/drive-media/"+DRIVE,timeout=(15,45),stream=True,allow_redirects=False) as source:
        proof["drive_http"]=source.status_code
        if source.status_code==200:
            for chunk in source.iter_content(64*1024):
                count+=len(chunk)
                require(count<=SIZE,"drive_size_exceeded")
                digest.update(chunk)
            proof["drive_bytes"]=count
            proof["drive_sha256"]=digest.hexdigest()
            proof["drive_verified"]=count==SIZE and digest.hexdigest()==SHA and source.headers.get("Content-Type","").split(";")[0]=="image/jpeg"
    require(canonical()==before,"revision_changed")
    print("MILLENNIUM_PROOF="+json.dumps(proof),flush=True)
    require(proof["terminal_verified"] and proof["drive_verified"],"retry_not_authorized")

if __name__=="__main__":
    main()
