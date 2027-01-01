\set ON_ERROR_STOP on
\ir efficiency-6124-standing-r2-fence.test.sql
\ir efficiency-6124-six-r2-fence.sql
do $$ declare a text[]:=array['2e749542a50d5f692e2dafa5c9fd30b32bf2781940f2a929c5cad8b161a0c034','825fe2ea8bb64d05d98efe74304e12423b8b93632836778e3fb8a8106189a4b5','8272d3870c9e2ad5f87a8c4a26f2e0a3d1370ba66abe094aecb381f482f1b0df','b7b180a9a02f6d23fbad4fd0a115584e805f7eff45974c823b0d54e47d6a4155','bba10746fea9103ac0bf0e0d19a04b1db1583a8ba30e8910ff4936bbe8c76121','bc237095b0e30eca4ff0c15bbc588bbbe0114e4a4b73190868338e906ae0b462']; probe text[]; begin
 if cardinality(a)<>6 or (select count(distinct x) from unnest(a) x)<>6 then raise exception 'invalid fixed set'; end if;
 if exists(select 1 from unnest(a) x where strpos(pg_get_functiondef('sm_asset_lifecycle.guard_historical_preview_3498()'::regprocedure),x)=0) then raise exception 'missing fixed hash'; end if;
 probe:=a;probe[1]:=encode(sha256(convert_to('studio/previews/recFixture/jobs/old.mp4','UTF8')),'hex');
 if not sm_asset_lifecycle.r2_preview_key_hit_6124(jsonb_build_object('url','studio%2Fpreviews%2FrecFixture%2Fjobs%2Fold.mp4'),probe) then raise exception 'exact six-key probe failed'; end if;
 if sm_asset_lifecycle.r2_preview_key_hit_6124(jsonb_build_object('url','studio/previews/recFixture/jobs/old.mp4.new'),probe) then raise exception 'false positive'; end if;
end $$;
select 'exact six-key reference probe passed';
