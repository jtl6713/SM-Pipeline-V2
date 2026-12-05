"""#3096: four exact original music sources; no output, approval or provider mutation."""
from __future__ import annotations
import hashlib, json, math, os, sys
from pathlib import Path
import requests
from dotenv import load_dotenv

PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
ASSETS={
    "rec2Tv0guQNHkcACP":"1lPIWq8UD4x_3fBA0NkupYNLeEAxytK3p",
    "recu1x77Gy50AlYLI":"1NptYQLFLWhLdzUWI8t7-SKH_SiWCJAj2",
    "recGi7dAEYQpjJE1Y":"1C1TXynRXZHvVro0YiA6pazh9ceMMUBZI",
    "receQJXFhy6T5Q2XT":"1lPpRZHxjlqndM2ShWM7G3doUmcv0Hhwm",
}
BASE=Path.cwd()/"Services"/"pipeline-runner"/"service"
def require(ok,reason):
    if not ok: raise RuntimeError(reason)
def headers():
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    return {"apikey":key,"Authorization":"Bearer "+key}
def one(asset):
    r=requests.get(PROJECT+"/rest/v1/media_assets",params={"airtable_record_id":"eq."+asset,"select":"id,airtable_record_id,asset_role,media_class,asset_status,active,do_not_use,google_drive_file_id,metadata,updated_at,file_size_bytes","limit":2},headers=headers(),timeout=20)
    require(r.ok,"canonical_read_failed")
    rows=r.json()
    require(len(rows)==1,"canonical_identity_not_unique")
    return rows[0]
def eligible(a,asset,drive):
    m=a["metadata"]
    return (a["airtable_record_id"]==asset and a["google_drive_file_id"]==drive and a["asset_role"]=="Music" and a["media_class"]=="Audio" and a["asset_status"]=="Available" and a["active"] is True and a["do_not_use"] is False and m.get("rights_status") in ("Owned","Licensed","Public Domain") and not m.get("exclusion_reasons"))
def main():
    require((BASE/".env").is_file(),"runner_env_missing")
    load_dotenv(BASE/".env",override=False)
    if not os.getenv("PORT","").strip():os.environ["PORT"]="3350"
    sys.path.insert(0,str(BASE))
    require(os.environ["SUPABASE_URL"].rstrip("/")==PROJECT,"wrong_project")
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    from integrations.google_drive import GoogleDriveClient
    from audio.voiceover_duration import probe_audio_duration_bytes
    require(enabled() and not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
    h=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    require(h.get("ok") is True and h.get("studio_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True,"canonical_runner_unavailable")
    outcomes=[]
    with resource_slot("recovery_media_stage",key="issue3096-four-music-source-probes",limit=1,wait_seconds=0):
        client=GoogleDriveClient()
        for asset,drive in ASSETS.items():
            try:
                require(not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
                a=one(asset);meta=a["metadata"]
                require(eligible(a,asset,drive),"asset_identity_or_rights_changed")
                data,mime=client.download_file(drive)
                require(str(mime).startswith("audio/") and 1000<len(data)<=40*1024*1024,"invalid_audio_bytes")
                require(a.get("file_size_bytes")==len(data),"source_size_changed")
                seconds=probe_audio_duration_bytes(data)
                require(math.isfinite(seconds) and 0<seconds<=43200,"duration_invalid")
                sha=hashlib.sha256(data).hexdigest()
                proof={"sha256":sha,"duration_seconds":seconds,"method":"ffprobe","drive_file_id":drive}
                prior=meta.get("music_duration_probe_v1")
                if prior is not None:
                    require(prior.get("sha256")==sha and prior.get("drive_file_id")==drive and abs(float(prior["duration_seconds"])-seconds)<0.1,"existing_source_proof_changed")
                require(one(asset)==a,"canonical_revision_changed")
                changed=False
                if prior is None or abs(float(meta.get("duration_seconds") or 0)-seconds)>=0.1:
                    patch={**meta,"duration_seconds":seconds,"music_duration_probe_v1":proof}
                    res=requests.patch(PROJECT+"/rest/v1/media_assets",params={"id":"eq."+a["id"],"updated_at":"eq."+a["updated_at"],"google_drive_file_id":"eq."+drive,"metadata":"eq."+json.dumps(meta,separators=(",",":"))},headers={**headers(),"Prefer":"return=representation"},json={"metadata":patch},timeout=20)
                    require(res.ok and len(res.json())==1,"duration_compare_and_set_not_committed")
                    changed=True
                fresh=one(asset);p=fresh["metadata"].get("music_duration_probe_v1") or {}
                require(eligible(fresh,asset,drive) and p.get("sha256")==sha and p.get("drive_file_id")==drive and abs(float(fresh["metadata"]["duration_seconds"])-seconds)<0.1,"canonical_duration_readback_mismatch")
                outcomes.append({"asset":asset,"verified":True,"changed":changed,"seconds":seconds,"sha256":sha,"bytes":len(data),"covers_30_seconds":seconds>=30})
            except Exception as error:
                # Do not leak external exception details or credentials.
                outcomes.append({"asset":asset,"verified":False,"reason":str(error) if isinstance(error,RuntimeError) and str(error) in ("governor_unavailable","asset_identity_or_rights_changed","invalid_audio_bytes","source_size_changed","duration_invalid","existing_source_proof_changed","canonical_revision_changed","duration_compare_and_set_not_committed","canonical_duration_readback_mismatch","canonical_read_failed","canonical_identity_not_unique") else "source_probe_failed"})
    print("ISSUE3096_MUSIC_PROBES="+json.dumps({"outcomes":outcomes,"verified":sum(o["verified"] for o in outcomes),"provider_writes":0,"production_writes":0}),flush=True)
    require(all(o["verified"] for o in outcomes),"incomplete_music_batch")
if __name__=="__main__": main()
