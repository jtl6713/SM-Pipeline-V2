-- #3094: exact decoded FPS is numeric, not a formatted string. Preserve every other proof and ACL predicate.
CREATE OR REPLACE FUNCTION public.studio_2593_corrective_render_proof(p_row jsonb,p_receipt jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $proof$
DECLARE b jsonb:=p_row->'error_messages'; m jsonb:=b->'Studio_Scoped_Mix_4324'; p jsonb; a jsonb:=p_receipt->'artifact_reservation'; k text;
BEGIN
 IF jsonb_typeof(b->'Studio_Media_Contract_Receipt_JSON')='object' THEN p:=b->'Studio_Media_Contract_Receipt_JSON';
 ELSE p:=(b->>'Studio_Media_Contract_Receipt_JSON')::jsonb; END IF;
 k:='studio/previews/'||(p_row->>'airtable_record_id')||'/jobs/'||(p_row->>'remotion_job_id')||'.mp4';
 RETURN coalesce(
   p_receipt->'mix' ? 'corrective' AND p_receipt->>'state'='attached'
   AND p_receipt->>'output_id'=p_row->>'id' AND p_receipt->>'output_record_id'=p_row->>'airtable_record_id'
   AND m->>'corrective'='true' AND m->>'state'='attached' AND m->>'revision_id'=p_receipt->>'revision_id'
   AND m->>'job_id'=p_row->>'remotion_job_id' AND p_receipt->>'job_id'=p_row->>'remotion_job_id'
   AND p_receipt->>'previous_job'<>p_row->>'remotion_job_id'
   AND p_row->>'render_status'='Rendered' AND p_row->>'output_status'='Ready for Review'
   AND p_row->>'do_not_publish'='true' AND p_row->>'auto_publish_enabled'='false'
   AND p_row->>'publish_hold_source'='factory-scoped-mix-4324' AND p_row->>'publish_status'='Not Ready'
   AND p_row->>'studio_scheduled_at' IS NULL AND p_row->>'scheduled_post_date' IS NULL AND p_row->>'youtube_scheduled_publish_at' IS NULL
   AND p_row->>'published_at' IS NULL AND coalesce(p_row->>'platform_post_url','')=''
   AND p_row->>'production_approved_at' IS NULL AND NOT(b ? 'SM_Factory_Supabase_Approval_Receipt')
   AND p_row->'selected_assets'=p_receipt->'mix'->'corrective'->'selected_assets'
   AND p_row->'remotion_props'=p_receipt->'payload' AND p_receipt->'payload'=p_receipt->'mix'->'corrective'->'plan'->'payload'
   AND p->>'version'='1' AND p->>'job_id'=p_row->>'remotion_job_id' AND p->>'sha256' ~ '^[a-f0-9]{64}$'
   AND jsonb_typeof(p->'size_bytes')='number' AND (p->>'size_bytes')::numeric BETWEEN 1001 AND 33554432
   AND p->>'sha256'=a->>'sha256' AND p->>'size_bytes'=a->>'size_bytes' AND a->>'job_id'=p_row->>'remotion_job_id'
   AND a->>'filename'=p_row->>'output_filename' AND a->>'drive_id'=p->>'drive_file_id'
   AND p->>'drive_file_id'=b->>'Final_File_ID'
   AND p_row->>'final_file_url'='https://drive.google.com/file/d/'||(a->>'drive_id')||'/view'
   AND p_row->>'final_file_url'<>p_receipt->>'previous_final'
   AND p_row->>'studio_preview_url'<>p_receipt->>'previous_preview'
   AND p_row->>'studio_preview_url'='https://media.chicagoshining.com/'||k AND p->>'preview_url'=p_row->>'studio_preview_url'
   AND b->>'Studio_Preview_R2_Key'=k AND (b->>'Studio_Preview_Updated_At')::timestamptz >= (p_receipt->>'accepted_at')::timestamptz
   AND p->'renderer_terminal_proof'->>'schema'='studio.selected-photo-terminal.1'
   AND p->'renderer_terminal_proof'->>'ok'='true' AND p->'renderer_terminal_proof'->>'status'='completed'
   AND p->'renderer_terminal_proof'->>'claim_id'=p_receipt->>'revision_id' AND p->'renderer_terminal_proof'->>'job_id'=p_receipt->>'job_id'
   AND p->'renderer_terminal_proof'->'artifact'->>'sha256'=p->>'sha256'
   AND p->'renderer_terminal_proof'->'artifact'->>'size_bytes'=p->>'size_bytes'
   AND p->'r2_preview_proof'->>'schema'='studio.r2-render-preview.1' AND p->'r2_preview_proof'->>'key'=k
   AND p->'r2_preview_proof'->>'sha256'=p->>'sha256' AND p->'r2_preview_proof'->>'size_bytes'=p->>'size_bytes'
   AND p->'contract'->>'frames'=p_row->>'render_total_frames'
   -- JSONB numeric equality accepts equivalent 30.0 and 30, not a different frame rate.
   AND jsonb_typeof(p->'contract'->'fps')='number'
   AND jsonb_typeof(p_row->'remotion_props'->'fps')='number'
   AND p->'contract'->'fps'=p_row->'remotion_props'->'fps'
   AND p->'contract'->'required_audio'=p_receipt->'mix'->'corrective'->'plan'->'required_audio'
   AND p->'encoded'->>'width'='1080' AND p->'encoded'->>'height'='1920'
   AND p->'encoded'->>'audio_streams'='1' AND (p->'encoded'->>'peak_db')::numeric > -35
   AND (p->'encoded'->>'mean_db')::numeric > -50, false);
EXCEPTION WHEN OTHERS THEN RETURN false;
END $proof$;
REVOKE ALL ON FUNCTION public.studio_2593_corrective_render_proof(jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_2593_corrective_render_proof(jsonb,jsonb) TO service_role;
