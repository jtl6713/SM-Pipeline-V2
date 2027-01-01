-- #6124 exact standing-authorized fifth cohort (6 keys) acquisition fence; no application row changes or historical scan in DDL.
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
    hashes := hashes || array['0173cb75e31402fac7ec70c43afd5ca784de4d2937f624db31be181e9a9d7c77','142eee26741fa1ad93542cf51da5d748c50e01f21241a0292ad7f466a3107f8d','258d59b80dc04dc78038f70c968f3b82990161f0c8a6a917f0b8bf04d5ffe4be','3487e5f829bc347e322bf85c064d3872af4e126169359294835a2a1cd0ca7f90','3a2afe743e11659f7db6fdab3ac73c8d4b3a8bd799ca732a17880a32ca0997e2','3c9fa391ccd8bea3aecb89c9c6ef84c197a3fa1cca9a55eff0d602855b920d5c','3f74224402c84ee9df325f8af7339e3572a9ef38bdcf35ea105900cc0dd11c5d','4b7465d867405da4f166271a686134563b1a5ef7d485982df0d8935410e0869c','53ec2a31fc41d0a4f141905ca385e0c5bddba969ba910b410a693784943880d0','5d5f2cbee788267f2cd90aa568f64803193b9294ae19f17bc2926ed9441d9586','6d8b29cdb81497664070aa676ca1468aeec111b3d40d415d51c5337730dfffa8','71ea4bc4773f63f7bbbb663d82d62c76f286fa8c925a1bf00879a894368e0169','7cd5f90a28899b3918fbf9c3c1e062371972b3e7057b0da4818853fbf6267de1','904b7c42a6431437e799f8de3c7967ee0bb58f9176639161ae131e11f7f15a17','90fb751f19dfa909230ad3bce20b3038b6516ac77c89ee7756cef028ba355a8b','b4fef5e122aa2361521d779cee499c037fd9044dfbe08a1f66daaa3979bc2ebc','c0276a2e2379872608b0dbf5e1383ab229f1fbcd03bb236abbb5db9a44bbba32','dc344fbe8dbd64c830f0ba63cda4f312109ec3caedf5e1addc79ce386d4f7d0e','f7ad387888a385d40cab659fa016aba155d7de7956bb4667b9a148bec84b7acc','fae041f06c7ac454ef1fd0655cd81b686104661ab96f7e1b548e4159f57ed972'];
    hashes := hashes || array['01bd4622dfaa70415575dba5893f6e73b0b124583b35142056d932eff5d7f88d','0916f34a93eb06408152c5dc0239f7a38eee5c0c4a89d7bcc6203d4f5585781a','0a11e98afe3a078ba8d4a836eef479c219dec7d834d76fa4509aa3802686cfcc','0fb4bf026e2592d913bc89f4d2afbe0d25b0be82f6c80a2b63fc5d895597300e','15dc242ea198e4a6a2cfaf1d90af88815611068220a5fc69c2a5fd000fb26cb3','182bff0b1e24f396b01a49e5128f6505b4db6e4d329d2a9933bbbed09cbb026f','18568650a8e8bf38f465145e3dbf089e7390b8e9d59c4649c32d3b0e84400143','20545d300abca15e5146bf3f569e1abf8f3e192bdd5b8c8b3deae948ea7d4e07','29b242491b3291a0f67a9e0a8c55d7a9990a3b88b49be653fb811ad3c1088a3a','2e6c0a7a74f88bc99c14e2208ddb0d0be92f8f0cc600a38f63e896c708f6e4ce','35124a2eb73f1788f88cda7d2d687ef25f281844f27652195598292a48618842','35d6b6869d80ee73f4ce5f44dd1207c2a393e20f78d8c1c772dab76111a31c41','3d26f29dbc4a7ea2e63a820f06b6d194df850665468b15fd9c85cc94c58f3aca','3fc2cc06483958a33022417fe8d62e33511c4feabc13608eb7b48cc98e8345c5','4d10fafb05bbb56da9dae5f74a7ae1ba7a60caf4afa157a621a581fd5a67e392','5490fbd9c7077fc0a4e1a09aba9b25eb9db4f6f00e048fdea4556486fb92cb25','5e7186a5708b8b691490f201b8e92e37c7fa85ae08f8f7c1a1233c4ca2247494','6ef0e228992eeb0fa84fb376800d9f882fe5548f1822db36324dfdfdc7f70bda','7b134b0dceadb3abdb8e860346914bc3382524966a3339e041b4478eaf882695','80c4cd2508883270064e7a2519e1c44a6cbd60ec2e8a4f85fa4ad966a44679ac','8eddc3e59ab3e997b79ea719c83af96f764e810c9bfa76ba19e5072429d2c262','9d9d6c9e57ede469777d6014e6e4d15e558611725297f90b07c1ddfc54321224','a1c26be734683e2b941f70832a15e5f1d6bde0b3b81dd95dc00b44afd1588612','b5f77349b89d94eec7036d3dffc4b57886e5b1f62178f9592550db1b30bb0316','bb58b0526a15f5debe3e8eb7e48664f7833aef4907e775b549ee79cc54c631fc','bce14a9121c122fba67bb63cdec86bca22cae19b5b15ed1ed1474263b8a9e9c5','be83ee7a5e1ef9ea70392445177a842977ccc7c7e124d5374870a68c10db901d','bff3626baa03d9c0c66a51b82cab67bb33f6196ef1da5b4d16050d0d7e008b65','c38429b8e6ab441a3cc01c472d806bc0223cf580ab9e4423919bbb9aa49d6917','c9eea445ffb6cc15b4fc0d2c6767c9b67fbead10ef0714c594a8e3442d1db4a7','d6e626334c03ab4339f0635466ce26aaae03f88ad68fbd574e99579ae2884e9a','dcadcef6535d1bb7cb9d284c0560a68f51cff20d571c18f7623dc5e0bd2313f2','de6e823f2317fd5b46ebccb0b470ce8a72323c3eb3fca10d0dd866d8434c6581','e3265bcadb738b58ab7ed4f4d8056a5d31dd616af4ddf35b2f1dcb4b225a3f23','e379e3e3f0d8970aeb9683d9d28926703e724c3d2a2848dc115c43674d180bff','e58d628bdd4f67d4b87b6b185b13ad95d83b229c6d8c1774beb1f6e212b74505','e85acfe9a9340d365ade0b0c3f71c01f4a325c2142fa81308a8521e87f55280e','e8d3aaef0861ea4938723b27784f109f46dfcf1e00dffb9c473eaa50c1c2c19c','e951f02d984de5e9f43b94f1766f8bf3775d38a61e51eedbbf43326c8e01d8fd','f3742f08c2d2208e20d4db1e190e0ff50915ad6c057e86b82e1ca860b7dca32c','f4bfd6af17614a2898e6b981d236e2428545417d8b751af733237bf2e4598b0d'];
    hashes := hashes || array['2e749542a50d5f692e2dafa5c9fd30b32bf2781940f2a929c5cad8b161a0c034','825fe2ea8bb64d05d98efe74304e12423b8b93632836778e3fb8a8106189a4b5','8272d3870c9e2ad5f87a8c4a26f2e0a3d1370ba66abe094aecb381f482f1b0df','b7b180a9a02f6d23fbad4fd0a115584e805f7eff45974c823b0d54e47d6a4155','bba10746fea9103ac0bf0e0d19a04b1db1583a8ba30e8910ff4936bbe8c76121','bc237095b0e30eca4ff0c15bbc588bbbe0114e4a4b73190868338e906ae0b462'];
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
 if cardinality(hashes) not in (2,6,20,41) then raise exception 'exact cohort requires two, six, twenty or forty-one key digests'; end if;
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
