-- R5 ordinary render finalization: immutable one Drive identity per output/job.
-- Service-only; additive; no approval, schedule, publish, or artifact deletion.
BEGIN;
CREATE TABLE public.studio_r5_final_artifact_reservations (
  output_id uuid NOT NULL,
  output_record_id text NOT NULL,
  job_id text NOT NULL,
  status_url text NOT NULL,
  folder_id text NOT NULL,
  filename text NOT NULL,
  sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  size_bytes bigint NOT NULL CHECK (size_bytes BETWEEN 1 AND 2147483648),
  drive_id text NOT NULL UNIQUE CHECK (drive_id ~ '^[A-Za-z0-9_-]{10,200}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(output_id,job_id),
  UNIQUE(output_record_id,job_id)
);
ALTER TABLE public.studio_r5_final_artifact_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.studio_r5_final_artifact_reservations FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.studio_r5_final_artifact_reservations TO service_role;

CREATE FUNCTION public.studio_r5_reserve_final_artifact(
  p_output_record_id text,p_job_id text,p_status_url text,p_folder_id text,
  p_filename text,p_sha256 text,p_size_bytes bigint,p_candidate_drive_id text
) RETURNS SETOF public.studio_r5_final_artifact_reservations
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s'
AS $fn$
DECLARE
  outrow public.platform_outputs%ROWTYPE;
  existing public.studio_r5_final_artifact_reservations%ROWTYPE;
  bag jsonb;
BEGIN
  IF coalesce(p_output_record_id,'') !~ '^rec[A-Za-z0-9]{14}$'
    OR coalesce(p_job_id,'') !~ '^job-[A-Za-z0-9_-]{1,200}$'
    OR coalesce(p_status_url,'') NOT IN ('https://render.chicagoshining.com/status/'||p_job_id,'http://127.0.0.1:3333/status/'||p_job_id)
    OR coalesce(p_folder_id,'') !~ '^[A-Za-z0-9_-]{1,200}$'
    OR p_filename IS NULL OR char_length(p_filename) NOT BETWEEN 5 AND 244
    OR right(lower(p_filename),4)<>'.mp4' OR p_filename ~ '[[:cntrl:]/]' OR strpos(p_filename,chr(92))>0
    OR coalesce(p_sha256,'') !~ '^[a-f0-9]{64}$'
    OR p_size_bytes IS NULL OR p_size_bytes NOT BETWEEN 1 AND 2147483648
    OR (p_candidate_drive_id IS NOT NULL AND p_candidate_drive_id !~ '^[A-Za-z0-9_-]{10,200}$')
    THEN RETURN; END IF;
  SELECT o.* INTO outrow FROM public.platform_outputs o
    WHERE o.airtable_record_id=p_output_record_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  bag:=coalesce(outrow.error_messages,'{}'::jsonb);
  IF outrow.remotion_job_id IS DISTINCT FROM p_job_id
    OR bag->>'Remotion_Status_URL' IS DISTINCT FROM p_status_url
    OR coalesce(bag->>'Final_File_Storage_Status',outrow.final_file_storage_status) IS DISTINCT FROM 'Uploading'
    OR outrow.render_status IS DISTINCT FROM 'Rendering'
    OR outrow.output_status IS DISTINCT FROM 'In Production'
    OR coalesce(nullif(outrow.output_filename,''),p_output_record_id||'.mp4') IS DISTINCT FROM p_filename
    OR lower(coalesce(outrow.review_status,'')) IN ('approved','final approved')
    OR outrow.published_at IS NOT NULL OR coalesce(outrow.platform_post_url,'')<>''
    OR coalesce(bag->>'Platform_Post_ID','')<>'' OR coalesce(bag->>'Publish_Locked_At','')<>''
    OR coalesce(bag->>'Publish_Locked_By','')<>'' OR coalesce(bag->>'Platform_Media_ID','')<>''
    OR outrow.auto_publish_enabled IS TRUE
    OR jsonb_typeof(bag) IS DISTINCT FROM 'object'
    OR bag ? 'Studio_Selected_Photo_R5_Artifact_Reservation'
    OR outrow.selected_assets ? 'selected_photo_render_identity'
    THEN RETURN; END IF;
  SELECT a.* INTO existing FROM public.studio_r5_final_artifact_reservations a
    WHERE a.output_id=outrow.id AND a.job_id=p_job_id;
  IF FOUND THEN
    IF existing.output_record_id IS DISTINCT FROM p_output_record_id
      OR existing.status_url IS DISTINCT FROM p_status_url
      OR existing.folder_id IS DISTINCT FROM p_folder_id
      OR existing.filename IS DISTINCT FROM p_filename
      OR existing.sha256 IS DISTINCT FROM p_sha256
      OR existing.size_bytes IS DISTINCT FROM p_size_bytes THEN RETURN; END IF;
    RETURN NEXT existing; RETURN;
  END IF;
  IF p_candidate_drive_id IS NULL THEN RETURN; END IF;
  INSERT INTO public.studio_r5_final_artifact_reservations
    (output_id,output_record_id,job_id,status_url,folder_id,filename,sha256,size_bytes,drive_id)
    VALUES(outrow.id,p_output_record_id,p_job_id,p_status_url,p_folder_id,p_filename,p_sha256,p_size_bytes,p_candidate_drive_id)
    RETURNING * INTO existing;
  RETURN NEXT existing;
END $fn$;
REVOKE ALL ON FUNCTION public.studio_r5_reserve_final_artifact(text,text,text,text,text,text,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.studio_r5_reserve_final_artifact(text,text,text,text,text,text,bigint,text) TO service_role;
COMMIT;
