\set ON_ERROR_STOP on
\ir ../migrations/20261213_la_failed_share_3094.sql
BEGIN;
DO $test$
DECLARE a uuid:='90000000-0000-4000-8000-000000000001'; b uuid:='90000000-0000-4000-8000-000000000002';
 ca uuid:='90000000-0000-4000-8000-000000000003'; cb uuid:='90000000-0000-4000-8000-000000000004';
 parent uuid:='90000000-0000-4000-8000-000000000005';
 ja text:='job-20261213085836-5320081f-c0fbdafb25caea91a34ff5b4b147f936';
 jb text:='job-20261213090012-ea007a11-29d260189ac5e3eddf532d993649f12e';
 g text:=parent::text||'|equivalent|9:16'; ha text:='9bece786bcf9fe812438336212823c708fb3907f3cb83cebbf29109496eefc98';
 pa jsonb:='{"filename":"a.mp4","voiceoverText":"LA Broadway"}'; pb jsonb:='{"filename":"b.mp4","voiceoverText":"LA Broadway"}';
 proofa jsonb; proofb jsonb; src jsonb; dst jsonb; oldclaim jsonb; r jsonb; hold text:='Recovery fanout requires separate safety verification before publishing.';
BEGIN
 proofa:=jsonb_build_object('ok',true,'status','completed','claim_id',ca,'job_id',ja,'artifact',jsonb_build_object('sha256',ha,'size_bytes',6469514));
 proofb:=jsonb_build_object('ok',true,'schema','studio.selected-photo-terminal.1','status','failed','claim_id',cb,'job_id',jb,'artifact',NULL);
 INSERT INTO public.platform_outputs(id,content_item_id,airtable_record_id,render_status,output_status,publish_status,do_not_publish,publish_hold_reason,output_filename,remotion_props,aspect_ratio,remotion_job_id,final_file_storage_status,final_file_url,studio_preview_url,error_messages)
 VALUES(a,parent,'recWPoXPAsoNc7IfG','Rendered','Ready for Review','Not Ready',true,hold,'a.mp4',pa,'9:16',ja,'Uploaded','https://drive.google.com/file/d/fixture/view','https://media.example/fixture',
 jsonb_build_object('Composition_ID','test','Remotion_Status_URL','status-a','Render_Server_URL','render-a','Final_File_ID','fixture','Studio_Preview_R2_Key','fixture',
 'Studio_R4_Render_Claim_4403',jsonb_build_object('claim_id',ca,'job_id',ja,'state','settled','status_url','status-a'),
 'Studio_Media_Contract_Receipt_JSON',jsonb_build_object('job_id',ja,'renderer_terminal_proof',proofa,'sha256',ha,'size_bytes',6469514,'preview_url','https://media.example/fixture','r2_preview_proof',jsonb_build_object('key','fixture')))),
 (b,parent,'recnWxa7Hf3wJYxi2','Failed','In Production','Not Ready',true,hold,'b.mp4',pb,'9:16',jb,NULL,NULL,NULL,
 jsonb_build_object('Composition_ID','test','Remotion_Status_URL','status-b','Render_Server_URL','render-b','Studio_R4_Render_Claim_4403',jsonb_build_object('claim_id',cb,'job_id',jb,'state','settled','status_url','status-b')));
 SELECT to_jsonb(o) INTO src FROM public.platform_outputs o WHERE id=a;
 SELECT to_jsonb(o) INTO dst FROM public.platform_outputs o WHERE id=b;
 INSERT INTO public.studio_render_claims_4403(claim_id,output_id,group_key,source_snapshot,payload,state,attached_at,settled_at,job_id,status_url,render_url,terminal_proof,artifact_reservation,qa_checked_at,qa_receipt)
 VALUES(ca,a,g,public.studio_4403_render_source(src),pa,'settled',now(),now(),ja,'status-a','render-a',proofa,jsonb_build_object('drive_id','fixture'),NULL,NULL),
 (cb,b,g,public.studio_4403_render_source(dst),pb,'settled',now(),now(),jb,'status-b','render-b',proofb,NULL,now(),
 jsonb_build_object('status','failure_observed','reason','renderer_terminal_failed','claim_id',cb,'job_id',jb,'output_id',b,'publishing_authorized',false,'creative_approval',false));
 SELECT to_jsonb(c) INTO oldclaim FROM public.studio_render_claims_4403 c WHERE claim_id=cb;
 UPDATE public.platform_outputs SET publish_hold_reason='operator' WHERE id=b;
 r:=public.studio_4403_share_render(a,b,src,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=b),g);
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'operator hold bypass'; END IF;
 UPDATE public.platform_outputs SET publish_hold_reason=hold WHERE id=b;
 UPDATE public.studio_render_claims_4403 SET payload=pb||'{"voiceoverText":"wrong"}' WHERE claim_id=cb;
 r:=public.studio_4403_share_render(a,b,src,(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=b),g);
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'different render accepted'; END IF;
 UPDATE public.studio_render_claims_4403 SET payload=pb WHERE claim_id=cb;
 SELECT to_jsonb(o) INTO dst FROM public.platform_outputs o WHERE id=b;
 r:=public.studio_4403_share_render(a,b,src,dst,g);
 IF r->>'accepted' IS DISTINCT FROM 'true' OR r->'output'->>'render_status' IS DISTINCT FROM 'Rendered'
 OR r->'output'->>'output_status' IS DISTINCT FROM 'Ready for Review' OR r->'output'->>'publish_status' IS DISTINCT FROM 'Not Ready'
 OR r->'output'->'do_not_publish' IS DISTINCT FROM 'true'::jsonb OR r->'output'->>'publish_hold_reason' IS DISTINCT FROM hold
 OR r->'output'->>'remotion_job_id' IS NOT NULL OR r->'output'->'error_messages'->>'Studio_R4_Render_Claim_4403' IS NOT NULL
 OR r->'output'->'error_messages'->'Studio_3094_Failed_Render_Recovery'->>'claim_id' IS DISTINCT FROM cb::text
 OR NOT EXISTS(SELECT 1 FROM public.studio_shared_render_qa_4403 WHERE target_id=b AND source_claim_id=ca)
 THEN RAISE EXCEPTION 'exact recovery failed %',r; END IF;
 IF (SELECT to_jsonb(c) FROM public.studio_render_claims_4403 c WHERE claim_id=cb) IS DISTINCT FROM oldclaim
 OR (SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id=a) IS DISTINCT FROM src
 THEN RAISE EXCEPTION 'source or failed claim mutated'; END IF;
 r:=public.studio_4403_share_render(a,b,src,dst,g);
 IF r->>'accepted' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'duplicate recovery accepted'; END IF;
END $test$;
ROLLBACK;
SELECT '3094_LA_FAILED_SHARE_PASS' AS proof;
