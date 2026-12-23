"""Disposable synthetic atomic commit fixtures; never connect to live project."""
import hashlib,json,sys
from pathlib import Path
PINS=json.loads(r'''{"2670":{"key":"recWibsOFxV9a6ie4","request_key":"recg5YM0NKwl8aVZ7","voice":"hv8WzBOrsvuSUeIQGOCM","parent":"49220797-d2f8-41a6-8724-600c3174f119","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","request":"bccbbf59-252f-46f9-a0ae-e76062c15681","job":"spj-25cd8baf731b","lease":"tts-lease:1797987880671:635332330b6a:2d6cd3b3bcd4459b","notes_md5":"046bd2fc780ab76bdd20bd75eef59633","script_sha256":"5306df17852c72537cf523942f5af511415ed18701bf9f60265c15e21800b638","scene_count":6,"missing":[2,3,4,5,6],"candidates":[{"scene":1,"date_unix":1797987910,"request_id":"aSSce97XenlCzfGzdYXl","text_sha256":"bdfb4de3e535e3f8652d3614cec3cb87d877fa1214151e6a3ec6cbab0d9adb25","history_item_id":"XhXLYKxcIFGVPUXsouIh"}],"ambiguous":[],"idea":"42960626-72a3-43f4-82c1-a87ca61076f9","idea_key":"recsNnXfTNitgTQDR","outputs":{"21bca815-f312-4733-8b1a-d919087811f9":{"number":13890,"platform":"Instagram","kind":"Reel","render":null,"publish":"Not Ready","dest":"97cc1291-4e8c-49f7-a015-6a13d6b39118","slot":"2027-01-06T13:35:00+00:00"},"d7bf73e5-20aa-40c2-85e3-3d073a10601d":{"number":13891,"platform":"Facebook","kind":"Reel","render":null,"publish":"Not Ready","dest":"5fc4f204-5794-46ca-8e0c-12c85d944058","slot":"2027-01-01T00:33:00+00:00"},"6cc0ba30-909f-456c-9560-f11dfcc394ae":{"number":13892,"platform":"TikTok","kind":"Video Draft","render":null,"publish":"Not Ready","dest":"c81b12ed-4ca2-40ab-8dbf-ffe850998ad0","slot":"2026-12-23T01:27:00+00:00"},"047cd3b0-74ad-4f71-ab67-9fdec5e995db":{"number":13893,"platform":"YouTube","kind":"Short","render":null,"publish":"Not Ready","dest":"319ac233-a5fc-4853-820a-9a1aedb36ccd","slot":"2027-01-20T03:01:00+00:00"},"4588fd9d-9572-48cc-8e5d-80b97ecde040":{"number":13894,"platform":"Instagram","kind":"Story","render":"Ready for Render","publish":"Ready to Publish","dest":"f696b016-3272-43ee-a8cd-d535bfba19fd","slot":"2027-01-06T13:45:00+00:00"},"b8a4be9e-6fae-4bf9-a738-3bea716e8e7f":{"number":13895,"platform":"Facebook","kind":"Story","render":"Ready for Render","publish":"Ready to Publish","dest":"e9f90918-7c87-4142-91d9-e476b641e82d","slot":"2027-01-01T00:43:00+00:00"}}}}''')
ROOT=Path(sys.argv[1]);n=sys.argv[2];work=Path(sys.argv[3]);work.mkdir(parents=True,exist_ok=True)
p=PINS[n];P=p["parent"];R=p["request"];I=p["idea"];PROFILE=p["profile"];KEY="studio_4874_authorized_measured_narration_v1"
LKEY="SM_4874_Missing_Narration_Scenes_v1";AUTH="owner_authorized_5_confirmed_missing_c2670_scenes"
T="2026-12-23T04:00:00+00:00";script="fixture original words";old="original fixture note";new="measured fixture note"
def j(v):return "'"+json.dumps(v,separators=(",",":")).replace("'","''")+"'::jsonb"
def q(v):return "NULL" if v is None else "'"+str(v).replace("'","''")+"'"
def h(v):return hashlib.sha256(v.encode()).hexdigest()
lease=p["lease"];count=p["scene_count"];total=count*5
receipts=[None]*count;paid={}
for x in p["candidates"]:
    rec={**x,"provider":"elevenlabs","requested_voice_id":p["voice"],"audio_sha256":"a"*64,"origin":"original_history"}
    receipts[x["scene"]-1]=rec
rejected=None
if n=="2633":
    receipts[2]={"provider":"elevenlabs","requested_voice_id":p["voice"],"history_item_id":"I8OxlbivCrJT0NDFnhmZ","request_id":"LLxvArbQD8JnMzQBywcA","audio_sha256":"a"*64,"origin":"original_history"}
    rejected={"history_item_id":"NIvCl1fB2d1yviEOXfn3","reason":"original_p2_quiet_retry_below_minus18"}
for x in p["missing"]:
    rec={"provider":"elevenlabs","requested_voice_id":p["voice"],"origin":AUTH,"history_item_id":"fixture_history_"+str(x),"request_id":"fixture_request_"+str(x),"audio_sha256":"d"*64}
    receipts[x-1]=rec;paid[str(x)]={"state":"received","receipt":rec}
ledger={"authorization":AUTH,"parent":P,"request":R,"job":p["job"],"voice":p["voice"],"original_lease":lease,"script_sha256":h(script),"authorized_scenes":p["missing"],"scenes":paid}
receipt={"version":1,"provider":"elevenlabs","content_id":p["key"],"profile_id":PROFILE,"voice_id":p["voice"],
         "script_sha256":h(script),"timeline_sha256":"b"*64,"audio_sha256":"c"*64,"attempt":lease,
         "provider_receipts":receipts,"file_id":"fixture_existing_audio","url":"https://example.invalid/fixture"}
f={"Voiceover_URL":receipt["url"],"Voiceover_Google_Drive_File_ID":receipt["file_id"],"Voiceover_Normalization_Details":"fixture\n[runner-narration-v1] "+json.dumps(receipt),
   "Voiceover_Normalized_At":T,"Voiceover_Render_Volume":"1","Voiceover_Normalization_Status":"Normalized","Voiceover_Duration_Seconds":total,"Voiceover_Status":"Generated","Content_Duration":total}
stage={"schema":1,"state":"staged","producer_job":p["job"],"parent_id":P,"request_id":R,"idea_id":I,"profile_id":PROFILE,
       "original_lease":lease,"original_notes_sha256":h(old),"source_script_sha256":h(script),"request_revision":T,"parent_revision":T,"idea_revision":T,"stage_revision":T,
       "new_notes":new,"new_notes_sha256":h(new),"new_timeline_sha256":"b"*64,"audio_sha256":"c"*64,"audio_bytes":123,"original_provider_receipts":receipts,
       "history_readback":[{"scene":x+1,"history_item_id":rec["history_item_id"],"request_id":rec["request_id"],"history_audio_sha256":"e"*64} for x,rec in enumerate(receipts)],
       "authorized_scene_ledger":ledger,"rejected_quiet_retry":rejected,"duration_seconds":total,"timeline_seconds":total,"scene_count":count,"scene_durations":[5]*count,
       "final_parent_fields":f,"output_revisions":[],"destination_revisions":[]}
sql=(ROOT/f"repair/sql/issue4874-c{n}-authorized-narration-commit-v2.sql").read_text().replace(p["script_sha256"],h(script)).replace(p["notes_md5"],hashlib.md5(old.encode()).hexdigest())
inserts=[]
for oid,v in p["outputs"].items():
    future=v["slot"] if v["number"]==13892 else "2099"+v["slot"][4:];sql=sql.replace(v["slot"],future)
    stage["output_revisions"].append({"id":oid,"updated_at":T,"num":v["number"],"platform":v["platform"],"route":v["kind"],"render":v["render"],"publish":v["publish"]})
    stage["destination_revisions"].append({"id":v["dest"],"updated_at":T,"output_id":oid,"scheduled_at":future})
    inserts.append(f"insert into platform_outputs(id,output_number,content_item_id,content_profile_id,platform,studio_output_type,output_status,review_status,render_status,publish_status,do_not_publish,auto_publish_enabled,error_messages,updated_at) values ({q(oid)},{v['number']},{q(P)},{q(PROFILE)},{q(v['platform'])},{q(v['kind'])},'In Production','Pending Review',{q(v['render'])},{q(v['publish'])},false,false,{j({'preserved':'yes','Target_Final_Length':10})},{q(T)});")
    inserts.append(f"insert into production_request_outputs values ({q(v['dest'])},{q(R)},{q(P)},{q(oid)},true,{q(future)},{q(T)});")
schema="""create table production_requests(id uuid primary key,airtable_record_id text,promoted_content_item_id uuid,idea_candidate_id uuid,request_status text,master_asset_status text,output_plan_status text,variant_status text,production_job jsonb,output_plan jsonb,production_notes text,updated_at timestamptz);
create table content_items(id uuid primary key,airtable_record_id text,content_number integer,content_profile_id uuid,production_request_id uuid,voiceover_status text,extras jsonb,updated_at timestamptz);
create table idea_candidates(id uuid primary key,airtable_record_id text,status text,content_profile_id uuid,payload jsonb,updated_at timestamptz);
create table platform_outputs(id uuid primary key,output_number integer,content_item_id uuid,content_profile_id uuid,platform text,studio_output_type text,output_status text,render_status text,review_status text,publish_status text,platform_publish_response jsonb,publish_asset_url text,publish_hold_reason text,publish_hold_source text,do_not_publish boolean,auto_publish_enabled boolean,test_run_id text,remotion_job_id text,scheduled_post_date timestamptz,studio_scheduled_at timestamptz,youtube_scheduled_publish_at timestamptz,published_at timestamptz,platform_post_url text,production_approved_at timestamptz,final_file_url text,studio_preview_url text,publish_hold_set_at timestamptz,publish_hold_released_at timestamptz,error_messages jsonb,updated_at timestamptz);
create table production_request_outputs(id uuid primary key,production_request_id uuid,content_item_id uuid,platform_output_id uuid,enabled boolean,scheduled_at timestamptz,updated_at timestamptz);
create table studio_render_claims_4403(output_id uuid,state text);
"""
extras={"Voiceover_Normalization_Details":lease,"Voiceover_Script":script,"Voice_ID":p["voice"],"preserved":"yes",KEY:stage,LKEY:ledger}
job={"job_id":p["job"],"step":"escalated","error":"voiceover_claim_or_attempt_reconciliation_required"}
initial=[f"insert into production_requests values ({q(R)},{q(p['request_key'])},{q(P)},{q(I)},'Promoted','Ready','Ready','Ready',{j(job)},{j({'items':[{}]*6})},{q(old)},{q(T)});",
         f"insert into content_items values ({q(P)},{q(p['key'])},{n},{q(PROFILE)},{q(R)},'Ready',{j(extras)},{q(T)});",
         f"insert into idea_candidates values ({q(I)},{q(p['idea_key'])},'Promoted',{q(PROFILE)},'{{}}',{q(T)});"]
(work/"fixture.sql").write_text(schema+"\n".join(initial+inserts));(work/"commit.sql").write_text(sql)
(work/"assert_unchanged.sql").write_text("""do $$begin if not exists(select 1 from content_items where voiceover_status='Ready') or not exists(select 1 from production_requests where production_notes='original fixture note') or exists(select 1 from platform_outputs where error_messages->>'Target_Final_Length'<>'10') then raise exception 'partial mutation'; end if; end$$;""")
(work/"assert_committed.sql").write_text(f"""do $$begin if not exists(select 1 from content_items where voiceover_status='Generated' and extras->'{KEY}'->>'state'='committed' and extras->>'preserved'='yes' and extras->'{LKEY}'->'scenes'={j(paid)}) or not exists(select 1 from production_requests where production_notes='measured fixture note' and production_job->>'step'='escalated') or (select count(*) from platform_outputs where studio_output_type<>'Story' and error_messages->>'Target_Final_Length'='{total}' and error_messages->>'preserved'='yes')<>4 or (select count(*) from platform_outputs where studio_output_type='Story' and error_messages->>'Target_Final_Length'='10')<>2 or (select count(*) from production_request_outputs where scheduled_at is not null)<>6 then raise exception 'commit parity failed'; end if; end$$;""")
