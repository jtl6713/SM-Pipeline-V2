-- Every existing lifecycle hold is protected, regardless of profile or mode.
-- The private permit is transaction/row/revision-bound, never a caller-set GUC.
create schema studio_idea_hold_guard;
revoke all on schema studio_idea_hold_guard from public, anon, authenticated, service_role;

create table studio_idea_hold_guard.owner_identity (
  singleton boolean primary key check(singleton),
  email text not null check(length(email)>3)
);
-- Snapshot the verified canonical owner identity, not a mutable role/actor claim.
insert into studio_idea_hold_guard.owner_identity(singleton,email)
select true, lower(trim(email)) from public.studio_users
where airtable_record_id='recaKAksAFrEv21RO' and active and email is not null;
do $$ begin
  if (select count(*) from studio_idea_hold_guard.owner_identity)<>1 then
    raise exception 'Expected one active Studio owner';
  end if;
end $$;
create table studio_idea_hold_guard.release_permits (
  idea_id uuid primary key,
  tx bigint not null,
  before_revision timestamptz not null,
  before_hold jsonb not null,
  after_status text not null,
  after_payload jsonb not null
);
create table studio_idea_hold_guard.release_audit (
  idea_id uuid not null, hold_at text not null, released_at timestamptz not null,
  owner_id text not null, previous_revision timestamptz not null, restored_status text not null,
  primary key(idea_id,hold_at)
);
revoke all on all tables in schema studio_idea_hold_guard from public, anon, authenticated, service_role;

create function studio_idea_hold_guard.b64url(s text) returns bytea
language sql immutable strict set search_path=pg_catalog,pg_temp as $$
  select decode(translate(s,'-_','+/')||repeat('=',(4-length(s)%4)%4),'base64')
$$;
create function studio_idea_hold_guard.uint(b bytea) returns numeric
language plpgsql immutable strict set search_path=pg_catalog,pg_temp as $$
declare n numeric:=0; i integer;
begin
  for i in 0..length(b)-1 loop n:=n*256+get_byte(b,i); end loop;
  return n;
end $$;
-- RSASSA-PKCS1-v1_5 / SHA-256; fixed 2048-bit modulus and 65537 exponent.
-- Require the entire encoded message (including all FF padding and DigestInfo).
create function studio_idea_hold_guard.rs256(message text, sig bytea, jwk jsonb) returns boolean
language plpgsql immutable strict set search_path=pg_catalog,pg_temp as $$
declare modulus bytea; n numeric; s numeric; v numeric; i integer; expected bytea;
begin
  if jwk->>'kty' is distinct from 'RSA' or jwk->>'alg' is distinct from 'RS256'
     or jwk->>'e' is distinct from 'AQAB' or length(sig)<>256
     or coalesce(jwk->>'n','') !~ '^[A-Za-z0-9_-]{342}$' then return false; end if;
  modulus:=studio_idea_hold_guard.b64url(jwk->>'n');
  if length(modulus)<>256 or get_byte(modulus,0)<128 or get_byte(modulus,255)%2<>1 then return false; end if;
  n:=studio_idea_hold_guard.uint(modulus); s:=studio_idea_hold_guard.uint(sig);
  if s>=n then return false; end if;
  v:=s;
  for i in 1..16 loop v:=mod(v*v,n); end loop;
  v:=mod(v*s,n);
  expected:=decode('0001'||repeat('ff',202)||'003031300d060960864801650304020105000420','hex')
    ||extensions.digest(convert_to(message,'UTF8'),'sha256');
  return v=studio_idea_hold_guard.uint(expected);
exception when others then return false;
end $$;

-- Fetch only the pinned Cloudflare Access issuer's public signing keys; no
-- credentials are sent to the cert endpoint. No background/recurring reads.
create function studio_idea_hold_guard.issuer_keys() returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare response extensions.http_response;
begin
  perform extensions.http_reset_curlopt();
  if not extensions.http_set_curlopt('CURLOPT_SSL_VERIFYPEER','1')
     or not extensions.http_set_curlopt('CURLOPT_SSL_VERIFYHOST','2')
     or not extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS','5000')
     or not extensions.http_set_curlopt('CURLOPT_CONNECTTIMEOUT_MS','3000') then return null; end if;
  select * into response from extensions.http_get('https://chicagoshining.cloudflareaccess.com/cdn-cgi/access/certs');
  perform extensions.http_reset_curlopt();
  if response.status<>200 or length(response.content)>32768 then return null; end if;
  return response.content::jsonb;
exception when others then
  perform extensions.http_reset_curlopt(); return null;
end $$;

-- Separate pure verification for signed fixtures. Pin issuer, application,
-- personal subject and the independently stored owner email; never trust a
-- role claim, email header, synthetic cron authorization, or client actor ID.
create function studio_idea_hold_guard.verify_assertion(token text, keys jsonb, owner_email text, now_epoch numeric)
returns boolean language plpgsql stable set search_path=pg_catalog,pg_temp as $$
declare parts text[]; h jsonb; c jsonb; k jsonb; matches integer;
begin
  if token is null or length(token)>16384 or token !~ '^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$' then return false; end if;
  parts:=string_to_array(token,'.');
  h:=convert_from(studio_idea_hold_guard.b64url(parts[1]),'UTF8')::jsonb;
  c:=convert_from(studio_idea_hold_guard.b64url(parts[2]),'UTF8')::jsonb;
  if h->>'alg' is distinct from 'RS256' or coalesce(h->>'kid','') !~ '^[A-Za-z0-9_-]{1,128}$'
     or c->>'iss' is distinct from 'https://chicagoshining.cloudflareaccess.com'
     or jsonb_typeof(c->'aud') is distinct from 'array'
     or not coalesce(c->'aud' ? '24b8996bd2d4f59e068fe62c939415abb7c23a1f81a912d7a72d04522a9edbc0',false)
     or c->>'type' is distinct from 'app'
     or coalesce(c->>'sub','')='' or coalesce(c->>'common_name','')<>''
     or owner_email is null or lower(c->>'email') is distinct from owner_email
     or jsonb_typeof(c->'exp') is distinct from 'number'
     or jsonb_typeof(c->'iat') is distinct from 'number'
     or (c->>'exp')::numeric<=now_epoch or (c->>'iat')::numeric>now_epoch+30
     or (c ? 'nbf' and (jsonb_typeof(c->'nbf')<>'number' or (c->>'nbf')::numeric>now_epoch+30))
     then return false; end if;
  if jsonb_typeof(keys->'keys') is distinct from 'array' then return false; end if;
  select count(*) into matches from jsonb_array_elements(keys->'keys') j where j->>'kid'=h->>'kid';
  if matches<>1 then return false; end if;
  select j into k from jsonb_array_elements(keys->'keys') j where j->>'kid'=h->>'kid';
  return coalesce(studio_idea_hold_guard.rs256(parts[1]||'.'||parts[2],studio_idea_hold_guard.b64url(parts[3]),k),false);
exception when others then return false;
end $$;

create function studio_idea_hold_guard.is_held(status text, payload jsonb) returns boolean
language sql immutable set search_path=pg_catalog,pg_temp as $$
 select coalesce(status='On Hold',false) or coalesce(payload->>'Candidate_Status'='On Hold',false)
   or nullif(payload->>'Studio_Hold_At','') is not null
$$;
create function studio_idea_hold_guard.enforce() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
  if tg_op='TRUNCATE' then
    if exists(select 1 from public.idea_candidates i where studio_idea_hold_guard.is_held(i.status,i.payload)) then
      raise exception using errcode='42501',message='Lifecycle holds require explicit authenticated owner release';
    end if;
    return null;
  end if;
  if not studio_idea_hold_guard.is_held(old.status,old.payload) then
    if tg_op='DELETE' then return old; end if; return new;
  end if;
  if tg_op='DELETE' then
    raise exception using errcode='42501',message='Held Ideas cannot be deleted; explicit owner release required';
  end if;
  if old.id is distinct from new.id or old.airtable_record_id is distinct from new.airtable_record_id
     or old.content_profile_id is distinct from new.content_profile_id
     or old.production_mode is distinct from new.production_mode
     or old.production_source is distinct from new.production_source
     or old.payload->'Studio_Production_Mode' is distinct from new.payload->'Studio_Production_Mode'
     or old.payload->'Studio_Production_Source' is distinct from new.payload->'Studio_Production_Source'
     or old.payload->'Promoted_Content_Record_ID' is distinct from new.payload->'Promoted_Content_Record_ID'
     or old.payload->'Content Items' is distinct from new.payload->'Content Items'
     then raise exception using errcode='42501',message='Held Idea identity, mode and promotion are protected'; end if;
  if old.status is distinct from new.status
     or old.payload->'Candidate_Status' is distinct from new.payload->'Candidate_Status'
     or old.payload->'Studio_Hold_At' is distinct from new.payload->'Studio_Hold_At'
     or old.payload->'Studio_Hold_By' is distinct from new.payload->'Studio_Hold_By'
     or old.payload->'Studio_PreHold_Status' is distinct from new.payload->'Studio_PreHold_Status' then
    delete from studio_idea_hold_guard.release_permits p where p.idea_id=old.id and p.tx=txid_current()
       and p.before_revision=old.updated_at and p.before_hold=old.payload->'Studio_Hold_At'
       and p.after_status=new.status and p.after_payload=new.payload;
    if not found then raise exception using errcode='42501',message='Lifecycle holds require explicit authenticated owner release'; end if;
  end if;
  return new;
end $$;

-- Only this RPC can mint a single-use permit. Its signed personal assertion
-- is checked in the DB, not by a Worker boolean or the shared service role.
create function public.studio_release_idea_lifecycle_hold(p_idea_id text,p_expected_revision timestamptz,
  p_expected_hold_at text,p_access_assertion text,p_arming jsonb default null) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare i public.idea_candidates%rowtype; restored text; replacement jsonb; profile_rec text; owner_email text;
  keys jsonb; marker jsonb; saved_ids jsonb; result jsonb;
begin
  select email into owner_email from studio_idea_hold_guard.owner_identity where singleton;
  if p_access_assertion is null or length(p_access_assertion)>16384 or p_access_assertion !~ '^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$' then
    raise exception using errcode='42501',message='Authenticated Studio owner required';
  end if;
  keys:=studio_idea_hold_guard.issuer_keys();
  if not studio_idea_hold_guard.verify_assertion(p_access_assertion,keys,owner_email,extract(epoch from clock_timestamp())) then
    raise exception using errcode='42501',message='Authenticated Studio owner required';
  end if;
  select * into i from public.idea_candidates where airtable_record_id=p_idea_id for update;
  if not found or i.status is distinct from 'On Hold' or i.updated_at is distinct from p_expected_revision
     or p_expected_hold_at is null or p_expected_hold_at='' or i.payload->>'Studio_Hold_At' is distinct from p_expected_hold_at
     or nullif(i.payload->>'Promoted_Content_Record_ID','') is not null
     or coalesce(i.payload->'Content Items','[]'::jsonb) not in ('[]'::jsonb,'null'::jsonb) then
    raise exception using errcode='PT409',message='Hold or Idea revision changed; reopen Manage';
  end if;
  restored:=case when i.payload->>'Studio_PreHold_Status' in ('Generated','Tune Requested','Rejected')
    then i.payload->>'Studio_PreHold_Status' else 'Generated' end;
  replacement:=i.payload||jsonb_build_object('Candidate_Status',restored,'Studio_PreHold_Status',null,'Studio_Hold_At',null,'Studio_Hold_By',null);
  select airtable_record_id into profile_rec from public.content_profiles where id=i.content_profile_id;
  if p_arming is not null and p_arming<>'null'::jsonb then
    marker:=case jsonb_typeof(i.payload->'Studio_Photo_Match_JSON') when 'string'
      then (i.payload->>'Studio_Photo_Match_JSON')::jsonb else i.payload->'Studio_Photo_Match_JSON' end;
    saved_ids:=i.payload->'Studio_Matched_Media_Assets';
    if restored<>'Generated' or i.production_mode<>'automatic' or i.production_source<>'idea'
       or i.payload->>'Studio_Photo_Wait_Status' is distinct from 'Ready'
       or i.payload->'Studio_Candidate_Manual_Selection' is distinct from 'true'::jsonb
       or marker->>'source' is distinct from 'held_operator_selection' or marker->>'action' is distinct from 'ready'
       or marker->>'hold_at' is distinct from p_expected_hold_at
       or p_arming->>'schema' is distinct from 'studio.idea-arming.1' or p_arming->>'source' is distinct from 'photo_wait_ready'
       or p_arming->>'idea_id' is distinct from p_idea_id or p_arming->>'profile_id' is distinct from profile_rec
       or p_arming->>'request_id' is distinct from marker->>'request_id'
       or p_arming->'selected_ids' is distinct from saved_ids
       or coalesce(p_arming->>'selection_revision','') !~ '^[0-9a-f-]{36}$'
       then raise exception using errcode='PT409',message='Saved image selection changed; reopen Manage'; end if;
    replacement:=replacement||jsonb_build_object('Studio_Idea_Arming_Receipt',p_arming);
  end if;
  insert into studio_idea_hold_guard.release_permits values(i.id,txid_current(),i.updated_at,i.payload->'Studio_Hold_At',restored,replacement);
  update public.idea_candidates set status=restored,payload=replacement,updated_at=clock_timestamp() where id=i.id
    returning to_jsonb(idea_candidates)||jsonb_build_object('content_profile_airtable_id',profile_rec) into result;
  if exists(select 1 from studio_idea_hold_guard.release_permits where idea_id=i.id) then
    raise exception 'Lifecycle release permit not consumed';
  end if;
  insert into studio_idea_hold_guard.release_audit values(i.id,p_expected_hold_at,clock_timestamp(),'recaKAksAFrEv21RO',i.updated_at,restored);
  return result;
end $$;
revoke all on all functions in schema studio_idea_hold_guard from public, anon, authenticated, service_role;
revoke all on function public.studio_release_idea_lifecycle_hold(text,timestamptz,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.studio_release_idea_lifecycle_hold(text,timestamptz,text,text,jsonb) to service_role;

-- AFTER is deliberate: check the final row after every BEFORE trigger.
create trigger zz_owner_idea_lifecycle_hold_guard after update or delete on public.idea_candidates
for each row execute function studio_idea_hold_guard.enforce();
create trigger zz_owner_idea_lifecycle_hold_truncate before truncate on public.idea_candidates
for each statement execute function studio_idea_hold_guard.enforce();
alter table public.idea_candidates enable always trigger zz_owner_idea_lifecycle_hold_guard;
alter table public.idea_candidates enable always trigger zz_owner_idea_lifecycle_hold_truncate;
