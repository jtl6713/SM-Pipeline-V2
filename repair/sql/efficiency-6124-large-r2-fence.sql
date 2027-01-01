-- #6124 exact second cohort acquisition fence; no application row changes or historical scan in DDL.
begin;
set local lock_timeout='250ms';
set local statement_timeout='5s';
do $$ begin
 if (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p'))<>64 or
 (select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p') and t.tgname='historical_preview_3498' and t.tgenabled='A' and t.tgtype=21 and t.tgfoid='sm_asset_lifecycle.guard_historical_preview_3498()'::regprocedure and not t.tgisinternal)<>64 then raise exception 'canonical fence scope changed'; end if;
end $$;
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
    -- Exact owner-approved second cohort. Reuse existing 64 triggers and one scan.
    hashes := hashes || array['27f8b20651d5b60f9ccbe7a7d8873eb20266b2e62c97efd7bdd753f61f0b3235','258f15ec474cdc9e97bc559f274939b8a6a554200e4ff4dc966941a3be02cf00'];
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

-- Private read-only exact reference predicate, same bounded decoder as the live guard.
create or replace function sm_asset_lifecycle.r2_preview_key_hit_6124(input jsonb, hashes text[])
returns boolean language plpgsql immutable strict security invoker set search_path=pg_catalog as $$
declare
 item record; raw text; candidate text[]; escaped text[]; decoded text; code integer; iteration integer;
begin
 if cardinality(hashes)<>2 then raise exception 'exact cohort requires two key digests'; end if;
 -- A raw path or either known encoding must contain one of these indicators.
 raw:=input::text;
 if strpos(raw,'studio')=0 and strpos(raw,'%')=0 and strpos(raw,chr(92)||'u00')=0 then return false; end if;
 for item in select key,value from jsonb_each(input) where jsonb_typeof(value) in ('string','object','array') loop
   raw:=item.value::text;
   if strpos(raw,'studio')=0 and strpos(raw,'%')=0 and strpos(raw,chr(92)||'u00')=0 then continue; end if;
   for iteration in 0..2 loop
     if strpos(raw,'studio/previews/')>0 then
       for candidate in select regexp_matches(raw,'studio/previews/[A-Za-z0-9_-]+/jobs/[A-Za-z0-9_.-]+[.]mp4(?![A-Za-z0-9_.-])','g') loop
         if encode(sha256(convert_to(candidate[1],'UTF8')),'hex')=any(hashes) then return true; end if;
       end loop;
     end if;
     exit when iteration=2;
     decoded:=replace(raw,chr(92)||'/','/');
     for escaped in select distinct regexp_matches(decoded,'%[0-9A-Fa-f]{2}|\\u00[0-9A-Fa-f]{2}','g') loop
       code:=get_byte(decode(right(escaped[1],2),'hex'),0);
       if code between 48 and 57 or code between 65 and 90 or code between 97 and 122 or code in (37,45,46,47,95,92) then decoded:=replace(decoded,escaped[1],chr(code)); end if;
     end loop;
     exit when decoded=raw;
     raw:=decoded;
   end loop;
 end loop;
 return false;
end;
$$;
revoke all on function sm_asset_lifecycle.r2_preview_key_hit_6124(jsonb,text[]) from public;
commit;
