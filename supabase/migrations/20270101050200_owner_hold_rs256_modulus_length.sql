-- PostgreSQL regular-expression repetition is bounded at 255.
create or replace function studio_idea_hold_guard.rs256(message text, sig bytea, jwk jsonb) returns boolean
language plpgsql immutable strict set search_path=pg_catalog,pg_temp as $$
declare modulus bytea; n numeric; s numeric; v numeric; i integer; expected bytea;
begin
  if jwk->>'kty' is distinct from 'RSA' or jwk->>'alg' is distinct from 'RS256'
     or jwk->>'e' is distinct from 'AQAB' or length(sig)<>256
     or length(coalesce(jwk->>'n',''))<>342 or coalesce(jwk->>'n','') !~ '^[A-Za-z0-9_-]+$' then return false; end if;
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

