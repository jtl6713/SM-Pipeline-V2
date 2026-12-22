import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {classifyHomeVisibilityBuild,HOME_VISIBILITY_RPC,readHomeVisibilityFence,sealHomeVisibilityFence,checkHomeVisibilityFence,readExistingHomeVisibilityReceipt,readHomeProofProfiles,HOME_PROOF_PROFILE_PATH} from './home-visibility-fence-5098.mjs';
const a='a'.repeat(64),b='b'.repeat(64),scope='rec00000000000001',at=1000,clock=()=>2000;
test('disabled source witness has zero requests; enabled uses only a bounded scalar GET',async()=>{
 let count=0;
 const read=async (path,options)=>{count++;assert.equal(path,HOME_VISIBILITY_RPC);assert.equal(options.headers.Prefer,'count=none');assert.ok(options.signal);return a};
 assert.equal(await readHomeVisibilityFence({STUDIO_HOME_VISIBILITY_FENCE_5098:'false'},read),null);assert.equal(count,0);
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
 assert.match(read('home-dashboard-cache.mjs'),/source\.sourceVisibilityComplete===true\?\(scoped\?sealHomeScopedRevision\([^)]*\):sealHomeVisibilityFence/);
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

test('protected proof-only canary inspects exactly one authorized immutable head and one scalar, returning no private token or data',async()=>{
 const profiles=[{id:scope,name:'Fixture',theme:'fixture',timezone:'America/Chicago'}];
 const base='1760000000000-00000000-0000-4000-8000-000000000001';
 let heads=0,scalars=0;
 const head={base,scope,observedAt:at,aggregate:{generation:base+'.filters',profiles},visibilityFence:sealHomeVisibilityFence(a,a,scope,at)};
 const input={profiles,clock,freshMs:5000,enabled:true,readHead:async now=>{heads++;assert.equal(now,2000);return head},readFence:async()=>{scalars++;return a}};
 const receipt=await readExistingHomeVisibilityReceipt(input);
 assert.deepEqual(receipt,{status:200,body:{proofOnly:true,refreshRequested:false,ok:true,sourceCurrentness:'unchanged',sourceVerifiedAt:2000,source:'supabase',generation:base,observedAt:at,authorizedProfileCount:1,scopeMatched:true}});
 assert.equal(heads,1);assert.equal(scalars,1);
 assert.doesNotMatch(JSON.stringify(receipt),new RegExp(a+'|Fixture|'+scope));
 const fail=await readExistingHomeVisibilityReceipt({...input,readFence:async()=>{scalars++;return b}});
 assert.equal(fail.status,409);assert.equal(fail.body.sourceCurrentness,'changed_or_unverified');assert.equal(fail.body.refreshRequested,false);
 assert.equal(heads,2);assert.equal(scalars,2);
});
test('proof-only canary disabled, missing, stale, mismatched or incomplete generations never admit refresh or read the scalar',async()=>{
 const profiles=[{id:scope,name:'Fixture'}],base='1760000000000-00000000-0000-4000-8000-000000000001';
 const head={base,scope,observedAt:at,aggregate:{generation:base+'.filters',profiles},visibilityFence:sealHomeVisibilityFence(a,a,scope,at)};
 let heads=0;
 const args={profiles,clock,freshMs:5000,enabled:true,readHead:async()=>{heads++;return head},readFence:async()=>assert.fail('unexpected scalar')};
 for(const patch of [{enabled:false},{profiles:[]},{profiles:[profiles[0],profiles[0]]}])assert.notEqual((await readExistingHomeVisibilityReceipt({...args,...patch})).status,200);
 assert.equal(heads,0);
 for(const h of [null,{...head,observedAt:3000},{...head,scope:'other'},{...head,aggregate:{...head.aggregate,profiles:[{...profiles[0],name:'different'}]}},{...head,aggregate:{...head.aggregate,generation:'different'}},{...head,visibilityFence:null},{...head,visibilityFence:{...head.visibilityFence,scope:'different'}}]){
  const r=await readExistingHomeVisibilityReceipt({...args,readHead:async()=>h});assert.notEqual(r.status,200);assert.equal(r.body.sourceCurrentness,'unknown');assert.equal(r.body.refreshRequested,false);
 }
 const expired=await readExistingHomeVisibilityReceipt({...args,freshMs:500});assert.equal(expired.status,409);
 const error=await readExistingHomeVisibilityReceipt({...args,readHead:async()=>{throw Error('fixture')}});assert.equal(error.status,503);
});
test('proof-only route is exact and returns before any capacity, records or refresh path',()=>{
 const source=fs.readFileSync(new URL('./home-dashboard-v2-http.mjs',import.meta.url),'utf8');
 const proof=source.indexOf("if(q.has('proof_only'))"),capacity=source.indexOf("if(url.pathname.endsWith('/capacity'))");
 assert.ok(proof>=0&&capacity>proof);
 const branch=source.slice(proof,capacity);
 assert.match(branch,/url\.pathname!=='\/api\/profiles\/overview\/v2'/);
 assert.match(branch,/\[\.\.\.q\.keys\(\)\]\.length!==1/);
 assert.match(branch,/return readExistingHomeVisibilityReceipt/);
 assert.doesNotMatch(branch,/enqueue\(|refreshDashboardCache\(|readCapacity\(/);
});

test('proof-only actor scope uses one compact active projection, exact mapper and ordinary membership policy',async()=>{
 const authorization={authorized:true,organization:{record_id:'org1'},permissions:{tenant_admin:true}};
 const row=(id,org)=>({airtable_record_id:id,profile_name:'Profile',brand_name:'Brand',market_name:null,active:true,org,brand:['brand1'],profile_name_fallback:'ignored',brand_name_fallback:null,market_name_fallback:'City',profile_key:'fixture',timezone:'America/Chicago',state_region:null});
 const other='rec00000000000002';let reads=0,mapped=0;
 const args={authorization,read:async(path,options)=>{reads++;assert.equal(path,HOME_PROOF_PROFILE_PATH);assert.match(path,/active=eq.true.*&limit=21$/);assert.doesNotMatch(path,/platform_setup(?:,|&|$)|select=\*/);assert.ok(options.signal);return [row(scope,['org1']),row(other,['org2'])]},membershipAllowsBrand:(a,b)=>{assert.equal(a,authorization);assert.deepEqual(b,['brand1']);return true;},mapProfile:r=>{mapped++;assert.equal(r.fields.Profile_Name,'Profile');assert.equal(r.fields.Market_Name,'City');assert.equal(r.fields.Profile_Key,'fixture');return {id:r.id,city_label:'City',theme:r.fields.Profile_Key,timezone:r.fields.Timezone};}};
 assert.deepEqual(await readHomeProofProfiles(args),[{id:scope,name:'City',theme:'fixture',timezone:'America/Chicago'}]);assert.equal(reads,1);assert.equal(mapped,1);
 assert.equal(await readHomeProofProfiles({...args,authorization:{authorized:false}}),null);assert.equal(reads,1);
 for(const rows of [[row(scope,['org1']),row(scope,['org1'])],Array(21).fill(row(scope,['org1'])),[{...row(scope,['org1']),org:'malformed'}], [{...row(scope,['org1']),profile_name:'x'.repeat(17000)}]]){
  assert.equal(await readHomeProofProfiles({...args,read:async()=>rows}),null);
 }
 const denied=await readHomeProofProfiles({...args,membershipAllowsBrand:()=>false});assert.deepEqual(denied,[]);
});
test('protected workflow separates proof-only activation from regular force refresh and guards against silent reactivation',()=>{
 const source=fs.readFileSync(new URL('../../.github/workflows/deploy-cloudflare-worker-production.yml',import.meta.url),'utf8');
 const ordinary=source.slice(source.indexOf('      - name: Verify authoritative All Profiles force refresh'),source.indexOf('      - name: Verify Home source currentness'));
 const proof=source.slice(source.indexOf('      - name: Verify Home source currentness'),source.indexOf('      - name: Verify Factory batch rollout'));
 assert.match(ordinary,/if: env\.HOME_SOURCE_ACTIVATION_5098 != 'true'/);assert.match(ordinary,/-X POST/);
 assert.match(proof,/if: env\.HOME_SOURCE_ACTIVATION_5098 == 'true'/);
 assert.match(proof,/\.sourceCurrentness=="unchanged"/);assert.match(proof,/\.observedAt>=\$active/);
 assert.match(proof,/\.refreshRequested==false/);assert.match(proof,/\.authorizedProfileCount==4/);
 assert.equal((proof.match(/CODE=\$\(curl/g)||[]).length,1);
 assert.doesNotMatch(proof,/--retry|-X POST|overview-refresh|while |for .* in /);
 assert.match(source,/test "\$GITHUB_RUN_ATTEMPT" = 1/);
 assert.match(source,/test "\$CURRENT" = "\$\(cat \/tmp\/active-after.txt\)"/);
 assert.match(source,/production\/studio-home-source-5098/);
 assert.match(source,/receipt_commits\+=\("\$marker_commit"\)/);
 assert.match(source,/\.status=="completed" and \.conclusion=="success"/);
 assert.match(source,/Home source-only same-scope proof passed/);
 assert.match(source,/Ordinary force-refresh not exercised by source-only activation/);
 const worker=fs.readFileSync(new URL('./worker.js',import.meta.url),'utf8');
 const start=worker.indexOf('if(url.searchParams.has("proof_only"))');
 const route=worker.slice(start,worker.indexOf('const scoped = await resolveFactoryReviewResolveAuthorization',start));
 assert.match(route,/requirePermission\(authorization,"tenant_admin"\)/);
 assert.match(route,/resolveProtectedHomeProofProfiles/);
 assert.match(route,/dashboardV2Request\(env,url,profiles,\{\}\)/);
 assert.doesNotMatch(route,/reviewAuthorizedProfiles\(/);
});

test('natural build separates complete source, unavailable scalar, and global transaction churn without certification changes',()=>{
 const input={enabled:true,sourceComplete:true,before:a,after:a,proof:sealHomeVisibilityFence(a,a,scope,at)};
 assert.equal(classifyHomeVisibilityBuild({...input,enabled:false}),null);
 assert.deepEqual(classifyHomeVisibilityBuild({...input,sourceComplete:false,before:null,after:null,proof:null}),{sourceComplete:false,before:'unavailable',after:'not_attempted',snapshot:'not_comparable',seal:'source_incomplete'});
 assert.equal(classifyHomeVisibilityBuild({...input,before:null,after:null,proof:null}).seal,'before_unavailable');
 assert.equal(classifyHomeVisibilityBuild({...input,after:null,proof:null}).seal,'after_unavailable');
 // Unrelated database commit can change the global token even if the Home read is identical.
 assert.equal(classifyHomeVisibilityBuild({...input,after:b,proof:null}).seal,'snapshot_changed_during_build');
 assert.equal(classifyHomeVisibilityBuild({...input,sourceComplete:false,after:b,proof:null}).snapshot,'different');
 assert.equal(classifyHomeVisibilityBuild({...input,proof:null}).seal,'invalid_seal');
 assert.deepEqual(classifyHomeVisibilityBuild(input),{sourceComplete:true,before:'valid',after:'valid',snapshot:'same',seal:'sealed'});
 assert.doesNotMatch(JSON.stringify(classifyHomeVisibilityBuild(input)),new RegExp(a+'|'+scope));
});
test('protected failure receipt records an allowlisted build/check stage without raw witnesses, extra reads, or public response changes',async()=>{
 const profiles=[{id:scope,name:'Fixture'}],base='1760000000000-00000000-0000-4000-8000-000000000001';
 const proof=sealHomeVisibilityFence(a,a,scope,at);
 const diagnostic=classifyHomeVisibilityBuild({enabled:true,sourceComplete:true,before:a,after:b,proof:null});
 const head={base,scope,observedAt:at,aggregate:{generation:base+'.filters',profiles},visibilityFence:null,visibilityFenceDiagnostic:{...diagnostic,secret:a}};
 let calls=0;
 const args={profiles,clock,freshMs:5000,enabled:true,readHead:async()=>head,readFence:async()=>{calls++;return null}};
 const missing=await readExistingHomeVisibilityReceipt(args);
 assert.equal(missing.status,409);assert.equal(missing.body.reason,'sealed_proof_missing');assert.deepEqual(missing.body.buildDiagnostic,diagnostic);
 assert.equal(calls,0);assert.equal(missing.body.refreshRequested,false);assert.doesNotMatch(JSON.stringify(missing),new RegExp(a+'|'+scope+'|Fixture|secret'));
 const invalid=await readExistingHomeVisibilityReceipt({...args,readHead:async()=>({...head,visibilityFence:{...proof,scope:'other'},visibilityFenceDiagnostic:{...diagnostic,seal:a}})});
 assert.equal(invalid.body.reason,'sealed_proof_invalid');assert.equal(invalid.body.buildDiagnostic,null);assert.equal(calls,0);
 const unavailable=await readExistingHomeVisibilityReceipt({...args,readHead:async()=>({...head,visibilityFence:proof})});
 assert.equal(unavailable.body.reason,'check_unavailable');assert.equal(calls,1);assert.equal(unavailable.body.sourceCurrentness,'unknown');
 const changed=await readExistingHomeVisibilityReceipt({...args,readHead:async()=>({...head,visibilityFence:proof}),readFence:async()=>{calls++;return b}});
 assert.equal(changed.body.reason,'snapshot_changed_since_build');assert.equal(calls,2);assert.equal(changed.body.sourceCurrentness,'changed_or_unverified');
 assert.deepEqual(await checkHomeVisibilityFence(proof,scope,at,async()=>b,{clock}),{sourceCurrentness:'changed_or_unverified',sourceVerifiedAt:null});
});
test('diagnostic is attached only to the private head, not the index or public aggregate',()=>{
 const source=fs.readFileSync(new URL('./home-dashboard-cache.mjs',import.meta.url),'utf8');
 assert.match(source,/classifyHomeVisibilityBuild\(\{enabled:scoped\|\|homeVisibilityFenceEnabled\(env\)/);
 assert.match(source,/homePastDueCount:index\.homePastDueCount,visibilityFence,\.\.\.\(visibilityFenceDiagnostic\?\{visibilityFenceDiagnostic\}:\{\}\)/);
 assert.match(source,/return panelId\?\{\.\.\.head\.aggregate,panels:head\.aggregate\.panels\.filter\(p=>p\.id===panelId\)\}:head\.aggregate/);
});

test('protected bridge preserves only the fixed diagnostic classification in its sanitized artifact',()=>{
 const workflow=fs.readFileSync(new URL('../../.github/workflows/deploy-cloudflare-worker-production.yml',import.meta.url),'utf8');
 const i=workflow.indexOf('if (url.pathname === "/$TOKEN/home-source-proof-5098")');
 const bridge=workflow.slice(i,workflow.indexOf('const scrip',i));
 assert.match(bridge,/const buildDiagnostic=b&&typeof b\.sourceComplete==="boolean"/);
 assert.match(bridge,/\{sourceComplete:b\.sourceComplete,before:b\.before,after:b\.after,snapshot:b\.snapshot,seal:b\.seal\}/);
 assert.match(bridge,/reason:d\.reason,buildDiagnostic/);
 assert.doesNotMatch(bridge,/\.\.\.b|\.\.\.d|d\.visibilityFence|b\.token/);
});

test('scoped witness is OFF by default and cannot be turned on by environment true',async()=>{
 const m=await import('./home-scoped-revision-5098.mjs');
 assert.equal(m.homeScopedRevisionMode({STUDIO_HOME_SCOPED_REVISION_5098:'true',STUDIO_HOME_VISIBILITY_FENCE_5098:'true'}),'off');
 assert.equal(await m.readHomeScopedRevision({},[{id:scope}],async()=>assert.fail('OFF RPC')),null);
 const source=fs.readFileSync(new URL('./home-scoped-revision-5098.mjs',import.meta.url),'utf8').replace("'./home-visibility-fence-5098.mjs'",JSON.stringify(new URL('./home-visibility-fence-5098.mjs',import.meta.url).href));
 const on=await import('data:text/javascript;base64,'+Buffer.from(source.replace('HOME_SCOPED_REVISION_CAPTURE_5098_ENABLED=false','HOME_SCOPED_REVISION_CAPTURE_5098_ENABLED=true')).toString('base64'));
 assert.equal(on.homeScopedRevisionMode({}),'capture');
 assert.equal(on.homeScopedRevisionMode({STUDIO_HOME_VISIBILITY_FENCE_5098:'false'}),'off');
 let calls=0;
 const read=async(path,options)=>{calls++;assert.equal(path,on.HOME_SCOPED_REVISION_RPC+'?profile_ids='+encodeURIComponent('{'+scope+',rec00000000000002}'));assert.equal(options.headers.Prefer,'count=none');assert.ok(options.signal);return a};
 assert.equal(await on.readHomeScopedRevision({},[{id:'rec00000000000002'},{id:scope}],read),a);
 assert.equal(calls,1); assert.equal(on.scopedRevisionEpoch(a),a.slice(0,32));
 assert.equal(await on.readHomeScopedRevision({},[{id:scope},{id:scope}],read),null);
 assert.equal(calls,1);
 assert.equal(await on.readHomeScopedRevision({},[{id:scope}],async()=>[a]),null);
 assert.equal(await on.readHomeScopedRevision({},[{id:scope}],async()=>{throw Error('timeout')}),null);
});
test('scoped schema never treats a legacy database-wide proof as valid',async()=>{
 const {sealHomeScopedRevision}=await import('./home-scoped-revision-5098.mjs');
 const old=sealHomeVisibilityFence(a,a,scope,at),proof=sealHomeScopedRevision(a,a,scope,at);
 assert.equal(proof.schema,3); assert.equal(sealHomeScopedRevision(a,b,scope,at),null);
 let calls=0;const read=async()=>{calls++;return a};
 assert.equal((await checkHomeVisibilityFence(old,scope,at,read,{clock,proofSchema:3})).sourceCurrentness,'unknown');
 assert.equal((await checkHomeVisibilityFence(proof,scope,at,read,{clock})).sourceCurrentness,'unknown');
 assert.equal(calls,0);
 assert.equal((await checkHomeVisibilityFence(proof,scope,at,read,{clock,proofSchema:3})).sourceCurrentness,'unchanged');
 assert.equal(calls,1);
});
test('scoped delta epoch never forces a scan or relabels unchanged cached rows from an older incarnation',async()=>{
 const {scanDashboardOutputs,deltaSelectKey,DELTA_COVERED_FULL_SCAN_MS}=await import('./home-dashboard-delta-scan.mjs');
 const profile='00000000-0000-4000-8000-000000000001',id='rec00000000000001',other='rec00000000000002';
 const epoch='a'.repeat(32),oldEpoch='b'.repeat(32),select='airtable_record_id,content_profile_id,output_status';
 const row=(key,v)=>({airtable_record_id:key,content_profile_id:profile,output_status:'Rendered',studio_row_version:v});
 let state={schema:1,profileUuid:profile,selectKey:deltaSelectKey(select),savedAt:1000,rows:[row(id,1),row(other,1)],witnessEpoch:oldEpoch};
 let calls=0,wide=[];
 const cache={load:async()=>state,save:async(_,v)=>{state=v;return true}};
 const run=(now=2000,e=epoch)=>scanDashboardOutputs({get:async()=>{calls++;return wide},scan:async(_get,path)=>{calls++;return path.includes('output_status')?[row(id,1),row(other,2)]:[{airtable_record_id:id,content_profile_id:profile,studio_row_version:1},{airtable_record_id:other,content_profile_id:profile,studio_row_version:2}]},basePath:'platform_outputs?content_profile_id=eq.'+profile,select,ownerPart:'',profileUuid:profile,cache,now,witnessEpoch:e});
 wide=[row(other,2)];
 const delta=await run();assert.equal(delta.mode,'delta');assert.equal(calls,2);assert.equal(delta.witnessComplete,false);assert.equal(state.witnessEpoch,undefined);
 calls=0;const next=await run();assert.equal(next.mode,'delta');assert.equal(calls,1);assert.equal(next.witnessComplete,false);
 calls=0;const naturalFull=await run(1000+DELTA_COVERED_FULL_SCAN_MS);assert.equal(naturalFull.mode,'full_refresh');assert.equal(calls,1);assert.equal(naturalFull.witnessComplete,true);assert.equal(state.witnessEpoch,epoch);
 calls=0;const inherited=await run(1000+DELTA_COVERED_FULL_SCAN_MS+1);assert.equal(inherited.mode,'delta');assert.equal(calls,1);assert.equal(inherited.witnessComplete,true);
 calls=0;const missing=await run(1000+DELTA_COVERED_FULL_SCAN_MS+2,null);assert.equal(missing.witnessComplete,false);assert.equal(calls,1);
});
test('capture-only stage never certifies on ordinary v2 request and protected deploy rejects unreviewed flags',()=>{
 const http=fs.readFileSync(new URL('./home-dashboard-v2-http.mjs',import.meta.url),'utf8');
 assert.match(http,/sameProfiles&&scopedMode!=='capture'\?await checkHomeVisibilityFence/);
 assert.match(http,/proofSchema=scoped\?3:2/);
 const workflow=fs.readFileSync(new URL('../../.github/workflows/deploy-cloudflare-worker-production.yml',import.meta.url),'utf8');
 assert.match(workflow,/grep -Fxq 'export const HOME_SCOPED_REVISION_CAPTURE_5098_ENABLED=false;'/);
 assert.match(workflow,/grep -Fxq 'export const HOME_SCOPED_REVISION_CERTIFY_5098_ENABLED=false;'/);
});
