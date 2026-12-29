-- #4630. Event-driven, no backfill, no polling, no raw responses or asset URLs stored.
-- Only the existing canonical slide write runs this trigger. No publication authority.
set local lock_timeout = '2s';
create schema ig_evidence_4630;
revoke all on schema ig_evidence_4630 from public, anon, authenticated, service_role;
create table ig_evidence_4630.receipts (
 slide_uuid uuid not null, slide_ref text not null, parent_ref text not null,
 evidence_hash bytea not null, asset_hash bytea not null,
 recorded_at timestamptz not null default clock_timestamp(),
 attempt text, created_at_raw text, child_id text, mirrored_id text, response_id text,
 child_status text, error_code text, trace_id text, response_hash bytea,
 primary key(slide_uuid,evidence_hash)
);
alter table ig_evidence_4630.receipts enable row level security;
revoke all on ig_evidence_4630.receipts from public, anon, authenticated, service_role;

create function ig_evidence_4630.capture() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $fn$
declare
 r record; f jsonb; raw text; payload jsonb; direct text; mirror text; reply text;
 asset bytea; parent text; attempt_no text; created text; state text; sig bytea;
begin
 if tg_op='UPDATE' and old.ig_child_container_id is not distinct from new.ig_child_container_id
    and old.fields is not distinct from new.fields then return new; end if;
 for pass in 1..2 loop
   if pass=1 then
     if tg_op='INSERT' then continue; end if;
     r:=old;
   else
     if tg_op='DELETE' then exit; end if;
     r:=new;
   end if;
   f:=r.fields;
   direct:=nullif(r.ig_child_container_id,'');
   mirror:=nullif(f->>'IG_Child_Container_ID','');
   raw:=nullif(f->>'IG_Child_Container_Response_JSON','');
   if coalesce(direct,mirror,raw) is null then continue; end if;
   payload:=null;
   if length(raw)<=16384 and pg_input_is_valid(raw,'jsonb') then payload:=raw::jsonb; end if;
   reply:=nullif(payload->>'id','');
   parent:=coalesce(f->'Platform Output'->>0,'');
   attempt_no:=f->>'IG_Child_Container_Attempt_Count';
   created:=f->>'IG_Child_Container_Created_At';
   state:=f->>'IG_Child_Container_Status';
   asset:=sha256(convert_to(jsonb_build_array(f->'Platform Output',f->'PO_Output_ID',
     r.current_order,f->'IG_Public_Asset_URL',f->'Final Image URL')::text,'UTF8'));
   -- Repair only a single lost projection of an already committed, still-live receipt.
   -- Never infer an ID from an error, prior generation, visible-media search or count.
   if pass=2 and tg_op='UPDATE' and not r.deleted_from_carousel and not old.deleted_from_carousel
      and new.id=old.id and new.airtable_record_id=old.airtable_record_id
      and old.current_order=new.current_order and new.current_order>0
      and parent ~ '^rec[A-Za-z0-9]{14}$' and jsonb_array_length(case when jsonb_typeof(f->'Platform Output')='array' then f->'Platform Output' else '[]'::jsonb end)=1
      and jsonb_typeof(f->'PO_Output_ID')='array' and f->'PO_Output_ID'->>0 ~ '^[0-9]+$' and f->'PO_Output_ID'->1 is null
      and f->'Platform Output'=old.fields->'Platform Output' and f->'PO_Output_ID'=old.fields->'PO_Output_ID'
      and f->>'IG_Public_Asset_URL' like 'https://media.chicagoshining.com/%'
      and f->>'IG_Public_Asset_URL'=old.fields->>'IG_Public_Asset_URL'
      and f->>'Final Image URL'=old.fields->>'Final Image URL'
      and attempt_no ~ '^[1-9][0-9]*$' and attempt_no=old.fields->>'IG_Child_Container_Attempt_Count'
      and created=old.fields->>'IG_Child_Container_Created_At'
      and (case when created ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T.*(Z|[+]00:00)$' and pg_input_is_valid(created,'timestamptz')
          then created::timestamptz between now()-interval '20 hours' and now() else false end)
      and state in ('IN_PROGRESS','FINISHED') and state=old.fields->>'IG_Child_Container_Status'
      and coalesce(f->>'IG_Child_Container_Error','')='' and not (payload ? 'error')
      and reply ~ '^[0-9]{6,32}$' and reply=old.ig_child_container_id
      and reply=old.fields->>'IG_Child_Container_ID' and raw=old.fields->>'IG_Child_Container_Response_JSON'
      and ((direct is null and mirror=reply) or (mirror is null and direct=reply))
   then
     new.ig_child_container_id:=reply;
     new.fields:=jsonb_set(new.fields,'{IG_Child_Container_ID}',to_jsonb(reply));
   end if;
   sig:=sha256(convert_to(jsonb_build_array(r.airtable_record_id,asset,attempt_no,created,
       direct,mirror,reply,state,raw)::text,'UTF8'));
   insert into ig_evidence_4630.receipts(slide_uuid,slide_ref,parent_ref,evidence_hash,asset_hash,
      attempt,created_at_raw,child_id,mirrored_id,response_id,child_status,error_code,trace_id,response_hash)
   values(r.id,r.airtable_record_id,parent,sig,asset,left(attempt_no,16),left(created,50),
      left(direct,64),left(mirror,64),left(reply,64),left(state,60),left(payload#>>'{error,code}',20),
      left(payload#>>'{error,fbtrace_id}',100),sha256(convert_to(raw,'UTF8')))
   on conflict(slide_uuid,evidence_hash) do nothing;
 end loop;
 if tg_op='DELETE' then return old; end if;
 return new;
end $fn$;
revoke all on function ig_evidence_4630.capture() from public, anon, authenticated, service_role;
create trigger ig_child_evidence_4630 before insert or update of fields,ig_child_container_id or delete
on public.carousel_slides for each row execute function ig_evidence_4630.capture();