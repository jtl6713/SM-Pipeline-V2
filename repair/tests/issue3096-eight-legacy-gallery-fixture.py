"""Isolated PostgreSQL contract for eight approved legacy gallery metadata repairs."""
import json,pathlib,re,subprocess,uuid
SQL=pathlib.Path("repair/sql/issue3096-eight-legacy-gallery-source-packages.sql").read_text()
scope=json.loads(re.search(r"\$scope\$(.*?)\$scope\$",SQL,re.S).group(1))
assert [x["output_number"] for x in scope]==[8138,8357,8417,9868,9882,9893,9895,9905]
assert sum(len(x["slides"]) for x in scope)==40
def run(sql,ok=True):
    p=subprocess.run(["psql","-X","-v","ON_ERROR_STOP=1","-Atq"],input=sql,text=True,capture_output=True)
    if (p.returncode==0)!=ok:raise AssertionError(p.stderr[-3000:])
    return p.stdout.strip() if ok else p.stderr.strip()
def q(v):
    if v is None:return "NULL"
    if isinstance(v,bool):return str(v).lower()
    return "'"+str(v).replace("'","''")+"'"
def j(v):return q(json.dumps(v,separators=(",",":")))+"::jsonb"
run("""
CREATE TABLE public.content_profiles(id uuid PRIMARY KEY,airtable_record_id text);
CREATE TABLE public.platform_outputs(id uuid PRIMARY KEY,output_number integer,airtable_record_id text,content_profile_id uuid,platform text,platform_output_type text,aspect_ratio text,render_status text,review_status text,output_status text,publish_status text,publish_retry_eligible boolean,auto_publish_enabled boolean,selected_assets jsonb,render_clip_list jsonb,selected_assets_text text GENERATED ALWAYS AS (selected_assets::text) STORED,render_clip_list_text text GENERATED ALWAYS AS (render_clip_list::text) STORED,image_count integer,selected_clip_count integer,do_not_publish boolean,test_run_id text,publish_hold_reason text,published_at timestamptz,platform_post_url text,platform_publish_response jsonb,platform_publish_response_text text,error_messages jsonb,scheduled_post_date timestamptz,studio_scheduled_at timestamptz,updated_at timestamptz);
CREATE TABLE public.carousel_slides(id uuid PRIMARY KEY,airtable_record_id text UNIQUE,current_order integer,deleted_from_carousel boolean,fields jsonb,ig_child_container_id text,updated_at timestamptz);
CREATE TABLE public.media_assets(airtable_record_id text PRIMARY KEY,active boolean,do_not_use boolean,asset_status text,google_drive_file_id text UNIQUE,metadata jsonb);
""")
profiles={x["profile"]:str(uuid.uuid5(uuid.NAMESPACE_URL,x["profile"])) for x in scope}
for p,i in profiles.items():run(f"INSERT INTO public.content_profiles VALUES ({q(i)},{q(p)});")
for x in scope:
    n=x["output_number"];rid=x["airtable_record_id"]
    bag={"Review_Decision_At":x["approval"],"Publish_Attempt_Count":2,"Publish_Locked_At":"2026-11-18T10:30:52Z"}
    run(f"""INSERT INTO public.platform_outputs(id,output_number,airtable_record_id,content_profile_id,platform,platform_output_type,aspect_ratio,render_status,review_status,output_status,publish_status,publish_retry_eligible,auto_publish_enabled,selected_clip_count,do_not_publish,error_messages,scheduled_post_date,studio_scheduled_at,updated_at)
    VALUES ({q(x['id'])},{n},{q(rid)},{q(profiles[x['profile']])},'Instagram','Instagram Carousel','4:5','Native Photo Route','Approved','Approved for Publishing','Ready to Publish',false,{q(x['auto_publish_enabled'])},{len(x['slides'])},false,{j(bag)},'2026-11-23T10:30:00Z','2026-11-23T10:30:00Z',{q(x['updated_at'])});""")
    for v in x["slides"]:
        idx=v["order"];url=f"https://media.chicagoshining.com/studio/previews/lettered/{rid}/{idx-1}.jpg"
        fields={"PO_Output_ID":[n],"Platform Output":[rid],"Slide Number":idx,"Final Image URL":url,"Asset_4x5_Public_URL":url,"Review Status":"Final Approved","Shared_Asset_Approved":True,"Asset_4x5_Public_Status":"Ready","Asset_4x5_File_URL":f"https://drive.google.com/file/d/{v['drive']}/view?usp=drivesdk","IG_Child_Container_ID":v["child"]}
        meta={"rights_status":"Owned","content_profile_airtable_id":x["profile"]}
        run(f"INSERT INTO public.carousel_slides VALUES ({q(uuid.uuid5(uuid.NAMESPACE_URL,v['slide']))},{q(v['slide'])},{idx},false,{j(fields)},{q(v['child'])},{q(v['updated_at'])});")
        run(f"INSERT INTO public.media_assets VALUES ({q(v['family'])},true,false,'Available',{q(v['drive'])},{j(meta)});")
def hashes():
    return run("SET timezone='UTC';SELECT md5(jsonb_agg(to_jsonb(p) ORDER BY output_number)::text) FROM public.platform_outputs p; SELECT md5(jsonb_agg(to_jsonb(s) ORDER BY airtable_record_id)::text) FROM public.carousel_slides s;")
before=hashes()
test=SQL
for x in scope:
    n=x["output_number"]
    row=run(f"SET timezone='UTC';SELECT md5(to_jsonb(p)::text) FROM public.platform_outputs p WHERE output_number={n};")
    slides=run(f"SET timezone='UTC';SELECT md5(jsonb_agg(to_jsonb(s) ORDER BY current_order,airtable_record_id)::text) FROM public.carousel_slides s WHERE fields->'PO_Output_ID' @> '[{n}]'::jsonb;")
    test=test.replace(x["row_hash"],row).replace(x["slide_hash"],slides)
assert 'output revision changed 8138' in run(SQL,False);assert hashes()==before
last=scope[-1]["slides"][-1]["family"]
run(f"UPDATE public.media_assets SET do_not_use=true WHERE airtable_record_id={q(last)};")
assert 'original source changed 9905/4' in run(test,False);assert hashes()==before
run(f"UPDATE public.media_assets SET do_not_use=false WHERE airtable_record_id={q(last)};")
run(test)
assert run("""SELECT count(*) FROM public.platform_outputs WHERE selected_assets->>'authority'='legacy_approved_slide_reconstruction' AND selected_assets->'selected_clips'=render_clip_list AND selected_assets_text=selected_assets::text AND render_clip_list_text=render_clip_list::text AND selected_assets->>'publication_authorized'='false' AND publish_retry_eligible=false AND scheduled_post_date='2026-11-23T10:30:00Z' AND studio_scheduled_at=scheduled_post_date AND error_messages->>'Publish_Attempt_Count'='2';""")=="8"
assert run("""SELECT count(*) FROM public.carousel_slides WHERE fields ? 'Google Drive File ID' AND fields ? 'Asset_Family_Key' AND fields->'Studio_3096_Legacy_Approved_Gallery_Provenance_v1'->>'publication_authorized'='false' AND ig_child_container_id IS NOT DISTINCT FROM fields->>'IG_Child_Container_ID';""")=="40"
after=hashes();assert 'output revision changed 8138' in run(test,False);assert hashes()==after
print("Eight reconstructed approved manifests, forty source links, late rollback, immutable publish state and replay rejection: PASS")
