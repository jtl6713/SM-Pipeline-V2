-- #2959: generated columns are undefined in BEFORE UPDATE. Keep all base-column
-- comparisons and the protected RPC's post-update comparison unchanged.
CREATE OR REPLACE FUNCTION public.studio_4891_guard_staged_narration()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE l public.factory_narration_render_4891%ROWTYPE; r public.factory_narration_correction_4891%ROWTYPE;
 allowed constant text[]:=ARRAY['output_status','review_status','output_caption','output_hashtags','final_file_url','studio_preview_url',
 'publish_asset_url','remotion_job_id','remotion_props','output_filename','error_messages','updated_at'];
BEGIN
 IF OLD.error_messages->'Studio_Narration_Correction_4891'->>'state' IS DISTINCT FROM 'held_pending_narration' THEN RETURN NEW; END IF;
 IF NEW IS NOT DISTINCT FROM OLD THEN RETURN NEW; END IF;
 SELECT * INTO r FROM public.factory_narration_correction_4891 WHERE output_id=OLD.id;
 SELECT * INTO l FROM public.factory_narration_render_4891 WHERE revision_id=r.revision_id;
 IF r.state='owner_discarded'
 AND r.revision_id::text=OLD.error_messages->'Studio_Narration_Correction_4891'->>'revision_id'
 AND (l.revision_id IS NULL OR l.state='owner_discarded')
 AND NEW.output_status='Skipped' AND NEW.review_status='Skipped'
 AND NEW.do_not_publish IS TRUE AND NEW.auto_publish_enabled IS FALSE AND NEW.publish_retry_eligible IS FALSE
 AND NEW.error_messages->'Studio_Narration_Correction_4891' =
   (OLD.error_messages->'Studio_Narration_Correction_4891')||'{"state":"owner_discarded"}'::jsonb
 AND NEW.error_messages->'Studio_Factory_Exact_Retirement_2959'->>'output_id'=OLD.id::text
 AND NEW.error_messages->'Studio_Factory_Exact_Retirement_2959'->>'revision_id'=r.revision_id::text
 AND to_jsonb(NEW)-ARRAY['output_status','review_status','publish_retry_eligible','error_messages','updated_at',
   'selected_assets_text','creative_render_manifest_text','render_clip_list_text','remotion_props_text',
   'platform_publish_response_text','insights_metrics_text','production_request_output_text','home_failure_candidate']
   =to_jsonb(OLD)-ARRAY['output_status','review_status','publish_retry_eligible','error_messages','updated_at',
   'selected_assets_text','creative_render_manifest_text','render_clip_list_text','remotion_props_text',
   'platform_publish_response_text','insights_metrics_text','production_request_output_text','home_failure_candidate']
 AND NEW.error_messages-ARRAY['Studio_Narration_Correction_4891','Studio_Factory_Exact_Retirement_2959']
   =OLD.error_messages-ARRAY['Studio_Narration_Correction_4891','Studio_Factory_Exact_Retirement_2959']
 THEN RETURN NEW; END IF;
 IF NOT FOUND OR l.state<>'completed' OR l.technical_qa IS NULL OR l.creative_qa IS NULL
 OR to_jsonb(NEW)-allowed IS DISTINCT FROM to_jsonb(OLD)-allowed
 OR NEW.output_status IS DISTINCT FROM 'Ready for Review' OR NEW.review_status IS DISTINCT FROM 'Review Sent'
 OR NEW.output_caption IS DISTINCT FROM r.intent->>'caption' OR NEW.output_hashtags IS DISTINCT FROM r.intent->>'hashtags'
 OR NEW.final_file_url IS DISTINCT FROM 'https://drive.google.com/file/d/'||l.drive_id||'/view'
 OR NEW.studio_preview_url IS DISTINCT FROM 'https://media.chicagoshining.com/'||(l.artifact->'r2'->>'key')
 OR NEW.publish_asset_url IS NOT NULL OR NEW.remotion_job_id IS DISTINCT FROM l.job_id OR NEW.remotion_props IS DISTINCT FROM l.payload
 OR NEW.output_filename IS DISTINCT FROM l.payload->>'filename'
 OR NEW.error_messages IS DISTINCT FROM public.studio_4891_final_bag(OLD.error_messages,r.revision_id,l.binding,l.reservation,l.artifact,l.payload)
 THEN RAISE EXCEPTION '4891 pending narration correction owns selected output' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $function$
;
