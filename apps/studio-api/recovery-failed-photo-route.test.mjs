import test from 'node:test';
import assert from 'node:assert/strict';
import {failedPhotoRouteHint,verifiedFailedPhotoRouteHints,runFailedPhotoRouteTick,sanitizeFailedPhotoRouteReceipt,makeFailedPhotoRouteHead,readFailedPhotoRouteHead} from './recovery-failed-photo-route.mjs';
const at=Date.parse('2026-12-22T15:04:00Z'),profileId='recBBBBBBBBBBBBBB',id='recAAAAAAAAAAAAAA';
const hint=(over={})=>({id,profileId,revision:'2026-12-22T14:00:01.123456Z',due:'2026-12-22T17:00:00Z',...over});
const row=()=>({airtable_record_id:id,updated_at:hint().revision,scheduled_post_date:hint().due,studio_scheduled_at:hint().due,
 platform:'TikTok',platform_output_type:'TikTok Slideshow',render_status:'Native Photo Route',publish_method:'Automated',
 output_status:'Approved for Publishing',review_status:'Approved',publish_status:'Failed',tiktok_draft_status:'Needs Asset Repair',
 do_not_publish:false,auto_publish_enabled:true,error_messages:{Publish_Error_Stage:'TTD0_ROUTE'}});
const bucket=()=>{const data=new Map();let rev=0;return {data,get:async k=>{const v=data.get(k);return v?{etag:v.etag,json:async()=>JSON.parse(v.body)}:null;},
 put:async(k,body,{onlyIf})=>{const old=data.get(k);if(onlyIf.etagMatches?old?.etag!==onlyIf.etagMatches:!!old)return null;data.set(k,{body,etag:String(++rev)});return {etag:String(rev)};}};};
const skip={status:'skipped',reason:'cached_revision_changed',publish_actions:0,schedule_actions:0};
const repaired={status:'repaired_metadata',output:13300,publish_actions:0,schedule_actions:0,rearm_authorized:false};
const run=(b,hints,repair,extra={})=>runFailedPhotoRouteTick({bucket:b,hints,repair,scheduledAt:at,now:()=>at,
 verifyScope:async()=>true,uuid:()=>crypto.randomUUID(),...extra});
test('Failed hints are private, exact, typed and no provider/hold authorizations',()=>{
 assert.deepEqual(failedPhotoRouteHint(row(),profileId),hint());
 for(const patch of [{publish_status:'Ready to Publish'},{platform:'Instagram'},{platform_output_type:'TikTok Video'},{do_not_publish:true},
  {publish_hold_reason:'owner'},{published_at:'2026-12-22T12:00:00Z'},{platform_post_url:'url'},{auto_publish_enabled:false},
  {studio_scheduled_at:null},{review_status:'Review Sent'},{updated_at:null}]){
  assert.equal(failedPhotoRouteHint({...row(),...patch},profileId),null);
 }
 for(const [k,v] of [['Publish_Error_Stage','OTHER'],['Platform_Media_ID','saved'],['TikTok_Draft_Publish_ID','saved'],['Publish_Locked_By','runner'],['Studio_3466_Autonomous_Photo_Route_Repair_v1',{}]]){
  const r=row();r.error_messages[k]=v;assert.equal(failedPhotoRouteHint(r,profileId),null,k);
 }
 assert.deepEqual(verifiedFailedPhotoRouteHints([hint()],[{id,profileId}]),[hint()]);
 assert.throws(()=>verifiedFailedPhotoRouteHints([hint()],[{id,profileId:'recCCCCCCCCCCCCCC'}]),/scope_mismatch/);
 assert.throws(()=>verifiedFailedPhotoRouteHints([hint(),hint()],[{id,profileId}]),/scope_mismatch/);
 assert.throws(()=>verifiedFailedPhotoRouteHints(null,[]),/unavailable/);
});
test('empty, stale, near due and unchanged settled evidence never call Supabase',async()=>{
 const b=bucket();let scopes=0,repairs=0;
 const readScope=async()=>{scopes++;return true},repair=async()=>{repairs++;return skip};
 assert.equal((await run(b,[],repair,{verifyScope:readScope})).attempted,0);
 assert.equal((await run(b,[hint({due:'2026-12-22T15:19:00Z'})],repair,{verifyScope:readScope})).eligible,0);
 assert.equal((await run(b,[hint()],repair,{scheduledAt:at-60000,verifyScope:readScope})).status,'scope_or_health_unverified');
 assert.equal(scopes,0);assert.equal(repairs,0);
 assert.equal((await run(b,[hint()],repair,{verifyScope:readScope})).attempted,1);
 assert.equal((await run(b,[hint()],repair,{verifyScope:readScope})).attempted,0);
 assert.equal(scopes,1);assert.equal(repairs,1);
 assert.equal((await run(b,[hint({revision:'2026-12-22T14:00:02.123456Z'})],repair,{verifyScope:readScope})).attempted,1);
 assert.equal(scopes,2);assert.equal(repairs,2);
});
test('positive metadata repair records exact ID once, not downstream completion',async()=>{
 const b=bucket();let ran=0;
 const result=await run(b,[hint()],async()=>{ran++;return repaired});
 assert.deepEqual(result.metadataRepaired,[id]);assert.equal(ran,1);
 assert.deepEqual(sanitizeFailedPhotoRouteReceipt(result),{status:'checked',eligible:1,examined:1,attempted:1,metadataRepaired:[id],downstreamCompletionVerified:false});
 assert.equal((await run(b,[hint({revision:'2026-12-22T14:00:03Z'})],()=>assert.fail('no replay'))).attempted,0);
 const receipt=JSON.parse([...b.data.values()][0].body);
 assert.equal(receipt.outcome,'metadata_repaired');assert.equal(receipt.output,13300);
});
test('ambiguous commit, malformed outcome and changed provider authority do not allow replay',async()=>{
 for(const act of [async()=>{throw Error('transport lost')},async()=>({...skip,reason:'commit_not_confirmed'}),async()=>({...repaired,publish_actions:1})]){
  const b=bucket();
  await assert.rejects(run(b,[hint()],act),/unconfirmed/);
  assert.equal((await run(b,[hint({revision:'2026-12-22T14:00:09Z'})],()=>assert.fail('no replay'))).attempted,0);
  assert.equal(JSON.parse([...b.data.values()][0].body).state,'in_flight');
 }
});
test('candidate CAS contention admits only one native action; exact scope failures fail before claim',async()=>{
 const b=bucket();let ran=0;
 assert.equal((await run(b,[hint()],()=>assert.fail('no work'),{verifyScope:async()=>false})).status,'scope_or_health_unverified');
 assert.equal(b.data.size,0);
 await Promise.all([run(b,[hint()],async()=>{ran++;return skip}),run(b,[hint()],async()=>{ran++;return skip})]);
 assert.equal(ran,1);
});
test('bounded R2 discovery and one native action per slot',async()=>{
 const b=bucket(),many=Array.from({length:20},(_,i)=>hint({id:'rec'+String(i).padStart(14,'0')}));
 for(const h of many){await run(b,[h],async()=>skip);}
 let reads=0;const limited={...b,get:async (...args)=>{reads++;return b.get(...args)}};
 const result=await run(limited,many,()=>assert.fail('no unchanged work'),{verifyScope:()=>assert.fail('no scope read')});
 assert.equal(result.examined,8);assert.equal(result.attempted,0);assert.equal(reads,8);
 const next=await run(bucket(),many,async()=>repaired);assert.equal(next.attempted,1);assert.equal(next.metadataRepaired.length,1);
});

test('small pinned Home head proves membership at warm writer and rejects old or corrupt heads without index fallback',()=>{
 const profiles=[{id:profileId}],scope=profileId,base=String(at)+'-00000000-0000-4000-8000-000000000001';
 const aggregate={panels:[{segments:[{count:1,drilldown:{metricId:'attention.failed'}}]}]};
 const index={schema:1,scope,base,observedAt:at,profiles,records:{[id]:{id,entity:'output',profileId}},members:{'attention.failed':[id]},priorityFailedPhotoRoutes:[hint()]};
 const projected=makeFailedPhotoRouteHead(index,aggregate);
 assert.deepEqual(projected.hints,[hint()]);
 const head={schema:1,scope,base,observedAt:at,aggregate,priorityFailedPhotoRoutes:projected};
 assert.deepEqual(readFailedPhotoRouteHead(head,profiles),[hint()]);
 for(const bad of [{...head,priorityFailedPhotoRoutes:null},{...head,base:'changed'},{...head,observedAt:at+1},
  {...head,priorityFailedPhotoRoutes:{...projected,memberCount:2}},{...head,priorityFailedPhotoRoutes:{...projected,hints:[hint({profileId:'recCCCCCCCCCCCCCC'})]}},
  {...head,priorityFailedPhotoRoutes:{...projected,hints:[hint(),hint()]}}])assert.throws(()=>readFailedPhotoRouteHead(bad,profiles));
 assert.equal(makeFailedPhotoRouteHead({...index,priorityFailedPhotoRoutes:[hint({id:'recCCCCCCCCCCCCCC'})]},aggregate),null);
 assert.equal(makeFailedPhotoRouteHead({...index,priorityFailedPhotoRoutes:null},aggregate),null);
 assert.deepEqual(makeFailedPhotoRouteHead({...index,priorityFailedPhotoRoutes:[]},aggregate).hints,[]);
});
