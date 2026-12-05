"""Isolated PostgreSQL transaction fixture; no production connection."""
import json,pathlib,re,subprocess
SQL=pathlib.Path("repair/sql/issue3096-eight-legacy-gallery-lineage.sql").read_text()
scope=json.loads(re.search(r"\$scope\$(.*?)\$scope\$",SQL,re.S).group(1))
assert len(scope)==8 and sum(len(t["slides"]) for t in scope)==40
assert sum(t["auto_publish_enabled"] is False for t in scope)==5
def run(sql,ok=True):
    p=subprocess.run(["psql","-X","-v","ON_ERROR_STOP=1","-Atq"],input=sql,text=True,capture_output=True)
    assert (p.returncode==0)==ok,p.stderr[-1500:]
    return p.stdout.strip()
def j(x):
    return "'"+json.dumps(x,separators=(",",":")).replace("'","''")+"'::jsonb"
run("""
CREATE TABLE public.content_profiles(id uuid PRIMARY KEY,airtable_record_id text);
CREATE TABLE public.platform_outputs(id uuid PRIMARY KEY,output_number integer,airtable_record_id text,content_profile_id uuid,platform text,platform_output_type text,aspect_ratio text,render_status text,review_status text,output_status text,publish_status text,publish_retry_eligible boolean,auto_publish_enabled boolean,selected_clip_count integer,image_count integer,selected_assets jsonb,render_clip_list jsonb,do_not_publish boolean,publish_hold_reason text,test_run_id text,published_at timestamptz,platform_post_url text,platform_publish_response jsonb,platform_publish_response_text text,scheduled_post_date timestamptz,error_messages jsonb,updated_at timestamptz);
CREATE TABLE public.carousel_slides(id uuid PRIMARY KEY,airtable_record_id text UNIQUE,current_order integer,deleted_from_carousel boolean,fields jsonb,ig_child_container_id text,updated_at timestamptz);
CREATE TABLE public.media_assets(airtable_record_id text PRIMARY KEY,active boolean,do_not_use boolean,asset_status text,google_drive_file_id text UNIQUE,metadata jsonb);
""")
for i,t in enumerate(scope,1):
    pid="00000000-0000-4000-8000-%012d"%i
    run(f"INSERT INTO public.content_profiles VALUES ('{pid}','{t['profile']}');")
    auto=str(t["auto_publish_enabled"]).lower()
    bag={"Review_Decision_At":t["approval"],"Publish_Attempt_Count":2,"Studio_Publish_Dispatch_Count":4}
    run(f"INSERT INTO public.platform_outputs (id,output_number,airtable_record_id,content_profile_id,platform,platform_output_type,aspect_ratio,render_status,review_status,output_status,publish_status,publish_retry_eligible,auto_publish_enabled,selected_clip_count,do_not_publish,scheduled_post_date,error_messages,updated_at) VALUES ('{t['id']}',{t['output_number']},'{t['airtable_record_id']}','{pid}','Instagram','Instagram Carousel','4:5','Native Photo Route','Approved','Approved for Publishing','Ready to Publish',false,{auto},{len(t['slides'])},false,now()-interval '1 day',{j(bag)},'{t['updated_at']}');")
    for s in t["slides"]:
        n=s["order"];url=f"https://media.chicagoshining.com/studio/previews/lettered/{t['airtable_record_id']}/{n-1}.jpg"
        fields={"Platform Output":[t["airtable_record_id"]],"PO_Output_ID":[t["output_number"]],"Slide Number":n,"Final Image URL":url,"Asset_4x5_Public_URL":url,"Asset_4x5_File_URL":f"https://drive.google.com/file/d/{s['drive']}/view?usp=drivesdk","Review Status":"Final Approved","Shared_Asset_Approved":True,"Asset_4x5_Public_Status":"Ready"}
        child="'"+s["child"]+"'" if s["child"] else "NULL"
        run(f"INSERT INTO public.carousel_slides VALUES ('00000000-0000-4000-8001-{i:04d}{n:08d}','{s['slide']}',{n},false,{j(fields)},{child},'{s['updated_at']}');")
        run(f"INSERT INTO public.media_assets VALUES ('{s['family']}',true,false,'Available','{s['drive']}',{j({'rights_status':'Owned','content_profile_airtable_id':t['profile']})});")
def hashes():
    return run("SET timezone='UTC'; SELECT md5(jsonb_agg(to_jsonb(p) ORDER BY output_number)::text) FROM platform_outputs p; SELECT md5(jsonb_agg(to_jsonb(s) ORDER BY airtable_record_id)::text) FROM carousel_slides s;")
original=hashes()
test=SQL
for t in scope:
    n=t["output_number"]
    h=run(f"SET timezone='UTC'; SELECT md5(to_jsonb(p)::text) FROM platform_outputs p WHERE output_number={n};")
    sh=run(f"SET timezone='UTC'; SELECT md5(jsonb_agg(to_jsonb(s) ORDER BY current_order,airtable_record_id)::text) FROM carousel_slides s WHERE fields->'PO_Output_ID' @> '[{n}]'::jsonb;")
    test=test.replace(t["row_hash"],h).replace(t["slide_hash"],sh)
run(SQL,False);assert hashes()==original
last=scope[-1]["slides"][-1]["family"]
run(f"UPDATE media_assets SET do_not_use=true WHERE airtable_record_id='{last}';")
run(test,False);assert hashes()==original
run(f"UPDATE media_assets SET do_not_use=false WHERE airtable_record_id='{last}';")
run(test)
assert run("SELECT count(*) FROM carousel_slides WHERE fields ? 'Studio_3096_Legacy_Original_Gallery_v1';")=="40"
assert run("SELECT count(*) FROM platform_outputs WHERE auto_publish_enabled=false AND publish_retry_eligible=false AND jsonb_array_length(render_clip_list)=selected_clip_count AND image_count=selected_clip_count;")=="5"
assert run("SELECT count(*) FROM platform_outputs WHERE auto_publish_enabled=true AND publish_retry_eligible=false AND selected_assets IS NULL AND render_clip_list IS NULL AND image_count IS NULL;")=="3"
assert run("SELECT count(*) FROM platform_outputs WHERE scheduled_post_date<now() AND review_status='Approved' AND error_messages->>'Publish_Attempt_Count'='2' AND error_messages->>'Studio_Publish_Dispatch_Count'='4';")=="8"
after=hashes();run(test,False);assert hashes()==after
print("Eight exact outputs, 40 slides, five disabled manifests, three enabled unchanged, atomic rollback and no replay: PASS")
