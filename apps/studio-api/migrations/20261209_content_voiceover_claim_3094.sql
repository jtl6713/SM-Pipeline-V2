-- #3094: bounded URL, exact JSONB CAS for the existing narration lease.
-- No status reset, new generation authority, or elevated privileges.
create or replace function public.studio_claim_content_voiceover(
  p_content_record_id text, p_profile_id uuid, p_expected_updated_at timestamptz,
  p_expected_extras jsonb, p_lease text, p_started_at timestamptz
) returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare changed integer;
begin
  if p_content_record_id is null or p_content_record_id !~ '^rec[A-Za-z0-9]{14}$'
    or p_profile_id is null or p_expected_updated_at is null
    or jsonb_typeof(p_expected_extras) is distinct from 'object'
    or p_lease is null or p_lease !~ '^tts-lease:[0-9]+:[A-Za-z0-9_-]+:[a-f0-9]{16}$'
    or p_started_at is null then
    return false;
  end if;
  update public.content_items
     set extras = extras || jsonb_build_object('Voiceover_Normalization_Details',p_lease,
                                               'Voiceover_Normalized_At',p_started_at),
         updated_at = p_started_at
   where airtable_record_id = p_content_record_id
     and content_profile_id = p_profile_id
     and updated_at = p_expected_updated_at
     and extras = p_expected_extras
     and content_status = 'Ready for Voiceover'
     and voiceover_status = 'Ready'
     and coalesce(extras->>'Voiceover_URL','') = ''
     and coalesce(extras->>'Voiceover_Google_Drive_File_ID','') = ''
     and left(btrim(coalesce(extras->>'Voiceover_Normalization_Details','')),10) <> 'tts-lease:';
  get diagnostics changed = row_count;
  if changed > 1 then raise exception 'Nonunique narration claim'; end if;
  return changed = 1;
end;
$$;
revoke all on function public.studio_claim_content_voiceover(text,uuid,timestamptz,jsonb,text,timestamptz) from public,anon,authenticated;
grant execute on function public.studio_claim_content_voiceover(text,uuid,timestamptz,jsonb,text,timestamptz) to service_role;
notify pgrst, 'reload schema';
