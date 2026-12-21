import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {HOME_VISIBILITY_RPC,readHomeVisibilityFence,sealHomeVisibilityFence,checkHomeVisibilityFence} from './home-visibility-fence-5098.mjs';
const a='a'.repeat(64),b='b'.repeat(64),scope='rec00000000000001',at=1000,clock=()=>2000;
test('disabled source witness has zero requests; enabled uses only a bounded scalar GET',async()=>{
 let count=0;
 const read=async (path,options)=>{count++;assert.equal(path,HOME_VISIBILITY_RPC);assert.equal(options.headers.Prefer,'count=none');assert.ok(options.signal);return a};
 assert.equal(await readHomeVisibilityFence({},read),null);assert.equal(count,0);
 assert.equal(await readHomeVisibilityFence({STUDIO_HOME_VISIBILITY_FENCE_5098:'true'},read),a);assert.equal(count,1);
});
test('only stable canonical source visibility seals a scope and observation',()=>{
 assert.equal(sealHomeVisibilityFence(a,b,scope,at),null);
 assert.equal(sealHomeVisibilityFence(null,null,scope,at),null);
 assert.equal(sealHomeVisibilityFence(a,a,'',at),null);
 assert.deepEqual(sealHomeVisibilityFence(a,a,scope,at),{schema:1,token:a,scope,observedAt:at});
});
test('unchanged check verifies source without changing observation time; new commits fail closed',async()=>{
 const proof=sealHomeVisibilityFence(a,a,scope,at);let calls=0;
 const read=async()=>{calls++;return a};
 assert.deepEqual(await checkHomeVisibilityFence(proof,scope,at,read,{clock}),{sourceCurrentness:'unchanged',sourceVerifiedAt:2000});
 assert.equal(calls,1);assert.equal(proof.observedAt,at);
 assert.deepEqual(await checkHomeVisibilityFence(proof,scope,at,async()=>b,{clock}),{sourceCurrentness:'changed_or_unverified',sourceVerifiedAt:null});
});
test('old schema, different scope, missing proof or wrong generation timestamp never perform a read',async()=>{
 let calls=0;const read=async()=>{calls++;return a};
 const proof=sealHomeVisibilityFence(a,a,scope,at);
 for(const [p,k,t] of [[null,scope,at],[proof,'different',at],[proof,scope,at+1],[{...proof,schema:2},scope,at],[{...proof,observedAt:3000},scope,3000]]){
  assert.deepEqual(await checkHomeVisibilityFence(p,k,t,read,{clock}),{sourceCurrentness:'unknown',sourceVerifiedAt:null});
 }
 assert.equal(calls,0);
});
test('timeout, malformed RPC, missing migration and unavailable primary do not certify',async()=>{
 const proof=sealHomeVisibilityFence(a,a,scope,at);
 for(const read of [async()=>null,async()=>[a],async()=>{throw Error('timeout')},()=>{throw Error('unavailable')}])
  assert.deepEqual(await checkHomeVisibilityFence(proof,scope,at,read,{clock}),{sourceCurrentness:'unknown',sourceVerifiedAt:null});
 for(const read of [async()=>null,async()=>[a],async()=>{throw Error('404')}])
  assert.equal(await readHomeVisibilityFence({STUDIO_HOME_VISIBILITY_FENCE_5098:'true'},read),null);
});
test('database witness is invoker-only, primary-only, scalar, and has no operational table access',()=>{
 const sql=fs.readFileSync(new URL('../../docs/supabase-migration/phase1-demand-refresh/001_home_visibility_fence.sql',import.meta.url),'utf8');
 assert.match(sql,/pg_current_snapshot\(\)/);assert.match(sql,/pg_is_in_recovery\(\)/);assert.match(sql,/security invoker/);
 assert.match(sql,/revoke all.*from public, anon, authenticated/i);
 assert.match(sql,/grant execute.*to service_role/i);
 assert.doesNotMatch(sql,/\b(?:insert into|update public\.|delete from|create trigger)\b/i);
});
