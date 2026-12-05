"""Isolated PostgreSQL fixture; never connects to production."""
import json, pathlib, re, subprocess
SQL=pathlib.Path("repair/sql/issue3096-10204-original-slide-provenance.sql").read_text()
scope=json.loads(re.search(r"\$scope\$(.*?)\$scope\$",SQL,re.S).group(1))
assert [x["order"] for x in scope]==[1,2,3,4]
assert len({x["family"] for x in scope})==4
def run(sql, expect=True):
    proc=subprocess.run(["psql","-X","-v","ON_ERROR_STOP=1","-Atq"],input=sql,text=True,capture_output=True)
    if (proc.returncode==0)!=expect:
        raise AssertionError(proc.stderr[-2000:])
    return proc.stdout.strip()
def j(x):
    return "'"+json.dumps(x,separators=(",",":")).replace("'","''")+"'::jsonb"
run("""
CREATE TABLE public.platform_outputs(id uuid PRIMARY KEY,output_number integer,airtable_record_id text,platform text,platform_output_type text,review_status text,output_status text,aspect_ratio text,selected_clip_count integer,image_count integer,published_at timestamptz,platform_post_url text,platform_publish_response jsonb,platform_publish_response_text text,publish_hold_reason text,do_not_publish boolean,test_run_id text,ig_carousel_status text,error_messages jsonb,content_item_id uuid,content_profile_id uuid,selected_assets jsonb,render_clip_list jsonb,scheduled_post_date timestamptz,updated_at timestamptz);
CREATE TABLE public.carousel_slides(id uuid PRIMARY KEY,airtable_record_id text UNIQUE,current_order integer,deleted_from_carousel boolean,fields jsonb,ig_child_container_id text,updated_at timestamptz);
CREATE TABLE public.media_assets(airtable_record_id text PRIMARY KEY,active boolean,do_not_use boolean,asset_status text,google_drive_file_id text,metadata jsonb);
""")
for n,rid,uid,platform,typ in [(10204,"rec0zq77NEKd3tB6Q","779bfb3e-f60b-45a2-8069-b3d5229039d5","Instagram","Instagram Carousel"),(10205,"rec5bIppB59ZOoqAR","c7d2cad9-0168-4985-a5b7-8890bd81c8ac","Facebook","Facebook Photo Set")]:
    clips=[]
    for x in scope:
        i=x["order"]
        url=f"https://media.chicagoshining.com/studio/previews/lettered/{rid}/{i-1}.jpg"
        clips.append(dict(order=i,url=url,mediaAssetRecordId=x["family"],googleDriveFileId=x["drive"],source_asset_id=x["source"],source="studio_platform_variant",aspect_ratio="4:5"))
        fields={"Platform Output":[rid],"PO_Output_ID":[n],"Slide Number":i,"Final Image URL":url,"Asset_4x5_Public_URL":url,"Review Status":"Final Approved","Shared_Asset_Approved":True,"Asset_4x5_Public_Status":"Ready"}
        child=x["child"] if n==10204 else None
        if n==10204:fields["IG_Child_Container_ID"]=child
        else:fields.update({"Google Drive File ID":x["drive"],"Asset_Family_Key":x["family"]})
        slide=x["slide"] if n==10204 else x["sibling"]
        run(f"INSERT INTO public.carousel_slides VALUES ('00000000-0000-4000-8000-{n:05d}{i:07d}','{slide}',{i},false,{j(fields)},"+("'"+child+"'" if child else "NULL")+",'2026-11-12T00:00:00Z');")
        if n==10204:
            meta={"rights_status":"Owned","content_profile_airtable_id":"recgtK8Z7eNADNtVy","studio_transfer_id":"ITEM4-VARIANT-fill-crop-v2-recwhq9nIaFUMP7IB-"+x["source"]+"-4x5"}
            run(f"INSERT INTO public.media_assets VALUES ('{x['family']}',true,false,'Available','{x['drive']}',{j(meta)});")
    selected={"selected_clips":clips,"production_request_record_id":"recwhq9nIaFUMP7IB","authority":"studio_owner_uploaded_exact_source"}
    bag={"IG_Carousel_Parent_Container_ID":"18131989315783117","Review_Decision_At":"2026-11-10T13:57:40.377Z"}
    run(f"INSERT INTO public.platform_outputs (id,output_number,airtable_record_id,platform,platform_output_type,review_status,output_status,aspect_ratio,selected_clip_count,image_count,do_not_publish,ig_carousel_status,error_messages,content_item_id,content_profile_id,selected_assets,render_clip_list,scheduled_post_date,updated_at) VALUES ('{uid}',{n},'{rid}','{platform}','{typ}','Approved','Approved for Publishing','4:5',4,4,false,'Parent Ready',{j(bag)},'6f7d8372-8d1f-48b1-b333-eef0faccb0ad','63c2e81b-0cd1-423d-a033-11366e69bdee',{j(selected)},{j(clips)},'2026-11-23T16:30:00Z','2026-11-10T04:57:03Z');")
def hashrow():
    return run("SET timezone='UTC'; SELECT md5(to_jsonb(p)::text) FROM public.platform_outputs p WHERE output_number=10204;")
def hashslides(n):
    return run(f"SET timezone='UTC'; SELECT md5(jsonb_agg(to_jsonb(s) ORDER BY current_order,airtable_record_id)::text) FROM public.carousel_slides s WHERE fields->'PO_Output_ID' @> '[{n}]'::jsonb;")
h=hashrow(); a=hashslides(10204); b=hashslides(10205)
# Production hash checks are immutable; only the isolated fixture rewrites hashes.
assert "20358feae1c270017d89eeef135afec2" in SQL
test=SQL.replace("20358feae1c270017d89eeef135afec2",h).replace("43cac6d94962fd858dd7927be62b4e03",a).replace("437b23f313d4d3626b22af01c69a7906",b)
run(SQL,False)
# A late-source failure must roll back prior updates in the same transaction.
run("UPDATE public.media_assets SET do_not_use=true WHERE airtable_record_id='recptjxoicIDHqfv4';")
run(test,False)
assert hashrow()==h and hashslides(10204)==a and hashslides(10205)==b
run("UPDATE public.media_assets SET do_not_use=false WHERE airtable_record_id='recptjxoicIDHqfv4';")
run(test)
assert hashrow()==h and hashslides(10205)==b
assert run("""SELECT count(*) FROM public.carousel_slides WHERE fields->'PO_Output_ID' @> '[10204]'::jsonb AND fields ? 'Google Drive File ID' AND fields ? 'Asset_Family_Key' AND fields->'Studio_3096_Original_Provenance_Repair_v1'->>'publication_authorized'='false' AND ig_child_container_id=fields->>'IG_Child_Container_ID';""")=="4"
after=hashslides(10204);run(test,False);assert hashslides(10204)==after
print("Exact four-slide original provenance, late failure rollback, no output or sibling mutation, and no replay: PASS")
