"""Read-only exact re-verification of the previously owner-approved #3048 Calle Ocho replacement.
The #3048 evidence ties the exact SHA to visual inspection of scene nine, not an inferred new approval.
No renderer, provider, row or schedule mutation. No release authorization."""
import hashlib,json,os,re,subprocess,sys,tempfile
from pathlib import Path

PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
BASE=Path.cwd()/"Services"/"pipeline-runner"/"service"
EXPECTED_SHA="f1e5986c31a6032334cd47a1ad6a4555085cdaa0fa3c79b614c915d1ce91af93"
DRIVE="1DlqSVCwMkzUVJ4bFLJDrvals8Bal3imj"
REPLACEMENT="recMjeAXaO8hgYmko"
RETIRED="recTdibIyhNnqDFdT"
VARIANT="1zNBuaaI2lEqA4yqCW83BXVkHgnMnSlxK"
PROFILE="65e9071a-d2fd-4898-88a4-111bf8a3bfb5"
HOLD="Owner requested replacement of Calle Ocho 2; Calle Ocho 10 is already documented in the existing approved final. Source manifests reconciled; exact final-frame verification pending."
APPROVAL="62fab678-0133-42d3-ba62-52e998cbc243"
ROWS={
 10969:("rec1PDreUDoe2AcPV","2026-11-27T08:31:00"),
 10970:("rec1kjgusW1fX9BOp","2026-12-22T13:35:00"),
 10971:("recidhGcJSfOlxMsc","2026-12-02T08:31:00"),
}
def require(ok,reason):
    if not ok: raise ValueError(reason)
def family(x): return x.get("mediaAssetRecordId") or x.get("media_asset_record_id")
def drive(x): return x.get("googleDriveFileId") or x.get("google_drive_file_id")
def manifest_ok(clips):
    return isinstance(clips,list) and len(clips)==10 and all(isinstance(x,dict) and str(x.get("order"))==str(i+1) and family(x)!=RETIRED for i,x in enumerate(clips)) and family(clips[8])==REPLACEMENT and drive(clips[8])==VARIANT
def synthetic():
    good=[{"order":i+1,"mediaAssetRecordId":"source"+str(i),"googleDriveFileId":"drive"+str(i)} for i in range(10)]
    good[8].update(mediaAssetRecordId=REPLACEMENT,googleDriveFileId=VARIANT)
    assert manifest_ok(good)
    bad=[dict(x) for x in good];bad[8]["mediaAssetRecordId"]=RETIRED;assert not manifest_ok(bad)
    bad=[dict(x) for x in good];bad[8]["googleDriveFileId"]="wrong";assert not manifest_ok(bad)
    bad=[dict(x) for x in good];bad[1]["mediaAssetRecordId"]=RETIRED;assert not manifest_ok(bad)
    assert not manifest_ok(good[::-1]) and not manifest_ok(good[:9])
    print("EXACT_REPLACEMENT_NEGATIVE_FIXTURES=PASS")
def read(table,params):
    import requests
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    r=requests.get(PROJECT+"/rest/v1/"+table,params=params,headers={"apikey":key,"Authorization":"Bearer "+key},timeout=20)
    require(r.ok,"canonical_read_failed")
    a=r.json();require(len(a)==1,"canonical_identity_not_unique")
    return a[0]
def row(n):
    o=read("platform_outputs",{"output_number":"eq."+str(n),"select":"*","limit":2})
    f=o["error_messages"]; a=f["SM_Factory_Supabase_Approval_Receipt"]; h=f["SM_2618_Factory_Review_Handoff"]
    rid,slot=ROWS[n]
    require(o["airtable_record_id"]==rid and o["content_item_airtable_id"]=="recj77d51vpPYWzWp" and o["content_profile_id"]==PROFILE,"wrong_identity")
    require(o["final_file_url"]=="https://drive.google.com/file/d/"+DRIVE+"/view" and h["candidate_sha256"]==EXPECTED_SHA and h["corrected_final_drive_id"]==DRIVE,"approved_revision_changed")
    require(o["output_status"]=="Approved for Publishing" and o["review_status"]=="Approved" and o["auto_publish_enabled"] is True and o["do_not_publish"] is False and not o["published_at"] and o["publish_hold_reason"]==HOLD,"lifecycle_changed")
    require(o["studio_scheduled_at"]==o["scheduled_post_date"] and o["studio_scheduled_at"].startswith(slot),"slot_changed")
    require(o["publish_hold_released_at"] and o["publish_hold_set_at"] and o["publish_hold_released_at"]>o["publish_hold_set_at"],"release_changed")
    require(a["request_id"]==APPROVAL and a["output_record_id"]==rid and a["actor_provenance"]=="authenticated_factory_submission" and a["profile_record_id"]=="recpNlNn6U6eq0M9r","approval_changed")
    require(o["render_total_frames"]==1812 and manifest_ok(o["render_clip_list"]) and manifest_ok(o["selected_assets"]["selected_clips"]),"manifest_changed")
    require(not o.get("platform_post_url") and not o.get("platform_publish_response") and not any(f.get(k) for k in ("Studio_Publish_Dispatch_At","Studio_Publish_Dispatch_Count","Last_Publish_Attempt_At","Publish_Attempt_Count","Platform_Post_ID","Platform_Media_ID","YouTube_Video_ID","TikTok_Publish_ID")),"provider_state_changed")
    return o
def main():
    synthetic()
    import requests
    from dotenv import load_dotenv
    require((BASE/".env").is_file(),"runner_env_missing")
    load_dotenv(BASE/".env",override=False)
    if not os.getenv("PORT","").strip(): os.environ["PORT"]="3350"
    sys.path.insert(0,str(BASE))
    require(os.environ["SUPABASE_URL"].rstrip("/")==PROJECT,"wrong_project")
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    from integrations.google_drive import GoogleDriveClient
    require(enabled() and not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
    h=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    require(h.get("ok") is True and h.get("studio_write_source")=="supabase","canonical_runner_unavailable")
    with resource_slot("recovery_media_stage",key="issue3096-calle-ocho-approved-revision-proof",limit=1,wait_seconds=0):
        before={n:row(n) for n in ROWS}
        asset=read("media_assets",{"airtable_record_id":"eq."+REPLACEMENT,"select":"*","limit":2})
        old=read("media_assets",{"airtable_record_id":"eq."+RETIRED,"select":"*","limit":2})
        require(asset["active"] is True and asset["do_not_use"] is False and asset["metadata"]["rights_status"]=="Owned" and asset["google_drive_file_id"]=="1N2sGObShUVDRx6Nbf2FcnzKv4KmSv8x1","replacement_rights_changed")
        require(old["active"] is False and old["do_not_use"] is True,"retirement_changed")
        require(not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
        data,mime=GoogleDriveClient().download_file(DRIVE)
        require(str(mime).startswith("video/") and len(data)==17892121 and hashlib.sha256(data).hexdigest()==EXPECTED_SHA,"prior_visual_proof_not_same_bytes")
        with tempfile.TemporaryDirectory() as td:
            p=Path(td)/"exact-approved.mp4";p.write_bytes(data)
            probe=json.loads(subprocess.run(["ffprobe","-v","error","-show_streams","-show_format","-of","json",str(p)],capture_output=True,check=True,timeout=30).stdout)
            v=[x for x in probe["streams"] if x["codec_type"]=="video"]
            a=[x for x in probe["streams"] if x["codec_type"]=="audio"]
            require(len(v)==1 and v[0]["width"]==1080 and v[0]["height"]==1920 and abs(float(probe["format"]["duration"])-60.524)<0.15 and len(a)==1,"encoded_contract_changed")
        after={n:row(n) for n in ROWS}
        require(before==after,"canonical_revision_changed_during_audit")
        require(not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
        out={"outcomes":[{"output":n,"verified":True,"final_sha256":EXPECTED_SHA,"size":len(data),"width":1080,"height":1920,"duration_seconds":float(probe["format"]["duration"]),"prior_visual_proof":"https://github.com/jtl6713/SM-Pipeline-V2/issues/3048#issuecomment-7163318837","replacement_family":REPLACEMENT,"replacement_variant":VARIANT,"approval_request_id":APPROVAL,"scheduled_at":after[n]["studio_scheduled_at"]} for n in ROWS],"production_writes":0,"provider_writes":0,"release_authorized":False}
        print("ISSUE3096_CALLE_PROOF="+json.dumps(out,separators=(",",":")))
if __name__=="__main__":
    if "--synthetic" in sys.argv: synthetic()
    else: main()
