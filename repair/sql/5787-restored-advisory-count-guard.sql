-- Protected #5787 correction for the exact owner-authorized restoration RPC.
-- No idea, request, asset, hold or output rows are modified by this script.
-- The existing authenticated Runner and Worker both support restored families
-- of 2..12 exact originals. Treat the creative target maximum as advisory
-- while requiring well-formed target range, actual minimum and real cap.
-- Accept only the two known predecessor guards; fail closed on drift.
do $patch$
declare
  signature regprocedure := 'public.studio_release_temporary_manual_draft_5787(text,text,timestamptz,timestamptz,text)'::regprocedure;
  original text := pg_get_functiondef(signature);
  revised text;
  baseline_cap constant text := 'n>10 or masters is distinct from ids';
  museum_cap constant text := 'n>(case when p_idea=''recCr0fG5ZGD4AE4i'' and p_request=''recDncb4VYJJAvuEr'' and i.payload->>''Production_Carousel_Slide_Count_Max''=''12'' then 12 else 10 end) or masters is distinct from ids';
  new_cap constant text := 'n>12 or masters is distinct from ids';
  old_target constant text := 'or n>coalesce(nullif(i.payload->>''Production_Carousel_Slide_Count_Max'','''')::integer,0)';
  new_target constant text := 'or coalesce(nullif(i.payload->>''Production_Carousel_Slide_Count_Max'','''')::integer,0)<coalesce(nullif(i.payload->>''Production_Carousel_Slide_Count_Min'','''')::integer,999)';
begin
  if strpos(original,new_cap)>0 and strpos(original,new_target)>0 and strpos(original,old_target)=0 then return; end if;
  if (strpos(original,baseline_cap)>0)=(strpos(original,museum_cap)>0) or strpos(original,old_target)=0 then
    raise exception 'Unrecognized restoration count guard; no change';
  end if;
  revised := replace(replace(replace(original,baseline_cap,new_cap),museum_cap,new_cap),old_target,new_target);
  -- Require exactly one replacement for both the cap and target condition.
  if length(revised)-length(replace(revised,new_cap,''))<>length(new_cap)
     or length(revised)-length(replace(revised,new_target,''))<>length(new_target)
     or strpos(revised,old_target)>0 or strpos(revised,baseline_cap)>0 or strpos(revised,museum_cap)>0 then
    raise exception 'Restoration guard replacement is ambiguous; no change';
  end if;
  execute revised;
  if pg_get_functiondef(signature) is distinct from revised then
    raise exception 'Restoration guard readback differs; rolled back';
  end if;
end;
$patch$;
