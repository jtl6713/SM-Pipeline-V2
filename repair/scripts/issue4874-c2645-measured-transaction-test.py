"""Generate disposable PostgreSQL fixture for exact C2645 transaction contract.
Never execute against a real project. Synthetic script/lease hashes replace only
the corresponding two hard-coded evidence literals in the test copy.
"""
import hashlib,json,re,sys
from pathlib import Path
ROOT=Path(sys.argv[1])
tx=ROOT/"repair/sql/issue4874-c2645-measured-narration-commit.sql"
work=Path(sys.argv[2]);work.mkdir(parents=True,exist_ok=True)
P="8aa53636-c01b-4c77-88cc-5041ee59c6d3";R="311b34ad-457f-4c72-be2a-b7792212a89c";I="3c22f263-37cd-44b4-a638-77a77f5b773a";PROFILE="aa4b857d-e588-46aa-97ba-77cdd3c25dff"
KEY="studio_c2645_measured_narration_recovery_v1";T="2026-12-22T23:00:00+00:00"
def js(v):return "'"+json.dumps(v,separators=(",",":")).replace("'","''")+"'::jsonb"
def st(v):return "'"+str(v).replace("'","''")+"'"
def h(v):return hashlib.sha256(v.encode()).hexdigest()
outputs=[
("2d5c1454-4846-480e-b66d-b19621593d84",13740,"Instagram","Reel","2027-01-08T16:35:00Z"),
("e56c8992-a087-409c-a7b2-69757c5bfc23",13741,"Facebook","Reel","2026-12-31T16:35:00Z"),
("8be4fbf0-1dac-484f-bad3-79b9b3daeb4b",13742,"TikTok","Video Draft","2027-01-21T06:15:00Z"),
("fd7d12a9-4411-484f-be91-fef524c740a5",13743,"YouTube","Short","2026-12-23T16:30:00Z"),
("48354779-3d94-405e-b1d2-9525ec7c05e3",13744,"Instagram","Story","2027-01-08T16:45:00Z"),
("1977dfa2-467c-4a03-bfa8-9da0979752dc",13745,"Facebook","Story","2026-12-31T16:45:00Z")]
lease="fixture-lease";script="fixture-original-words";old="original fixture note";new="measured fixture note"
receipts=[{"request_id":str(i),"history_item_id":str(i),"audio_sha256":"a"*64} for i in range(7)]
receipt={"version":1,"provider":"elevenlabs","content_id":"recfWCUmhh5Kgk0I9","profile_id":PROFILE,"voice_id":"hv8WzBOrsvuSUeIQGOCM",
         "script_sha256":h(script),"timeline_sha256":"b"*64,"audio_sha256":"c"*64,"attempt":lease,
         "provider_receipts":receipts,"file_id":"fixture_existing_audio","url":"https://example.invalid/fixture"}
f={"Voiceover_URL":receipt["url"],"Voiceover_Google_Drive_File_ID":receipt["file_id"],"Voiceover_Normalization_Details":"fixture\n[runner-narration-v1] "+json.dumps(receipt),
   "Voiceover_Normalized_At":T,"Voiceover_Render_Volume":"1","Voiceover_Normalization_Status":"Normalized","Voiceover_Duration_Seconds":33.11,"Voiceover_Status":"Generated","Content_Duration":33.11}
stage={"schema":1,"state":"staged","producer_job":"spj-054854ccfada","parent_id":P,"request_id":R,"idea_id":I,"profile_id":PROFILE,
       "original_lease":lease,"original_notes_sha256":h(old),"source_script_sha256":h(script),"request_revision":T,"parent_revision":T,"idea_revision":T,"stage_revision":T,
       "new_notes":new,"new_notes_sha256":h(new),"new_timeline_sha256":"b"*64,"audio_sha256":"c"*64,"audio_bytes":123,"original_provider_receipts":receipts,
       "duration_seconds":33.11,"timeline_seconds":33.11,"scene_count":7,"scene_durations":[4.73]*7,"final_parent_fields":f,
       "output_revisions":[],"destination_revisions":[]}
sql=tx.read_text().replace("1f52cd1e687317bd0ca96f4bedef22d6e1ef95359ce8a3795b28a3ae24a665e2",h(lease)).replace("df36d2f8d032c6d0dbce195a4ade6082babd84c05d67ec765b0944d4da945d02",h(script))
inserts=[]
for j,(oid,num,platform,route,slot) in enumerate(outputs):
    future="2099"+slot[4:];sql=sql.replace(slot,future)
    did=f"11111111-1111-4111-8111-{j+1:012d}"
    stage["output_revisions"].append({"id":oid,"updated_at":T,"num":num,"platform":platform,"route":route})
    stage["destination_revisions"].append({"id":did,"updated_at":T,"output_id":oid,"scheduled_at":future})
    inserts.append(f"insert into platform_outputs(id,output_number,content_item_id,content_profile_id,platform,studio_output_type,output_status,review_status,do_not_publish,auto_publish_enabled,error_messages,updated_at) values ({st(oid)},{num},{st(P)},{st(PROFILE)},{st(platform)},{st(route)},'In Production','Pending Review',false,false,{js({'preserved':'yes','Target_Final_Length':10})},{st(T)});")
    inserts.append(f"insert into production_request_outputs values ({st(did)},{st(R)},{st(P)},{st(oid)},true,{st(future)},{st(T)});")
schema="""create table production_requests(id uuid primary key,airtable_record_id text,promoted_content_item_id uuid,idea_candidate_id uuid,request_status text,master_asset_status text,output_plan_status text,variant_status text,production_job jsonb,output_plan jsonb,production_notes text,updated_at timestamptz);
create table content_items(id uuid primary key,airtable_record_id text,content_number integer,content_profile_id uuid,production_request_id uuid,voiceover_status text,extras jsonb,updated_at timestamptz);
create table idea_candidates(id uuid primary key,airtable_record_id text,status text,content_profile_id uuid,payload jsonb,updated_at timestamptz);
create table platform_outputs(id uuid primary key,output_number integer,content_item_id uuid,content_profile_id uuid,platform text,studio_output_type text,output_status text,render_status text,review_status text,do_not_publish boolean,auto_publish_enabled boolean,test_run_id text,remotion_job_id text,scheduled_post_date timestamptz,studio_scheduled_at timestamptz,youtube_scheduled_publish_at timestamptz,published_at timestamptz,platform_post_url text,production_approved_at timestamptz,final_file_url text,studio_preview_url text,publish_hold_set_at timestamptz,publish_hold_released_at timestamptz,error_messages jsonb,updated_at timestamptz);
create table production_request_outputs(id uuid primary key,production_request_id uuid,content_item_id uuid,platform_output_id uuid,enabled boolean,scheduled_at timestamptz,updated_at timestamptz);
create table studio_render_claims_4403(output_id uuid,state text);
"""
extras={"Voiceover_Normalization_Details":lease,"Voiceover_Script":script,"Voice_ID":"hv8WzBOrsvuSUeIQGOCM","preserved":"yes",KEY:stage}
job={"job_id":"spj-054854ccfada","step":"escalated","error":"voiceover_claim_or_attempt_reconciliation_required"}
initial=[f"insert into production_requests values ({st(R)},'recNWDMB2dIIKChtH',{st(P)},{st(I)},'Promoted','Ready','Ready','Ready',{js(job)},{js({'items':[{}]*6})},{st(old)},{st(T)});",
         f"insert into content_items values ({st(P)},'recfWCUmhh5Kgk0I9',2645,{st(PROFILE)},{st(R)},'Ready',{js(extras)},{st(T)});",
         f"insert into idea_candidates values ({st(I)},'recJq5yUAnn4zV3xz','Promoted',{st(PROFILE)},'{{}}',{st(T)});"]
(work/"fixture.sql").write_text(schema+"\n".join(initial+inserts))
(work/"commit.sql").write_text(sql)
(work/"assert_unchanged.sql").write_text("""do $$begin if not exists(select 1 from content_items where voiceover_status='Ready') or not exists(select 1 from production_requests where production_notes='original fixture note') or exists(select 1 from platform_outputs where error_messages->>'Target_Final_Length'<>'10') then raise exception 'partial mutation'; end if; end$$;""")
(work/"assert_committed.sql").write_text("""do $$begin if not exists(select 1 from content_items where voiceover_status='Generated' and extras->'studio_c2645_measured_narration_recovery_v1'->>'state'='committed' and extras->>'preserved'='yes') or not exists(select 1 from production_requests where production_notes='measured fixture note' and production_job->>'step'='escalated') or (select count(*) from platform_outputs where studio_output_type<>'Story' and error_messages->>'Target_Final_Length'='33.11' and error_messages->>'preserved'='yes')<>4 or (select count(*) from platform_outputs where studio_output_type='Story' and error_messages->>'Target_Final_Length'='10')<>2 or (select count(*) from production_request_outputs where scheduled_at is not null)<>6 then raise exception 'commit parity failed'; end if; end$$;""")
