"""Exact post-resume readback, no provider, media, mutation, or discovery."""
import json,re,sys,hashlib
from pathlib import Path
from datetime import datetime,timezone
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
P="be7e0f6e-75b0-4bbc-a8ab-0ef61e7ba8c1";R="552ec6c8-1f1c-4010-b279-b8daa26bcc11"
J="spj-5239e8050011";H="E2b0Ok6h6OtacRIgFEQT";K="studio_c2857_narration_revision_recovery_v1"
IDS=set(range(15021,15027))
def check(ok,reason):
    if not ok:raise RuntimeError(reason)
def project(p,r,o,now):
    check(p["id"]==P and p["production_request_id"]==R and r["id"]==R and r["promoted_content_item_id"]==P and r["job_id"]==J,"family_owner_changed")
    check(p["marker_state"]=="old_revision_reconciled" and p["marker_history"]==H and p["marker_job"]==J,"recovery_receipt_changed")
    check(len(o)==6 and {x["output_number"] for x in o}==IDS and len({x["id"] for x in o})==6,"family_output_mismatch")
    result=[]
    for x in sorted(o,key=lambda x:x["output_number"]):
        # This is a conservative candidate observation, not a final Factory
        # boundary receipt. Require real media plus review-ready or later state.
        file=bool(x["final_file_url"] or x["studio_preview_url"])
        factory=file and x["output_status"] in ("Ready for Review","Approved","Ready to Schedule","Scheduled","Published") and x["render_status"] in ("Rendered","Complete","Completed","Not Needed")
        result.append({"output":x["output_number"],"status":x["output_status"],"render":x["render_status"],"review":x["review_status"],"asset_present":file,"render_job_present":bool(x["remotion_job_id"]),"factory_candidate":factory,"updated_at":x["updated_at"]})
    return {"content":2857,"observed_at":now,"claimed_job":J,"parent_voiceover":p["voiceover_status"],"audio_present":bool(p["voice_url"] and p["drive_id"]),"recovery_at":p["marker_at"],"producer_step":r["step"],"producer_step_at":r["step_at"],"producer_error":r["error"] if re.fullmatch(r"[a-z_]+",r["error"] or "") else None,"outputs":result,"factory_candidate_count":sum(x["factory_candidate"] for x in result)}
def main():
    import requests
    from dotenv import dotenv_values
    env=dotenv_values(Path.cwd()/".env");key=env.get("SUPABASE_SERVICE_ROLE_KEY")
    check(key and str(env.get("SUPABASE_URL")).rstrip("/")==PROJECT,"environment_gate")
    s=requests.Session();s.trust_env=False;total=0
    def read(table,filter,fields,limit):
        nonlocal total
        with s.get(PROJECT+"/rest/v1/"+table,params={**filter,"select":fields,"limit":limit},headers={"apikey":key,"Authorization":"Bearer "+key},timeout=(5,20),allow_redirects=False,stream=True) as r:
            check(r.status_code==200,"canonical_read_failed")
            b=bytearray()
            for chunk in r.iter_content(4096):
                b.extend(chunk);check(len(b)<=32768,"response_bound")
        total+=len(b);rows=json.loads(b);check(isinstance(rows,list) and len(rows)<=limit,"result_bound");return rows
    p=read("content_items",{"id":"eq."+P},"id,production_request_id,voiceover_status,voice_url:extras->>Voiceover_URL,drive_id:extras->>Voiceover_Google_Drive_File_ID,marker_state:extras->"+K+"->>state,marker_history:extras->"+K+"->>old_provider_history_id,marker_job:extras->"+K+"->>source_job,marker_at:extras->"+K+"->>committed_at",2)
    r=read("production_requests",{"id":"eq."+R},"id,promoted_content_item_id,job_id:production_job->>job_id,step:production_job->>step,step_at:production_job->>updated_at,error:production_job->>error",2)
    o=read("platform_outputs",{"content_item_id":"eq."+P},"id,output_number,output_status,render_status,review_status,final_file_url,studio_preview_url,remotion_job_id,updated_at",7)
    check(len(p)==len(r)==1,"family_identity_not_unique")
    result=project(p[0],r[0],o,datetime.now(timezone.utc).isoformat())
    print("DELIVERY2857="+json.dumps(result,separators=(",",":")),flush=True)
    print("DELIVERY2857_BYTES="+str(total),flush=True)
if __name__=="__main__":
    if "--self-test" in sys.argv:
        assert len(IDS)==6
        p={"id":P,"production_request_id":R,"voiceover_status":"Generated","voice_url":"a","drive_id":"b","marker_state":"old_revision_reconciled","marker_history":H,"marker_job":J,"marker_at":"now"}
        r={"id":R,"promoted_content_item_id":P,"job_id":J,"step":"render","step_at":"now","error":None}
        o=[{"id":str(n),"output_number":n,"output_status":"Ready for Review","render_status":"Rendered","review_status":"Pending Review","final_file_url":"a","studio_preview_url":None,"remotion_job_id":"b","updated_at":"now"} for n in IDS]
        assert project(p,r,o,"now")["factory_candidate_count"]==6
        assert project(p,r,[dict(o[0],final_file_url=None),*o[1:]],"now")["factory_candidate_count"]==5
        print("DELIVERY2857_SELFTEST=PASS")
    else:
        try:main()
        except Exception as e:
            print("DELIVERY2857_STOP="+(str(e) if re.fullmatch("[a-z_]+",str(e)) else type(e).__name__));sys.exit(1)
