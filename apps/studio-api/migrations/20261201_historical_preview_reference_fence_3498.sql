-- Issue #3498. Staged migration: apply only after synthetic CI and a fresh
-- exact live reference census. No data mutation, no storage deletion authority.
begin;
set local lock_timeout='1s';
set local statement_timeout='20s';
create schema if not exists sm_asset_lifecycle;
revoke all on schema sm_asset_lifecycle from public;

create or replace function sm_asset_lifecycle.guard_historical_preview_3498()
returns trigger language plpgsql security invoker set search_path=pg_catalog as $$
declare
    new_row jsonb;
    old_row jsonb;
    item record;
    raw text;
    candidate text[];
    escaped text[];
    decoded text;
    code integer;
    iteration integer;
    hashes text[] := tg_argv;
begin
    -- Exact fixed cohort only; no remote requests, no privileged role bypass.
    if array_length(hashes,1) is distinct from 3 then
        raise exception 'Invalid historical preview fence configuration' using errcode='23514';
    end if;
    new_row := to_jsonb(new);
    if tg_op='UPDATE' then old_row := to_jsonb(old); end if;
    for item in select key,value from jsonb_each(new_row)
        where jsonb_typeof(value) in ('string','object','array')
          and (old_row is null or value is distinct from old_row->key)
    loop
        raw := item.value::text;
        -- Inspect raw and bounded common URL/JSON encoding layers. Only
        -- exact SHA-256 matches block, not generic URLs or naming patterns.
        for iteration in 0..2 loop
            if strpos(raw,'studio/previews/')>0 then
                for candidate in select regexp_matches(raw,'studio/previews/[A-Za-z0-9_-]+/jobs/[A-Za-z0-9_.-]+[.]mp4(?![A-Za-z0-9_.-])','g') loop
                    if encode(sha256(convert_to(candidate[1],'UTF8')),'hex')=any(hashes) then
                        raise exception 'Historical preview retired from acquisition (issue 3498)' using errcode='23514';
                    end if;
                end loop;
            end if;
            exit when iteration=2;
            decoded := replace(raw,chr(92)||'/','/');
            -- Restrict decoding to ASCII path alphabet; leave unrelated
            -- multibyte characters and binary escapes untouched.
            for escaped in select distinct regexp_matches(decoded,'%[0-9A-Fa-f]{2}|\\u00[0-9A-Fa-f]{2}','g') loop
                code := get_byte(decode(right(escaped[1],2),'hex'),0);
                if code between 48 and 57 or code between 65 and 90 or code between 97 and 122 or code in (37,45,46,47,95,92) then
                    decoded := replace(decoded,escaped[1],chr(code));
                end if;
            end loop;
            exit when decoded=raw;
            raw:=decoded;
        end loop;
    end loop;
    return null;
end;
$$;
revoke all on function sm_asset_lifecycle.guard_historical_preview_3498() from public;

-- Fixed current public base-table inventory. Assert the schema scope has
-- not changed. All locks must be obtained quickly or transaction aborts.
do $$
declare
    names text[] := array['brands','carousel_slides','content_items','content_profiles','engagement_actions','engagement_settings','engagement_targets','exception_recovery_messages','idea_batches','idea_candidates','make_admin_queue','media_assets','native_gallery_jobs','organizations','platform_output_hold_events','platform_outputs','production_request_outputs','production_requests','quality_agent_recovery_events','rendering_review_attempts','rendering_review_jobs','rendering_review_messages','rendering_review_plans','rendering_review_requirements','rendering_review_sessions','studio_exception_observation_rows','studio_exception_observations','studio_global_workload_leases','studio_global_workload_scopes','studio_idea_mode_audit','studio_media_transfer_queue','studio_media_transfer_targets','studio_memberships','studio_qa_events','studio_qa_runs','studio_story_narration_claims','studio_users','tiktok_handoff_claims'];
    tbl text;
    actual text[];
begin
    select array_agg(c.relname::text order by c.relname) into actual
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('r','p');
    if actual is distinct from (select array_agg(x order by x) from unnest(names) x) then
        raise exception 'Canonical table scope changed; repeat inventory';
    end if;
    foreach tbl in array names loop
        -- AFTER sees final values after existing BEFORE triggers; any reject
        -- rolls back the database transaction. Unchanged values are skipped.
        execute format('create trigger historical_preview_3498 after insert or update on public.%I for each row execute function sm_asset_lifecycle.guard_historical_preview_3498(%L,%L,%L)',
            tbl,'05b7cc036881e25fdf5470a960bee0ea858f04b812371a8fa14cfd03b3995fe8','45818ff623865c9794aaf1f4de1b6291071537d1b01cee960f47aa13d27ba566','68a83e74b0ff26de166c8c569398bb1e6ae7a617fe4415b1d61e8dd2076190f5');
        execute format('alter table public.%I enable always trigger historical_preview_3498',tbl);
    end loop;
end;
$$;
commit;
