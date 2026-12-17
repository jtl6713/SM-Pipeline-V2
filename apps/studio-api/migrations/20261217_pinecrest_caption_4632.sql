-- One bounded metadata correction for the original Pinecrest package.
-- The original Idea direction was copied into the public post-caption field.
-- This function neither requests media work nor changes review/publish state.
BEGIN;
CREATE TABLE IF NOT EXISTS public.studio_4632_pinecrest_caption_audit (
  content_id uuid PRIMARY KEY,
  request_id uuid NOT NULL,
  original_caption text NOT NULL,
  corrected_caption text NOT NULL,
  output_receipts jsonb NOT NULL,
  corrected_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON TABLE public.studio_4632_pinecrest_caption_audit FROM PUBLIC, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.studio_4632_pinecrest_caption_audit_immutable()
RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $audit$
BEGIN
  RAISE EXCEPTION 'pinecrest_caption_audit_is_immutable';
END $audit$;
DROP TRIGGER IF EXISTS pinecrest_caption_audit_immutable ON public.studio_4632_pinecrest_caption_audit;
CREATE TRIGGER pinecrest_caption_audit_immutable BEFORE UPDATE OR DELETE ON public.studio_4632_pinecrest_caption_audit
FOR EACH ROW EXECUTE FUNCTION public.studio_4632_pinecrest_caption_audit_immutable();

CREATE OR REPLACE FUNCTION public.studio_4632_pinecrest_caption_repair(
  p_request_record text, p_parent_record text, p_original_job_id text, p_targets jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
#variable_conflict use_variable
DECLARE
  content_id uuid;
  request_id uuid;
  profile_id uuid;
  old_caption CONSTANT text := 'Showcase a lush botanical escape.';
  new_caption CONSTANT text := 'Pinecrest: Miami’s tropical paradise, where evenings glow under palms and string lights. 🌴 Which scene would you explore first? #Pinecrest #Miami #MiamiShining #ExploreMiami #SouthFlorida';
  p public.production_requests%ROWTYPE;
  c public.content_items%ROWTYPE;
  o public.platform_outputs%ROWTYPE;
  target record;
  proof jsonb;
  receipts jsonb := '[]'::jsonb;
  original_outputs jsonb := '{}'::jsonb;
  affected integer;
BEGIN
  IF coalesce(p_request_record,'') !~ '^rec[A-Za-z0-9]{14}$'
     OR coalesce(p_parent_record,'') !~ '^rec[A-Za-z0-9]{14}$'
     OR coalesce(p_original_job_id,'') !~ '^spj-[a-zA-Z0-9]+$'
     OR jsonb_typeof(p_targets) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_targets)<>6
  THEN RETURN jsonb_build_object('result','blocked','reason','invalid_exact_identity'); END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_targets) x(v) WHERE
       coalesce(v->>'number','') !~ '^[0-9]{1,9}$'
       OR coalesce(v->>'record_id','') !~ '^rec[A-Za-z0-9]{14}$'
       OR (coalesce(v->>'platform',''),coalesce(v->>'kind',''),coalesce(v->>'clips','')) NOT IN (
         ('Facebook','Reel','8'),('TikTok','Video Draft','8'),('YouTube','Short','8'),
         ('Instagram','Reel','8'),('Instagram','Story','1'),('Facebook','Story','1')))
     OR (SELECT count(DISTINCT v->>'number') FROM jsonb_array_elements(p_targets) x(v))<>6
     OR (SELECT count(DISTINCT v->>'record_id') FROM jsonb_array_elements(p_targets) x(v))<>6
     OR (SELECT count(DISTINCT (v->>'platform',v->>'kind')) FROM jsonb_array_elements(p_targets) x(v))<>6
  THEN RETURN jsonb_build_object('result','blocked','reason','invalid_exact_output_set'); END IF;
  -- Parent locks serialize this edit with revisions and FK-backed fanout.
  SELECT * INTO p FROM public.production_requests WHERE airtable_record_id=p_request_record FOR UPDATE;
  IF NOT FOUND OR p.promoted_content_item_id IS NULL
     OR p.request_status IS DISTINCT FROM 'Promoted'
     OR p.production_job->>'job_id' IS DISTINCT FROM p_original_job_id
     OR p.production_job->>'step' IS DISTINCT FROM 'done'
  THEN RETURN jsonb_build_object('result','blocked','reason','request_or_original_job_changed'); END IF;
  request_id := p.id;
  content_id := p.promoted_content_item_id;

  SELECT * INTO c FROM public.content_items WHERE id=content_id FOR UPDATE;
  IF NOT FOUND OR c.airtable_record_id IS DISTINCT FROM p_parent_record
     OR c.production_request_id IS DISTINCT FROM request_id
     OR c.content_profile_id IS NULL OR c.content_title IS DISTINCT FROM 'Pinecrest: Miami''s Tropical Paradise'
  THEN RETURN jsonb_build_object('result','blocked','reason','parent_identity_changed'); END IF;
  profile_id := c.content_profile_id;
  IF EXISTS(SELECT 1 FROM public.studio_4632_pinecrest_caption_audit a WHERE a.content_id=content_id)
  THEN RETURN jsonb_build_object('result','already_recorded'); END IF;
  IF c.extras->>'Caption' IS DISTINCT FROM old_caption
     OR NOT EXISTS(SELECT 1 FROM public.studio_4632_pinecrest_recovery_audit a
                    WHERE a.parent_id=content_id AND a.state='committed')
  THEN RETURN jsonb_build_object('result','blocked','reason','parent_caption_or_audio_proof_changed'); END IF;

  -- Lock and check the exact complete family before touching any row.
  IF (SELECT count(*) FROM public.platform_outputs WHERE content_item_id=content_id) <> 6
  THEN RETURN jsonb_build_object('result','blocked','reason','output_family_changed'); END IF;
  FOR target IN SELECT (v->>'number')::integer AS n, v->>'record_id' AS rid,
       v->>'platform' AS platform, v->>'kind' AS kind, (v->>'clips')::integer AS clips
       FROM jsonb_array_elements(p_targets) x(v) ORDER BY n LOOP
    SELECT * INTO o FROM public.platform_outputs WHERE output_number=target.n FOR UPDATE;
    IF NOT FOUND OR o.airtable_record_id IS DISTINCT FROM target.rid
       OR o.content_item_id IS DISTINCT FROM content_id OR o.content_profile_id IS DISTINCT FROM profile_id
       OR o.platform IS DISTINCT FROM target.platform OR o.studio_output_type IS DISTINCT FROM target.kind
       OR o.output_status IS DISTINCT FROM 'Ready for Review' OR o.render_status IS DISTINCT FROM 'Rendered'
       OR o.review_status IS DISTINCT FROM 'Review Sent' OR o.publish_status IS DISTINCT FROM 'Not Ready'
       OR o.do_not_publish IS DISTINCT FROM false OR o.auto_publish_enabled IS DISTINCT FROM false
       OR o.production_approved_at IS NOT NULL OR o.published_at IS NOT NULL
       OR o.scheduled_post_date IS NOT NULL OR o.studio_scheduled_at IS NOT NULL OR o.youtube_scheduled_publish_at IS NOT NULL
       OR coalesce(o.platform_post_url,'')<>'' OR coalesce(o.publish_hold_reason,'')<>''
       OR coalesce(o.publish_hold_source,'')<>'' OR coalesce(o.test_run_id,'')<>''
       OR coalesce(o.platform_publish_response,'{}'::jsonb)<>'{}'::jsonb
       OR coalesce(o.platform_publish_response_text,'') NOT IN ('','{}')
       OR coalesce(o.error_messages->>'SM_Factory_Supabase_Approval_Receipt','')<>''
       OR coalesce(o.error_messages->>'Studio_Render_Review_Hold_Active','')='true'
       OR coalesce(o.error_messages->>'Studio_Publish_Dispatch_At','')<>''
       OR coalesce(o.error_messages->>'Publish_Started_At','')<>''
       OR coalesce(o.error_messages->>'Publish_Locked_At','')<>''
       OR coalesce(o.error_messages->>'Platform_Post_ID','')<>''
       OR coalesce(o.error_messages->>'Platform_Media_ID','')<>''
       OR coalesce(o.error_messages->>'IG_Story_Container_ID','')<>''
       OR coalesce(o.error_messages->>'IG_Story_Post_ID','')<>''
       OR o.output_caption IS DISTINCT FROM old_caption OR o.selected_clip_count IS DISTINCT FROM target.clips
       OR o.final_file_storage_status IS DISTINCT FROM 'Uploaded'
       OR coalesce(o.final_file_url,'') NOT LIKE 'https://drive.google.com/file/d/%'
       OR coalesce(o.studio_preview_url,'') NOT LIKE 'https://media.chicagoshining.com/studio/previews/%'
       OR coalesce(o.thumbnail_url,'') NOT LIKE 'https://media.chicagoshining.com/%'
    THEN RETURN jsonb_build_object('result','blocked','reason','output_identity_or_review_state_changed','output_number',target.n); END IF;
    proof := CASE jsonb_typeof(o.error_messages->'Studio_Media_Contract_Receipt_JSON')
      WHEN 'object' THEN o.error_messages->'Studio_Media_Contract_Receipt_JSON'
      WHEN 'string' THEN (o.error_messages->>'Studio_Media_Contract_Receipt_JSON')::jsonb
      ELSE NULL END;
    IF proof->>'proof' IS DISTINCT FROM 'render_input_source_identity_plus_encoded_mix_probe'
       OR coalesce(proof->>'sha256','') !~ '^[a-f0-9]{64}$'
       OR proof->>'preview_url' IS DISTINCT FROM o.studio_preview_url
       OR coalesce(proof->>'drive_file_id','')=''
       OR position('/'||(proof->>'drive_file_id')||'/' in o.final_file_url)=0
       OR proof->'r2_preview_proof'->>'sha256' IS DISTINCT FROM proof->>'sha256'
    THEN RETURN jsonb_build_object('result','blocked','reason','render_receipt_changed','output_number',target.n); END IF;
    receipts := receipts || jsonb_build_array(jsonb_build_object('output_number',target.n,'record_id',target.rid,
      'original_caption',o.output_caption,'final_file_url',o.final_file_url,'preview_url',o.studio_preview_url,
      'render_sha256',proof->>'sha256'));
    original_outputs := original_outputs || jsonb_build_object(target.rid,to_jsonb(o));
  END LOOP;

  UPDATE public.content_items SET extras=jsonb_set(coalesce(extras,'{}'::jsonb),'{Caption}',to_jsonb(new_caption),true),
    updated_at=clock_timestamp() WHERE id=content_id;
  UPDATE public.platform_outputs SET output_caption=new_caption,updated_at=clock_timestamp()
   WHERE content_item_id=content_id AND airtable_record_id IN
     (SELECT v->>'record_id' FROM jsonb_array_elements(p_targets) x(v)) AND output_caption=old_caption;
  GET DIAGNOSTICS affected=ROW_COUNT;
  IF affected<>6 THEN RAISE EXCEPTION 'pinecrest_caption_update_count_changed'; END IF;
  IF EXISTS(SELECT 1 FROM public.content_items fresh WHERE fresh.id=content_id
       AND (fresh.extras IS DISTINCT FROM jsonb_set(coalesce(c.extras,'{}'::jsonb),'{Caption}',to_jsonb(new_caption),true)
         OR (to_jsonb(fresh)-ARRAY['extras','updated_at']) IS DISTINCT FROM (to_jsonb(c)-ARRAY['extras','updated_at'])))
     OR EXISTS(SELECT 1 FROM public.platform_outputs fresh WHERE fresh.content_item_id=content_id
       AND (fresh.output_caption IS DISTINCT FROM new_caption OR
         (to_jsonb(fresh)-ARRAY['output_caption','updated_at']) IS DISTINCT FROM
         ((original_outputs->fresh.airtable_record_id)-ARRAY['output_caption','updated_at'])))
  THEN RAISE EXCEPTION 'pinecrest_caption_readback_mismatch'; END IF;
  INSERT INTO public.studio_4632_pinecrest_caption_audit
    (content_id,request_id,original_caption,corrected_caption,output_receipts)
  VALUES(content_id,request_id,old_caption,new_caption,receipts);
  RETURN jsonb_build_object('result','corrected','outputs',affected);
END $fn$;
REVOKE ALL ON FUNCTION public.studio_4632_pinecrest_caption_repair(text,text,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.studio_4632_pinecrest_caption_repair(text,text,text,jsonb) TO service_role;
COMMIT;
