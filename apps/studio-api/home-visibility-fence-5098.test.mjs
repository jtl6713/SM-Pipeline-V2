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
 assert.deepEqual(sealHomeVisibilityFence(a,a,scope,at),{schema:2,token:a,scope,observedAt:at});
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
 for(const [p,k,t] of [[null,scope,at],[proof,'different',at],[proof,scope,at+1],[{...proof,schema:1},scope,at],[{...proof,observedAt:3000},scope,3000]]){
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


// #5098 Home-only proof eligibility must follow the actual delta identity and
// version receipts, not merely the equal global snapshot digest. No extra reads.
test('delta witness refuses missing, mismatched, duplicate or incomplete rows without changing the existing scan/result behavior',async()=>{
 const {scanDashboardOutputs,deltaSelectKey}=await import('./home-dashboard-delta-scan.mjs');
 const profile='00000000-0000-4000-8000-000000000001',id='rec00000000000001',other='rec00000000000002';
 const select='airtable_record_id,content_profile_id,output_status,content_items(id)';
 const row=(key,v)=>({airtable_record_id:key,content_profile_id:profile,output_status:'Rendered',content_items:{id:key},studio_row_version:v});
 const narrow=(key,v)=>({airtable_record_id:key,content_profile_id:profile,studio_row_version:v,content_items:{id:key}});
 const old=[row(id,1),row(other,1)];let calls=0,narrowRows,changedRows;
 const cache={load:async()=>({schema:1,profileUuid:profile,selectKey:deltaSelectKey(select),savedAt:1000,rows:old}),save:async()=>true};
 const run=async()=>scanDashboardOutputs({get:async()=>{calls++;return changedRows},scan:async()=>{calls++;return narrowRows},basePath:'platform_outputs?content_profile_id=eq.'+profile,select,ownerPart:'content_items(id)',profileUuid:profile,cache,now:2000});
 narrowRows=[narrow(id,1)];changedRows=[];calls=0;
 const unchanged=await run();assert.equal(unchanged.witnessComplete,true);assert.equal(unchanged.rows.length,1);assert.equal(calls,1); // removed old row excluded
 narrowRows=[narrow(id,2)];changedRows=[row(id,2)];calls=0;
 assert.equal((await run()).witnessComplete,true);assert.equal(calls,2);
 changedRows=[];calls=0;
 const missing=await run();assert.equal(missing.witnessComplete,false);assert.equal(missing.rows.length,0);assert.equal(calls,2);
 changedRows=[row(id,3)];calls=0;
 assert.equal((await run()).witnessComplete,false);assert.equal(calls,2);
 changedRows=[{...row(id,2),output_status:undefined}];delete changedRows[0].output_status;
 assert.equal((await run()).witnessComplete,false);
 narrowRows=[narrow(id,1),narrow(id,1)];changedRows=[];
 assert.equal((await run()).witnessComplete,false);
 narrowRows=[narrow(id,1)];delete narrowRows[0].content_items;
 assert.equal((await run()).witnessComplete,false);
});
test('complete full reads may certify; a failed or partial versioned fallback may not',async()=>{
 const {scanDashboardOutputs}=await import('./home-dashboard-delta-scan.mjs');
 const profile='00000000-0000-4000-8000-000000000001',id='rec00000000000001';
 const select='airtable_record_id,content_profile_id,output_status';
 const good={airtable_record_id:id,content_profile_id:profile,output_status:'Rendered'};
 const args={get:async()=>[],basePath:'platform_outputs?content_profile_id=eq.'+profile,select,ownerPart:'',profileUuid:profile,now:2000};
 assert.equal((await scanDashboardOutputs({...args,cache:null,scan:async()=>[good]})).witnessComplete,true);
 assert.equal((await scanDashboardOutputs({...args,cache:null,scan:async()=>[{...good,output_status:undefined}].map(({output_status,...r})=>r)})).witnessComplete,false);
 assert.equal((await scanDashboardOutputs({...args,cache:{load:async()=>null,save:async()=>true},scan:async()=>[good]})).witnessComplete,false);
});
test('activation rollback environment false wins even when the source default is true',async()=>{
 const source=fs.readFileSync(new URL('./home-visibility-fence-5098.mjs',import.meta.url),'utf8');
 const active=await import('data:text/javascript;base64,'+Buffer.from(source.replace('HOME_VISIBILITY_FENCE_5098_ENABLED=false','HOME_VISIBILITY_FENCE_5098_ENABLED=true')).toString('base64'));
 assert.equal(active.homeVisibilityFenceEnabled({}),true);
 let calls=0;assert.equal(await active.readHomeVisibilityFence({STUDIO_HOME_VISIBILITY_FENCE_5098:'false'},async()=>{calls++;return a}),null);
 assert.equal(calls,0);
});
test('both Home generations require explicit complete source evidence before sealing',()=>{
 const read=name=>fs.readFileSync(new URL('./'+name,import.meta.url),'utf8');
 assert.match(read('home-dashboard-cache.mjs'),/source\.sourceVisibilityComplete===true\?sealHomeVisibilityFence/);
 assert.match(read('home-dashboard-source.mjs'),/sourceVisibilityComplete&&analytics\?\.sourceVisibilityComplete===true/);
 assert.match(read('home-dashboard-analytics.mjs'),/sourceVisibilityComplete&&publication!==null&&production!==null&&recovery!==null/);
 assert.match(read('supabase-pipeline-reads.mjs'),/if\(result\.witnessComplete!==true\)sourceVisibilityComplete=false/);
 assert.match(read('worker-functions-04.mjs'),/visibilityEvidence\.complete===true&&beforeFence&&afterFence/);
 assert.match(read('worker-functions-04.mjs'),/options\.visibilityEvidence\.complete=pack\.sourceVisibilityComplete===true&&supabaseIdeasUsable/);
});

// #5262 shares the delta helper for production_requests. Home-only proof
// eligibility must not alter that lane's returned shape, selectors or reads.
test('request delta discovery retains its existing identity-only result and budget',async()=>{
 const {scanDashboardOutputs,deltaSelectKey}=await import('./home-dashboard-delta-scan.mjs');
 const id='rec00000000000001',select='airtable_record_id,status',row={airtable_record_id:id,status:'Draft',studio_row_version:1};
 const cache={load:async()=>({schema:1,profileUuid:'requests',selectKey:deltaSelectKey(select),savedAt:1000,rows:[row]}),save:async()=>assert.fail('unchanged request must not write cache')};
 let calls=0;
 const result=await scanDashboardOutputs({get:async()=>assert.fail('unchanged request must not fetch wide row'),scan:async(_get,path)=>{calls++;assert.match(path,/select=airtable_record_id,studio_row_version$/);return [{airtable_record_id:id,studio_row_version:1}]},basePath:'production_requests?status=eq.Draft',select,ownerPart:'',profileUuid:null,identity:'airtable_record_id',cacheKey:'requests',cache,now:2000});
 assert.deepEqual(result,{rows:[{airtable_record_id:id,status:'Draft'}],mode:'delta',fetched:0});assert.equal(calls,1);
});
