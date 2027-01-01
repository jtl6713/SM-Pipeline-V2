-- #5787: exact Fine Arts Building omission from temporary automatic-restoration
-- roster. Owner explicitly expects this restored, armed Idea to flow. This
-- changes only discovery eligibility; no Idea, request, hold or output is
-- mutated here. The scheduled owner's existing lease, canonical revision,
-- exact original and count guards remain the sole transition authority.
do $patch$
declare
  signature regprocedure := 'public.studio_temporary_manual_batch_candidates_5787()'::regprocedure;
  original text := pg_get_functiondef(signature);
  revised text;
  anchor constant text := '(''reciDQbcYlZUFAxxm'',''recT2rbKX3MF7cVFU'')';
  addition constant text := '(''recUhXWjVcd80DwiM'',''recT2rbKX3MF7cVFU'')';
begin
  if strpos(original,addition)>0 then return; end if;
  if (length(original)-length(replace(original,anchor,'')))<>length(anchor)
    or strpos(original,'and i.status in (''Generated'',''Approved'')')=0
    or strpos(original,'Studio_Hold_At')=0
    or strpos(original,'studio_idea_mode_audit')=0
    or strpos(original,'limit 4')=0 then
    raise exception 'Unrecognized discovery contract; no change';
  end if;
  if not exists (select 1 from public.idea_candidates i join public.content_profiles c on c.id=i.content_profile_id
    where i.airtable_record_id='recUhXWjVcd80DwiM' and i.payload->>'Candidate_ID'='3091'
      and c.airtable_record_id='recT2rbKX3MF7cVFU'
      and i.created_at='2026-12-31T05:49:46.600566Z'::timestamptz
      and i.production_source='idea') then
    raise exception 'Exact restore cohort identity not verified';
  end if;
  revised := replace(original,anchor,addition||','||E'\n    '||anchor);
  execute revised;
  if pg_get_functiondef(signature) is distinct from revised then
    raise exception 'Roster readback differs; rolled back';
  end if;
end;
$patch$;
