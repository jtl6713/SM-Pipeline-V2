# #3096 fixed canonical GET-only parity audit; credentials stay on the Runner.
import json, re, time, urllib.parse, urllib.request
from pathlib import Path
BASE = "https://vkwvscgisqsbuwagdvtb.supabase.co"
ENV_FILE = Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service\.env")
IDS = ["rec7pQznSBuQk9hix","recK9VVASfl2NWV2K","recnPTtpFNCg1EU4f","recIDkAcV500jbUPV"]
FIELDS = ["id","airtable_record_id","output_number","content_item_id","content_item_airtable_id","content_profile_id","platform","format","studio_output_type","platform_output_type","aspect_ratio","output_title","output_status","review_status","publish_status","publish_method","render_status","do_not_publish","publish_hold_released_at","publish_hold_set_at","publish_hold_reason","publish_hold_source","publish_hold_release_actor","publish_retry_eligible","test_run_id","output_caption","thumbnail_url","studio_preview_url","final_file_url","publish_asset_url","publish_next_retry_at","selected_clip_count","selected_assets","render_clip_list","image_count","assets_ready_count","image_output_selected","ig_carousel_status","fb_publish_status","tiktok_draft_status","render_total_frames","asset_set_revision","studio_effective_voiceover_mode","studio_effective_background_music_mode","error_messages","updated_at","auto_publish_enabled","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url","platform_publish_response","platform_publish_response_text"]
PROFILE_FIELDS = "id,airtable_record_id,market_name,platform_setup"
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs): return None
def main():
    values = {}
    for line in ENV_FILE.read_text(encoding="utf-8-sig").splitlines():
        m=re.match(r"^\s*(SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY)\s*=\s*(.*?)\s*$",line)
        if m:
            if m[1] in values: raise ValueError("duplicate_setting")
            values[m[1]]=m[2].strip('"').strip("'")
    if values.get("SUPABASE_URL","").rstrip("/")!=BASE or not values.get("SUPABASE_SERVICE_ROLE_KEY"): raise ValueError("target_or_credential_unverified")
    key=values["SUPABASE_SERVICE_ROLE_KEY"]
    opener=urllib.request.build_opener(NoRedirect())
    calls=0
    def get(table,params):
        nonlocal calls
        if table not in {"platform_outputs","content_items","content_profiles"}: raise ValueError("scope")
        url=BASE+"/rest/v1/"+table+"?"+urllib.parse.urlencode(params)
        req=urllib.request.Request(url,method="GET",headers={"apikey":key,"Authorization":"Bearer "+key,"Accept":"application/json"})
        calls+=1
        with opener.open(req,timeout=20) as response:
            if response.status!=200: raise ValueError("get_failed")
            return json.loads(response.read())
    def one(table,params):
        rows=get(table,params)
        if not isinstance(rows,list) or len(rows)!=1: raise ValueError("row_count")
        return rows[0]
    samples=[]
    for rid in IDS:
        start=time.perf_counter(); n=calls
        row=one("platform_outputs",{"airtable_record_id":"eq."+rid,"select":",".join(FIELDS),"limit":2})
        if row["review_status"]!="Approved" or row["output_status"]!="Approved for Publishing": raise ValueError("not_approved")
        content=one("content_items",{"id":"eq."+row["content_item_id"],"select":"id,airtable_record_id,content_profile_id","limit":2})
        profile=one("content_profiles",{"id":"eq."+row["content_profile_id"],"select":PROFILE_FIELDS,"limit":2})
        old_ms=round((time.perf_counter()-start)*1000); old_gets=calls-n
        start=time.perf_counter(); n=calls
        select=",".join(FIELDS)+",reservation_content:content_items!platform_outputs_content_item_id_fkey(id,airtable_record_id,content_profile_id,reservation_profile:content_profiles!content_items_content_profile_id_fkey("+PROFILE_FIELDS+")),reservation_direct_profile:content_profiles!platform_outputs_content_profile_id_fkey("+PROFILE_FIELDS+")"
        joined=one("platform_outputs",{"airtable_record_id":"eq."+rid,"select":select,"limit":2})
        joined_ms=round((time.perf_counter()-start)*1000); joined_gets=calls-n
        jc=joined.pop("reservation_content"); jp=joined.pop("reservation_direct_profile"); jcp=jc.pop("reservation_profile")
        if row!=joined or content!=jc or profile!=jp or profile!=jcp or content["content_profile_id"]!=row["content_profile_id"] or joined_gets!=1 or old_gets!=3: raise ValueError("parity_failed")
        samples.append({"batch_size":1,"legacy_gets":old_gets,"joined_gets":joined_gets,"legacy_ms":old_ms,"joined_ms":joined_ms})
    print("MAE_JOINED_READ_PARITY="+json.dumps({"ok":True,"read_only":True,"samples":samples,"provider_writes":0,"output_writes":0},separators=(",",":")))
if __name__=="__main__":
    try: main()
    except Exception:
        print("MAE_JOINED_READ_PARITY=UNVERIFIED_NO_WRITES")
        raise SystemExit(1)
