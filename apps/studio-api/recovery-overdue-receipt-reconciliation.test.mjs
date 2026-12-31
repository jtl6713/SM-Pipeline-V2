import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {nativeStoryEvent,nativeFacebookStoryEvent,storyReceiptKey} from './native-story-receipt-capture.mjs';
import {OVERDUE_LEDGER_KEY,recordOverdueObservation,readOverdueLedger,applyOverdueOutcomes,overdueRetryDelay,enrollFactoryReceiptCohort,recordNativeStoryCapture} from './recovery-overdue-accountability.mjs';
import {reconcileOverdueReceipts,planOverdueReceiptRows,overdueProviderIdentity,OVERDUE_RECEIPT_KEYS,overdueReceiptQuery} from './recovery-overdue-receipt-reconciliation.mjs';
import {makeOverdueProviderVerifier} from './recovery-overdue-provider-receipts.mjs';
import {PRODUCTION_PROFILE_UUIDS} from './fbs4-exact-receipt-3096.mjs';
import {readHistoricalPastDuePriority} from './recovery-past-due-handoff.mjs';

const NOW=1798100000000,DUE=NOW-3600000;
const PROFILES=Object.keys(PRODUCTION_PROFILE_UUIDS).sort(),PROFILE=PROFILES[0];
const id=n=>'rec'+String(n).padStart(14,'0');
function r2(){
 const objects=new Map();let version=0,writes=0;
 const bucket={objects,get writes(){return writes;},failPut:null,
  async get(key){const o=objects.get(key);return o?{etag:o.etag,json:async()=>JSON.parse(o.body)}:null;},
  async put(key,body,{onlyIf}={}){
   if(bucket.failPut?.(key))return null;
   const o=objects.get(key);
   if(onlyIf?.etagMatches!==undefined&&o?.etag!==onlyIf.etagMatches)return null;
   if(onlyIf?.etagDoesNotMatch==='*'&&o)return null;
   writes++;objects.set(key,{body,etag:'e'+(++version)});return {etag:'e'+version};
  }};
 return bucket;
}
const member=(n,platform)=>({id:id(n),profileId:PROFILE,platform,dueAt:DUE});
const handoff=(rows,at=NOW)=>({schema:1,generation:'g',observedAt:at,profiles:PROFILES,rows});
const canonical=(n,platform,type,bag={},patch={})=>({airtable_record_id:id(n),content_profile_id:PRODUCTION_PROFILE_UUIDS[PROFILE],platform,
 platform_output_type:type,output_status:'Published',publish_status:'Published',published_at:new Date(DUE+60000).toISOString(),platform_post_url:null,
 scheduled_post_date:new Date(DUE).toISOString(),do_not_publish:false,publish_hold_reason:null,test_run_id:null,tiktok_draft_status:null,
 ...Object.fromEntries(OVERDUE_RECEIPT_KEYS.map(k=>[k,bag[k]??null])),...patch});
const settings={INSTAGRAM_BUSINESS_ACCOUNT_ID:'17840000001',META_GRAPH_API_ACCESS_TOKEN:'t',META_GRAPH_API_VERSION:'v26.0',
 FACEBOOK_PAGE_ID:'100200300',FACEBOOK_PAGE_ACCESS_TOKEN:'t',FACEBOOK_GRAPH_API_VERSION:'v26.0',
 YOUTUBE_UPLOAD_SERVICE_URL:'https://yt.example.test',YOUTUBE_UPLOAD_SERVICE_SHARED_SECRET:'s',YOUTUBE_CHANNEL_ID:'UC'+'a'.repeat(22),
 TIKTOK_WORKER_BASE_URL:'https://tt.example.test',TIKTOK_PIPELINE_SECRET:'s'};
const published=new Date(DUE+30000).toISOString();
const json=(body,ok=true)=>({ok,status:ok?200:400,json:async()=>body});
// One provider, keyed by path. Any other call fails the test.
function provider(overrides={}){
 const calls=[];
 const routes={
  '/v26.0/17840000001/media':()=>({data:[{id:'5550001',permalink:'https://www.instagram.com/p/abc/',timestamp:published,media_type:'CAROUSEL_ALBUM'}]}),
  '/v26.0/17840000001/stories':()=>({data:[{id:'5550002',permalink:'https://www.instagram.com/stories/x/5550002',timestamp:published,media_product_type:'STORY'}]}),
  '/v26.0/100200300':()=>({id:'100200300'}),
  '/v26.0/6660001':()=>({id:'6660001',status:{video_status:'ready',publishing_phase:{status:'complete'}},permalink_url:'/reel/6660001/',created_time:published}),
  '/v26.0/100200300/video_reels':()=>({data:[{id:'6660001'}]}),
  '/v26.0/100200300/stories':()=>({data:[{media_id:'6660002',post_id:'6660003',status:'ARCHIVED',url:'https://www.facebook.com/stories/6660003',creation_time:DUE/1000+30}]}),
  '/v26.0/100200300_6660004':()=>({id:'100200300_6660004',from:{id:'100200300'},is_published:true,created_time:published,permalink_url:'https://www.facebook.com/100200300/posts/6660004'}),
  '/youtube/oauth/status':()=>({refresh_ok:true,channel_identity_ok:true,channel_id:settings.YOUTUBE_CHANNEL_ID}),
  '/youtube/videos/abcdefghijk':()=>({items:[{id:'abcdefghijk',snippet:{channelId:settings.YOUTUBE_CHANNEL_ID,publishedAt:published},status:{privacyStatus:'public',uploadStatus:'processed'}}]}),
  '/tiktok/draft/status':()=>({ok:true,publish_id:'v_inbox_file~v2.1',status:'SEND_TO_USER_INBOX',publicly_available_post_ids:[]}),
  ...overrides};
 const fetcher=async(url,init)=>{
  const path=new URL(url).pathname;calls.push(init.method+' '+path);
  assert.ok(init.method==='GET'||path==='/tiktok/draft/status','read-only provider call: '+path);
  assert.ok(!String(url).includes('access_token'));
  if(!routes[path])return json({error:{}},false);
  return json(routes[path]());
 };
 return {fetcher,calls};
}
const SHAPES={
 carousel:['Instagram','Instagram Carousel',{IG_Carousel_Published_Media_ID:'5550001',IG_Carousel_Parent_Container_ID:'777'},'5550001'],
 reel:['Instagram','Instagram Reel',{Platform_Post_ID:'5550001'},'5550001'],
 igStory:['Instagram','Instagram Story',{IG_Story_Post_ID:'5550002',IG_Story_Container_ID:'888'},'5550002'],
 fbReel:['Facebook','Facebook Reel',{FB_Slideshow_Meta_Video_ID:'6660001',Platform_Post_ID:'6660001'},'6660001'],
 fbStory:['Facebook','Facebook Story',{Platform_Media_ID:'6660002',Platform_Post_ID:'6660003'},'6660003'],
 fbPhoto:['Facebook','Facebook Photo Set',{Platform_Post_ID:'100200300_6660004'},'100200300_6660004'],
 youtube:['YouTube','YouTube Short',{YouTube_Video_ID:'abcdefghijk',YouTube_Upload_Job_ID:'job'},'abcdefghijk'],
 tiktok:['TikTok','TikTok Video',{TikTok_Draft_Publish_ID:'v_inbox_file~v2.1',TikTok_Draft_Email_Sent_At:published,TikTok_Draft_Status:'Draft Delivered — Manual Action Required'},'v_inbox_file~v2.1'],
};
async function run(rows,{bucket=r2(),routes,at=NOW+1000,present=[],settingsPatch={},...options}={}){
 if(!bucket.objects.has(OVERDUE_LEDGER_KEY))await recordOverdueObservation(bucket,handoff(rows.map(r=>member(Number(r.airtable_record_id.slice(3)),r.platform))),NOW);
 const p=provider(routes),reads=[];
 const verify=makeOverdueProviderVerifier({readProfile:async pid=>({id:pid,fields:{}}),
  readSettings:async()=>({...settings,...settingsPatch}),fetcher:p.fetcher,now:()=>at});
 const result=await reconcileOverdueReceipts({bucket,verify,now:()=>at,
  readRows:async query=>{const ids=query.match(/in\.\(([^)]*)\)/)[1].split(',');reads.push(ids);return rows.filter(r=>ids.includes(r.airtable_record_id));},...options});
 return {result,bucket,reads,calls:p.calls,ledger:JSON.parse(bucket.objects.get(OVERDUE_LEDGER_KEY).body)};
}
const entry=(run,n)=>run.ledger.entries.find(e=>e.id===id(n));

for(const [name,[platform,type,bag,remote]] of Object.entries(SHAPES))test(name+': authoritative receipt closes the incident with a durable receipt',async()=>{
 const patch=platform==='TikTok'?{output_status:'Approved for Publishing',publish_status:'Publishing',published_at:null}:{};
 const out=await run([canonical(1,platform,type,bag,patch)]);
 assert.deepEqual(out.result.resolved,[id(1)],JSON.stringify(out.result));
 assert.equal(out.ledger.entries.length,0);
 assert.equal(out.ledger.resolved[0].remoteId,remote);
 assert.equal(out.ledger.resolved[0].disposition,platform==='TikTok'?'delivered_to_inbox':'published');
 const saved=[...out.bucket.objects].filter(([k])=>k.includes('overdue-resolutions-v1/'+id(1)));
 assert.equal(saved.length,1);
 const receipt=JSON.parse(saved[0][1].body);
 assert.equal(receipt.profileId,PROFILE);assert.equal(receipt.remoteId,remote);assert.equal(receipt.firstSeen,NOW);
 assert.equal(out.reads.length,2,'state is reread after the provider answered');
 assert.ok(!JSON.stringify([...out.bucket.objects.values()]).includes('access_token'));
});

test('none of the insufficient signals closes an incident',async()=>{
 const cases={
  published_without_provider_identity:canonical(1,'Instagram','Instagram Reel',{}),
  no_saved_provider_identity:canonical(1,'Instagram','Instagram Story',{IG_Story_Container_ID:'888'},{output_status:'Approved for Publishing',publish_status:'Publishing',published_at:null}),
  rescheduled_without_publication:canonical(1,'Facebook','Facebook Reel',{},{output_status:'Approved for Publishing',publish_status:'Ready to Publish',published_at:null,scheduled_post_date:new Date(NOW+86400000).toISOString()}),
  owner_or_safety_hold:canonical(1,'Facebook','Facebook Reel',{},{output_status:'Approved for Publishing',publish_status:'Failed',published_at:null,do_not_publish:true}),
  conflicting_saved_remote_ids:canonical(1,'Instagram','Instagram Carousel',{Platform_Post_ID:'5550001',IG_Carousel_Published_Media_ID:'5550009'}),
  story_upload_session_missing:canonical(1,'Facebook','Facebook Story',{Platform_Post_ID:'6660003'}),
  saved_remote_id_invalid:canonical(1,'YouTube','YouTube Short',{YouTube_Video_ID:'job-1'}),
  canonical_identity_mismatch:canonical(1,'Instagram','Instagram Reel',{Platform_Post_ID:'5550001'},{content_profile_id:PRODUCTION_PROFILE_UUIDS[PROFILES[1]]}),
 };
 for(const [reason,row] of Object.entries(cases)){
  const out=await run([row]);
  assert.equal(entry(out,1).reason,reason);assert.equal(out.calls.length,0,'no provider call for '+reason);
  assert.deepEqual(out.ledger.resolved,[]);
 }
});

test('provider answers that do not prove this exact publication stay open',async()=>{
 const shape=(name,patch={})=>{const [p,t,b]=SHAPES[name];return canonical(1,p,t,b,patch);};
 const cases=[
  ['published_media_not_in_account',shape('reel'),{'/v26.0/17840000001/media':()=>({data:[]})}],
  ['instagram_story_provider_unavailable',shape('igStory'),{'/v26.0/17840000001/stories':()=>({data:[]})}],
  ['instagram_story_owner_unverified',shape('igStory'),{'/v26.0/17840000001/stories':()=>({data:[]}),'/v26.0/5550002':()=>({id:'5550002',owner:{id:'999999'}})}],
  ['fbs4_exact_video_processing',shape('fbReel'),{'/v26.0/6660001':()=>({id:'6660001',status:{video_status:'processing',publishing_phase:{status:'in_progress'}}})}],
  ['facebook_story_post_id_conflict',shape('fbStory'),{'/v26.0/100200300/stories':()=>({data:[{media_id:'6660002',post_id:'6669999',status:'PUBLISHED',creation_time:DUE/1000}]})}],
  ['facebook_post_not_published',shape('fbPhoto'),{'/v26.0/100200300_6660004':()=>({id:'100200300_6660004',from:{id:'100200300'},is_published:false})}],
  ['youtube_uploaded_not_public',shape('youtube'),{'/youtube/videos/abcdefghijk':()=>({items:[{id:'abcdefghijk',snippet:{channelId:settings.YOUTUBE_CHANNEL_ID,publishedAt:published},status:{privacyStatus:'private',uploadStatus:'processed'}}]})}],
  ['tiktok_not_delivered',shape('tiktok'),{'/tiktok/draft/status':()=>({ok:true,publish_id:'v_inbox_file~v2.1',status:'PROCESSING_UPLOAD'})}],
  ['tiktok_publish_id_mismatch',shape('tiktok'),{'/tiktok/draft/status':()=>({ok:true,publish_id:'other-id',status:'PUBLISH_COMPLETE'})}],
  ['publication_predates_schedule',shape('reel'),{'/v26.0/17840000001/media':()=>({data:[{id:'5550001',permalink:'https://www.instagram.com/p/abc/',timestamp:new Date(DUE-3*86400000).toISOString()}]})}],
  ['conflicting_saved_permalink',shape('reel',{platform_post_url:'https://www.instagram.com/p/other/'}),{}],
 ];
 for(const [reason,row,routes] of cases){
  const out=await run([row],{routes});
  assert.equal(entry(out,1)?.reason,reason);assert.deepEqual(out.result.resolved,[]);
 }
 const wrong=await run([shape('fbPhoto')],{settingsPatch:{FACEBOOK_PAGE_ID:'999888777'}});
 assert.equal(entry(wrong,1).reason,'facebook_post_page_mismatch');assert.equal(wrong.calls.length,0);
});

test('provider publication without our own finalized record keeps responsibility',async()=>{
 const [p,t,b]=SHAPES.reel;
 const out=await run([canonical(1,p,t,b,{output_status:'Approved for Publishing',publish_status:'Publishing',published_at:null})]);
 assert.equal(entry(out,1).reason,'published_canonical_not_finalized');
});

test('departed Home rows persist, are verified first, and back off without giving up',async()=>{
 const bucket=r2(),row=canonical(1,'Instagram','Instagram Reel',{},{output_status:'Approved for Publishing',publish_status:'Failed',published_at:null});
 await recordOverdueObservation(bucket,handoff([member(1,'Instagram')]),NOW);
 let out=await run([row],{bucket});
 assert.equal(entry(out,1).checks,1);assert.equal(entry(out,1).nextCheckAt,NOW+1000+overdueRetryDelay(1));
 out=await run([row],{bucket,at:NOW+2000});
 assert.equal(out.result.status,'idle');assert.equal(out.reads.length,0,'nothing due means zero database reads');
 await recordOverdueObservation(bucket,handoff([],NOW+3000),NOW+3000);
 out=await run([row],{bucket,at:NOW+4000});
 assert.equal(entry(out,1).state,'verification_required');assert.equal(out.reads.length,1,'departure is verified immediately');
 assert.equal(overdueRetryDelay(500),360*60000);
});

test('an older cached snapshot cannot reopen a resolved output; a newer one can',async()=>{
 const [p,t,b]=SHAPES.reel,out=await run([canonical(1,p,t,b)]);
 const stale=NOW+500;
 await recordOverdueObservation(out.bucket,handoff([member(1,'Instagram')],stale),NOW+5000);
 assert.equal((await readOverdueLedger(out.bucket,NOW+5000)).ledger.entries.length,0);
 await recordOverdueObservation(out.bucket,handoff([member(1,'Instagram')],NOW+6000),NOW+6000);
 assert.equal((await readOverdueLedger(out.bucket,NOW+6000)).ledger.entries.length,1);
});

test('stale, foreign or future receipts are rejected at the ledger',async()=>{
 const good={id:id(1),profileId:PROFILE,platform:'Instagram',disposition:'published',remoteId:'5550001',evidence:'ok',publishedAt:DUE,checkedAt:NOW+1000};
 for(const patch of [{checkedAt:NOW-1},{checkedAt:NOW+99999},{profileId:PROFILES[1]},{platform:'Facebook'},{disposition:'delivered_to_inbox'},{remoteId:''},{publishedAt:null},{publishedAt:NOW+5000}]){
  const bucket=r2();await recordOverdueObservation(bucket,handoff([member(1,'Instagram')]),NOW);
  const applied=await applyOverdueOutcomes(bucket,[{id:id(1),resolution:{...good,...patch}}],NOW+1000);
  assert.deepEqual(applied.resolved,[]);assert.equal((await readOverdueLedger(bucket,NOW+1000)).ledger.entries[0].reason,'stale_or_mismatched_receipt');
 }
 const bucket=r2();await recordOverdueObservation(bucket,handoff([member(1,'Instagram')]),NOW);
 assert.deepEqual((await applyOverdueOutcomes(bucket,[{id:id(1),resolution:good}],NOW+90000)).resolved,[],'a minute-old receipt is stale');
});

test('lost writes and concurrent owners leave the incident open',async()=>{
 const [p,t,b]=SHAPES.reel,row=canonical(1,p,t,b);
 const noReceipt=r2();noReceipt.failPut=key=>key.includes('overdue-resolutions');
 let out=await run([row],{bucket:noReceipt});
 // a conditional failure with no stored receipt is not durable evidence
 assert.equal(entry(out,1).reason,'receipt_not_durable');
 const contended=r2();await recordOverdueObservation(contended,handoff([member(1,'Instagram')]),NOW);
 contended.failPut=key=>key===OVERDUE_LEDGER_KEY;
 out=await run([row],{bucket:contended});
 assert.equal(out.result.status,'contended');assert.equal(out.ledger.entries.length,1);
 // one lost race is retried against the new ledger, keeping the other writer's entry
 const raced=r2();await recordOverdueObservation(raced,handoff([member(1,'Instagram')]),NOW);
 let once=true;
 raced.failPut=key=>{
  if(key!==OVERDUE_LEDGER_KEY||!once)return false;once=false;
  const s=JSON.parse(raced.objects.get(key).body);s.entries.push({...s.entries[0],id:id(2)});
  raced.objects.set(key,{body:JSON.stringify(s),etag:'other'});return true;
 };
 out=await run([row],{bucket:raced});
 assert.deepEqual(out.result.resolved,[id(1)]);assert.deepEqual(out.ledger.entries.map(e=>e.id),[id(2)]);
});

test('state that changes during the provider read is never closed',async()=>{
 const [p,t,b]=SHAPES.reel,bucket=r2();let reads=0;
 await recordOverdueObservation(bucket,handoff([member(1,'Instagram')]),NOW);
 const out=await run([canonical(1,p,t,b)],{bucket,readRows:async()=>[canonical(1,p,t,++reads===1?b:{Platform_Post_ID:'5550007'})]});
 assert.equal(entry(out,1).reason,'canonical_changed_during_verification');
});

test('work is bounded per tick and rotates so blocked rows cannot starve others',async()=>{
 const rows=Array.from({length:12},(_,i)=>canonical(i+1,'Instagram','Instagram Reel',{Platform_Post_ID:String(7000000+i)}));
 const bucket=r2();let out=await run(rows,{bucket});
 assert.equal(out.reads.length,1);assert.equal(out.reads[0].length,8);assert.equal(out.result.providers,3);
 const seen=new Set(out.ledger.entries.filter(e=>e.checks).map(e=>e.id));
 for(let i=1;i<4;i++){out=await run(rows,{bucket,at:NOW+1000+i*1000});out.ledger.entries.filter(e=>e.checks).forEach(e=>seen.add(e.id));}
 assert.equal(seen.size,12);
 const sick=await run(rows,{readRows:async()=>{throw Error('pressure');}});
 assert.equal(sick.result.status,'unavailable');assert.equal(sick.ledger.entries.length,12);
 const off=await run(rows,{healthy:()=>false});assert.equal(off.reads.length,0);
});

test('a hung provider is timed out and recorded as unverified',async()=>{
 const [p,t,b]=SHAPES.reel;
 const out=await run([canonical(1,p,t,b)],{verify:()=>new Promise(()=>{}),verifyTimeoutMs:5});
 assert.equal(entry(out,1).reason,'provider_verifier_timeout');
});

test('unreadable ledger content is never overwritten',async()=>{
 const bucket=r2();bucket.objects.set(OVERDUE_LEDGER_KEY,{body:'{"schema":9}',etag:'x'});
 assert.equal((await recordOverdueObservation(bucket,handoff([member(1,'Instagram')]),NOW)).status,'unavailable');
 assert.equal(bucket.objects.get(OVERDUE_LEDGER_KEY).body,'{"schema":9}');
});

test('the canonical read is an exact projection and the lane has no write path',()=>{
 const query=overdueReceiptQuery([id(1),id(2)]);
 assert.match(query,/^platform_outputs\?airtable_record_id=in\.\(rec\w{14},rec\w{14}\)&select=[^*]+&limit=2$/);
 assert.doesNotMatch(query,/select=[^&]*(^|,)error_messages(,|&)/);
 const read=f=>readFileSync(new URL(f,import.meta.url),'utf8');
 for(const f of ['./recovery-overdue-receipt-reconciliation.mjs','./recovery-overdue-provider-receipts.mjs'])assert.doesNotMatch(read(f),/PATCH|DELETE|media_publish|video_reels.*POST/);
 // The ownership record stays small enough for the protected readback.
 assert.doesNotMatch(read('./recovery-priority-admission.mjs'),/overdueAccountability/);
 assert.equal(overdueProviderIdentity({platform:'Instagram',platform_output_type:'Instagram Story',error_messages:{IG_Story_Container_ID:'888'}}),null);
 assert.equal(typeof readHistoricalPastDuePriority,'function');
});


test('Factory-only cohort may settle only with independent provider receipt plus fresh exact canonical state',async()=>{
 const [platform,type,bag]=SHAPES.carousel;
 const cohort={version:1,rows:[{id:id(1),profileId:PROFILE,platform}]};
 const bucket=r2(),row=canonical(1,platform,type,bag);
 const reads=[],p=provider(),verify=makeOverdueProviderVerifier({readProfile:async pid=>({id:pid,fields:{}}),
  readSettings:async()=>settings,fetcher:p.fetcher,now:()=>NOW+1000});
 const result=await reconcileOverdueReceipts({bucket,verify,factoryCohort:cohort,now:()=>NOW+1000,
  readRows:async query=>{reads.push(query);return [row];}});
 assert.equal(result.enrollment,'enrolled');
 assert.deepEqual(result.resolved,[id(1)]);
 assert.equal(reads.length,2);
 const ledger=(await readOverdueLedger(bucket,NOW+1000)).ledger;
 assert.equal(ledger.entries.length,0);
 assert.equal(ledger.resolved[0].source,'factory_publication_reconciliation');
 assert.equal(ledger.factoryReceiptCohortResolved[0].id,id(1));
 const receipt=JSON.parse([...bucket.objects].find(([k])=>k.includes('overdue-resolutions-v1/'+id(1)))[1].body);
 assert.equal(receipt.dueAt,null);
 assert.equal(receipt.observedScheduleAt,DUE);
 assert.equal((await reconcileOverdueReceipts({bucket,verify,factoryCohort:cohort,now:()=>NOW+2000,readRows:async()=>assert.fail('already enrolled')})).status,'idle');
});
test('already-enrolled but missing supplemental identity reenters existing exact receipt budget once and pins only proven closure',async()=>{
 const target={id:'recAN0KGpQ5tABO7D',number:12886,platform:'Facebook',profileId:'recF7UAn0LkMZZrWZ'};
 const bucket=r2();await recordOverdueObservation(bucket,handoff([]),NOW);
 const before=await readOverdueLedger(bucket,NOW);
 await bucket.put(OVERDUE_LEDGER_KEY,JSON.stringify({...before.ledger,factoryReceiptCohortVersion:1,factoryReceiptSupplementVersion:2}),{onlyIf:{etagMatches:before.etag}});
 const cohort={version:2,rows:[target]};
 const [platform,type,bag]=SHAPES.fbReel;
 const row=canonical(1,platform,type,bag,{airtable_record_id:target.id,output_number:target.number,content_profile_id:PRODUCTION_PROFILE_UUIDS[target.profileId]});
 const p=provider(),verify=makeOverdueProviderVerifier({readProfile:async pid=>({id:pid,fields:{}}),readSettings:async()=>settings,fetcher:p.fetcher,now:()=>NOW+1000});
 const reads=[];const result=await reconcileOverdueReceipts({bucket,verify,factoryCohort:cohort,now:()=>NOW+1000,readRows:async query=>{reads.push(query);return [row];}});
 assert.equal(result.enrollment,'enrolled');assert.deepEqual(result.resolved,[target.id]);
 assert.equal(reads.length,2);assert.ok(reads.every(q=>q.includes(target.id)&&q.endsWith('limit=1')));
 const final=(await readOverdueLedger(bucket,NOW+1000)).ledger;
 assert.equal(final.entries.length,0);assert.equal(final.factoryReceiptSupplementResolved[0].id,target.id);
 const receipt=JSON.parse([...bucket.objects].find(([key])=>key.includes('overdue-resolutions-v1/'+target.id))[1].body);
 assert.equal(receipt.source,'factory_publication_reconciliation_supplement');assert.equal(receipt.observedScheduleAt,DUE);
 assert.ok(p.calls.every(x=>x.startsWith('GET ')));
 assert.equal((await reconcileOverdueReceipts({bucket,verify,factoryCohort:cohort,now:()=>NOW+2000,readRows:async()=>assert.fail('settled supplement is idle')})).status,'idle');
});
test('historical publication without exact provider schedule or outcome remains owned, without any resend',async()=>{
 const [platform,type,bag]=SHAPES.carousel,cohort={version:1,rows:[{id:id(1),profileId:PROFILE,platform}]};
 const out=await run([],{factoryCohort:cohort,readRows:async()=>[canonical(1,platform,type,bag,{scheduled_post_date:null})]});
 assert.deepEqual(out.result.resolved,[]);
 assert.equal(entry(out,1).reason,'canonical_schedule_unknown');
 assert.equal(entry(out,1).state,'verification_required');
});

import {overdueMixedReceiptQuery} from './recovery-overdue-receipt-reconciliation.mjs';
test('the diagnostic identity read shares the eight-row and provider budget, never performs an additional scan',async()=>{
 const rows=Array.from({length:8},(_,i)=>canonical(i+1,'Instagram','Instagram Reel',{Platform_Post_ID:String(7000000+i)}));
 const b=r2(),diagnostics={observedAt:NOW-1000,rows:[
  {number:901,profileId:PROFILE,platform:'Facebook',kind:'story'},
  {number:902,profileId:PROFILE,platform:'Instagram',kind:'hold'}]};
 const mappedStory={...canonical(91,'Facebook','Facebook Story',{}, {output_status:'Approved for Publishing',publish_status:'Failed',published_at:null}),output_number:901};
 const mappedHold={...canonical(92,'Instagram','Instagram Reel',{}, {do_not_publish:true,publish_hold_reason:'retained'}),output_number:902};
 let calls=0,providerCalls=0;
 await recordOverdueObservation(b,handoff(rows.map((_,i)=>member(i+1,'Instagram'))),NOW);
 const result=await reconcileOverdueReceipts({bucket:b,now:()=>NOW+1000,factoryDiagnostics:diagnostics,
  readRows:async query=>{calls++;assert.match(query,/or=\(airtable_record_id\.in\.\([^)]*\),output_number\.in\.\(901,902\)\)/);assert.match(query,/limit=8$/);return [...rows.slice(0,6),mappedStory,mappedHold];},
  verify:async()=>{providerCalls++;return{verified:false,evidence:'provider_unverified'};}});
 assert.equal(calls,1);assert.equal(providerCalls,3);assert.equal(result.diagnosticRegistration.observed,2);
 const actual=(await readOverdueLedger(b,NOW+1000)).ledger;
 assert.equal(actual.entries.length,9);
 assert.ok(actual.entries.some(e=>e.id===id(91)));
 assert.ok(!actual.entries.some(e=>e.id===id(92)));
 assert.match(overdueMixedReceiptQuery([],diagnostics.rows),/^platform_outputs\?output_number=in\.\(901,902\).*limit=2$/);
});

test('a registered Story keeps a durable independent publication receipt only after exact current canonical verification',async()=>{
 const b=r2(),roster={rows:[{number:901,profileId:PROFILE,platform:'Facebook',kind:'story'}],observedAt:NOW-1000};
 await recordOverdueObservation(b,handoff([]),NOW);
 let row={...canonical(91,'Facebook','Facebook Story',{}),output_number:901};
 let providers=0;
 const map=await reconcileOverdueReceipts({bucket:b,factoryDiagnostics:roster,now:()=>NOW+1000,readRows:async()=>[row],verify:async()=>assert.fail('mapping tick cannot contact provider')});
 assert.equal(map.diagnosticRegistration.open,1);
 let state=(await readOverdueLedger(b,NOW+1000)).ledger;
 assert.equal(state.factoryDiagnosticObservations[0].receipt,undefined);
 row={...canonical(91,'Facebook','Facebook Story',{Platform_Media_ID:'6660002',Platform_Post_ID:'6660003'}),output_number:901};
 const result=await reconcileOverdueReceipts({bucket:b,factoryDiagnostics:roster,now:()=>NOW+2000,readRows:async()=>[row],
  verify:async()=>{providers++;return{verified:true,disposition:'published',remoteId:'6660003',publishedAt:DUE+60000,evidence:'facebook_exact_story_receipt'}}});
 assert.equal(providers,1);
 assert.deepEqual(result.resolved,[id(91)]);
 state=(await readOverdueLedger(b,NOW+2000)).ledger;
 assert.equal(state.entries.length,0);
 assert.equal(state.factoryDiagnosticObservations[0].receipt.remoteId,'6660003');
});

test('exact historical expired Story proof settles via durable receipt without provider calls; holds stay untouched',async()=>{
 const member={id:'rec84IjfUIcvTHDKc',profileId:'recgtK8Z7eNADNtVy',platform:'Instagram'};
 const row=canonical(2627,'Instagram','Instagram Story',{IG_Story_Container_ID:'18134595583783117',IG_Story_Post_ID:'18121057825795225',Platform_Post_ID:'18121057825795225'},{
  airtable_record_id:member.id,content_profile_id:PRODUCTION_PROFILE_UUIDS[member.profileId],
  published_at:'2026-11-21T07:25:56Z',scheduled_post_date:'2026-11-13T08:31:00Z',
  platform_post_url:'https://www.instagram.com/stories/newyorkshining/4035137750906687672',do_not_publish:true});
 for(const mode of ['positive','changed','wrong_container','wrong_hold','wrong_time']){
  const bucket=r2(),reads=[];
  const enrolled=await enrollFactoryReceiptCohort(bucket,null,null,[member],1,NOW-1000);
  assert.equal(enrolled.status,'enrolled');
  await applyOverdueOutcomes(bucket,[{id:member.id,reason:'instagram_story_provider_unavailable'}],NOW);
  const result=await reconcileOverdueReceipts({bucket,now:()=>NOW+1000,verify:()=>assert.fail('expired Story must not call provider'),
   readRows:async query=>{
    reads.push(query);return [{...row,...(mode==='changed'&&reads.length===2?{platform_post_url:'https://example.invalid'}:{}),
     ...(mode==='wrong_container'?{IG_Story_Container_ID:'123456789'}:{}),
     ...(mode==='wrong_hold'?{do_not_publish:false}:{}),...(mode==='wrong_time'?{published_at:'2026-11-21T07:25:57Z'}:{})}];
   }});
  assert.equal(result.providers,0);
  assert.deepEqual(result.resolved,mode==='positive'?[member.id]:[]);
  assert.equal(result.open,mode==='positive'?0:1);
  if(mode==='positive'){
   assert.equal(reads.length,2);assert.equal(row.do_not_publish,true);
   const receipt=JSON.parse([...bucket.objects].find(([k])=>k.includes('overdue-resolutions-v1/'+member.id))[1].body);
   assert.equal(receipt.historicalProof.runId,44887089214);
   assert.equal(receipt.historicalProof.providerPublishedAt,Date.parse(row.published_at));
   assert.equal(receipt.historicalProof.publicationTimeSource,'provider_timestamp');
  }
 }
});

test('native publication event captures independent proof in the shared budget and future overdue recovery reuses it',async()=>{
 const bucket=r2(),n=77,m=member(n,'Instagram'),remote='5550002',session='44444444';
 const input={id:m.id,fields:{Content_Profile:[PROFILE],Platform:'Instagram',Platform_Output_Type:'Instagram Story',IG_Story_Container_ID:session}};
 const native={processed:true,first_class_finalized:true,output_record_id:m.id,post_id:remote,container_id:session};
 for(const patch of [{processed:false},{first_class_finalized:false},{output_record_id:id(9)},{container_id:'12345678'}])
  assert.equal(nativeStoryEvent(input,{...native,...patch},NOW),null);
 assert.equal(nativeStoryEvent({...input,fields:{...input.fields,Test_Run_ID:'test'}},native,NOW),null);
 const event=nativeStoryEvent(input,native,NOW);
 assert.ok(event);
 assert.equal((await recordNativeStoryCapture(bucket,event,NOW)).status,'queued');
 assert.equal((await recordNativeStoryCapture(bucket,event,NOW)).status,'already_queued');
 const row=canonical(n,'Instagram','Instagram Story',{IG_Story_Container_ID:session,IG_Story_Post_ID:remote,Platform_Post_ID:remote},{
  published_at:new Date(NOW-1000).toISOString(),do_not_publish:true,
 });
 let calls=0,reads=0;
 const providerReceipt={verified:true,disposition:'published',remoteId:remote,accountId:'17840000001',
  permalink:'https://www.instagram.com/stories/x/5550002',publishedAt:NOW-2000,evidence:'instagram_owned_story_edge_exact_id'};
 const capture=await reconcileOverdueReceipts({bucket,now:()=>NOW+1000,
  verify:async()=>{calls++;return providerReceipt;},readRows:async()=>{reads++;return [row];}});
 assert.equal(capture.nativeStoryCapture?.status,'verified',JSON.stringify(capture));assert.equal(capture.open,0);
 assert.equal(calls,1);assert.equal(reads,2);assert.equal(row.do_not_publish,true);
 const stored=JSON.parse(bucket.objects.get(storyReceiptKey(m.id,remote,session)).body);
 assert.equal(stored.publishedAt,providerReceipt.publishedAt);assert.equal(stored.source,'native_story_capture');
 // Later Home membership needs identical current canonical receipt; expired
 // provider is not queried because the original independent proof survives.
 const later=NOW+2*86400000;
 await recordOverdueObservation(bucket,handoff([m],later-1000),later-1000);
 const replay=await reconcileOverdueReceipts({bucket,now:()=>later,verify:()=>assert.fail('no provider request for immutable receipt'),readRows:async()=>[row]});
 assert.deepEqual(replay.resolved,[m.id]);assert.equal(replay.providers,0);
});
test('native candidate never closes on accepted response alone or a mismatched provider identity',async()=>{
 const bucket=r2(),m=member(78,'Instagram'),remote='5550002',session='44444444';
 const e=nativeStoryEvent({id:m.id,fields:{Content_Profile:[PROFILE],Platform:'Instagram',Platform_Output_Type:'Instagram Story',IG_Story_Container_ID:session}},
  {processed:true,first_class_finalized:true,output_record_id:m.id,post_id:remote,container_id:session},NOW);
 assert.equal((await recordNativeStoryCapture(bucket,e,NOW)).status,'queued');
 const row=canonical(78,'Instagram','Instagram Story',{IG_Story_Container_ID:session,IG_Story_Post_ID:remote,Platform_Post_ID:remote});
 let reads=0;
 const result=await reconcileOverdueReceipts({bucket,now:()=>NOW+1000,readRows:async()=>{reads++;return [row];},
  verify:async()=>({verified:true,disposition:'published',remoteId:'99999999',publishedAt:NOW,evidence:'instagram_owned_story_edge_exact_id'})});
 assert.equal(result.nativeStoryCapture.status,'pending');assert.equal(reads,1);assert.equal(result.open,0);
 assert.ok(!bucket.objects.has(storyReceiptKey(m.id,remote,session)));
 const idle=await reconcileOverdueReceipts({bucket,now:()=>NOW+2000,readRows:()=>assert.fail('not due'),verify:()=>assert.fail('not due')});
 assert.equal(idle.status,'idle');
});

test('Facebook staged exact page proof survives expiration without another provider read',async()=>{
 const n=79,m=member(n,'Facebook'),remote='6660003',session='6660002',page='100200300';
 const input={id:m.id,fields:{Content_Profile:[PROFILE],Platform:'Facebook',Platform_Output_Type:'Facebook Story'}};
 const proof={verdict:'verified_published',evidence:{source:'meta_page_stories_exact_media_id',media_id:session,post_id:remote,
  url:null,published_at:new Date(NOW-2000).toISOString(),remote_status:'PUBLISHED'}};
 const args={postId:remote,mediaId:session,pageId:page,providerResult:proof,ownerVerified:true};
 for(const patch of [{postId:session},{pageId:'unknown'}])assert.equal(nativeFacebookStoryEvent(input,{...args,...patch},NOW),null);
 for(const fields of [{Test_Run_ID:'test'},{Platform_Media_ID:session}])assert.equal(nativeFacebookStoryEvent({...input,fields:{...input.fields,...fields}},args,NOW),null);
 const row=canonical(n,'Facebook','Facebook Story',{Platform_Media_ID:session,Platform_Post_ID:remote},{published_at:new Date(NOW-1000).toISOString(),do_not_publish:true});
 for(const mode of ['staged','ordinary','wrong_owner','wrong_post','conflicting_url']){
  const bucket=r2(),event=nativeFacebookStoryEvent(input,{...args,ownerVerified:mode!=='ordinary'&&mode!=='wrong_owner'},NOW);
  assert.equal((await recordNativeStoryCapture(bucket,event,NOW)).status,'queued');
  const changed={...row,...(mode==='wrong_post'?{Platform_Post_ID:'6660004'}:{}),...(mode==='conflicting_url'?{platform_post_url:'https://www.facebook.com/wrong'}:{})};
  let calls=0,reads=0;
  const res=await reconcileOverdueReceipts({bucket,now:()=>NOW+1000,readRows:async()=>{reads++;return [changed];},verify:async()=>{
   calls++;return {verified:true,disposition:'published',remoteId:remote,accountId:mode==='wrong_owner'?'100200301':page,permalink:null,publishedAt:NOW-2000,evidence:'facebook_owned_story_edge_exact_media_id'};
  }});
  const ok=mode==='staged'||mode==='ordinary';
  assert.equal(res.nativeStoryCapture.status,ok?'verified':'pending',mode+JSON.stringify(res));
  assert.equal(calls,mode==='ordinary'||mode==='wrong_owner'?1:0);
  assert.equal(bucket.objects.has(storyReceiptKey(m.id,remote,session)),ok);
  if(ok){
   assert.equal(reads,2);
   const receipt=JSON.parse(bucket.objects.get(storyReceiptKey(m.id,remote,session)).body);
   assert.equal(receipt.accountId,page);assert.equal(receipt.permalink,null);
   const later=NOW+2*86400000;
   await recordOverdueObservation(bucket,handoff([m],later-1000),later-1000);
   const replay=await reconcileOverdueReceipts({bucket,now:()=>later,verify:()=>assert.fail('proof already durable'),readRows:async()=>[row]});
   assert.deepEqual(replay.resolved,[m.id]);assert.equal(replay.providers,0);
  }
 }
});



import {FACEBOOK_STORY_RETIREMENT_SCOPE,FACEBOOK_STORY_RETIREMENT_AUDITED_AT,FACEBOOK_STORY_RETIREMENT_REASON} from './factory-facebook-story-retirement-proof.mjs';
test('audited retirement uses one existing projected read, no provider call, and an independent ledger exit',async()=>{
 const p=FACEBOOK_STORY_RETIREMENT_SCOPE[0],at=FACEBOOK_STORY_RETIREMENT_AUDITED_AT+60000,bucket=r2();
 const profileId=Object.keys(PRODUCTION_PROFILE_UUIDS).find(k=>PRODUCTION_PROFILE_UUIDS[k]===p.profileUuid);
 const e={id:p.id,profileId,platform:'Facebook',state:'verification_required',source:'factory_diagnostic_story_no_media',firstSeen:at-60000,lastSeen:at-60000,nextCheckAt:at+3600000,reason:'owner_or_safety_hold'};
 await bucket.put(OVERDUE_LEDGER_KEY,JSON.stringify({schema:1,observedAt:at-60000,entries:[e],resolved:[],factoryDiagnosticObservations:[{id:p.id,number:p.number,kind:'story',status:'story_registered',checkedAt:at-60000}]}));
 const row={id:p.uuid,airtable_record_id:p.id,content_profile_id:p.profileUuid,output_number:p.number,platform:'Facebook',platform_output_type:'Facebook Story',output_status:'Skipped',review_status:'Approved',publish_status:'Not Ready',do_not_publish:true,auto_publish_enabled:false,publish_retry_eligible:false,test_run_id:null,publish_hold_source:'owner_retired',publish_hold_actor:'joseph',publish_hold_reason:FACEBOOK_STORY_RETIREMENT_REASON,publish_hold_set_at:p.holdSetAt,publish_hold_released_at:null,published_at:null,platform_post_url:null};
 const bag={Publish_Error_Stage:'FACEBOOK_STORY_REMOTE_VERIFICATION_PENDING',Studio_Publish_Dispatch_Note:'past-due-arm: counted FB Story with no media id stays unpublished (no replay)',Studio_Publish_Dispatch_Count:p.dispatchCount,Studio_Publish_Dispatch_At:p.dispatchAt};
 let reads=0;
 const result=await reconcileOverdueReceipts({bucket,now:()=>at,verify:()=>assert.fail('must not contact provider'),readRows:async query=>{
  reads++;assert.match(query,new RegExp('airtable_record_id=in.\\('+p.id+'\\)'));assert.match(query,/&limit=1$/);
  const fields=query.split('&select=')[1].split('&limit=')[0].split(',');
  return [Object.fromEntries(fields.map(field=>{const [k,alias]=field.split(':');return [k,alias?bag[k]??null:row[k]??null];}))];
 }});
 assert.equal(reads,1);assert.deepEqual(result.retired,[p.id]);assert.deepEqual(result.resolved,[]);assert.equal(result.providers,0);assert.equal(result.open,0);
 const {ledger}=await readOverdueLedger(bucket,at);assert.equal(ledger.resolved.length,0);assert.equal(ledger.factoryDiagnosticObservations[0].ownerRetirement.kind,'owner_retired_facebook_story');
});

function retirementPlanEntry(p,at,patch={}){
 return {id:p.id,profileId:Object.keys(PRODUCTION_PROFILE_UUIDS).find(k=>PRODUCTION_PROFILE_UUIDS[k]===p.profileUuid),platform:'Facebook',state:'verification_required',source:'factory_diagnostic_story_no_media',firstSeen:at-60000,lastSeen:at-60000,nextCheckAt:at+3600000,reason:'owner_or_safety_hold',...patch};
}
test('audited backlog borrows unused slots without increasing the eight-row read or starving due provider work',()=>{
 const at=FACEBOOK_STORY_RETIREMENT_AUDITED_AT+60000;
 const retirement=FACEBOOK_STORY_RETIREMENT_SCOPE.slice(0,10).map(p=>retirementPlanEntry(p,at));
 const ordinary=Array.from({length:5},(_,i)=>({...member(101+i,'Instagram'),state:'verification_required',nextCheckAt:at-100}));
 const planned=planOverdueReceiptRows({entries:[...retirement,...ordinary]},at,8);
 assert.equal(planned.length,8);assert.equal(planned.filter(e=>e.platform==='Facebook').length,5);
 assert.deepEqual(planned.slice(5).map(e=>e.id),ordinary.slice(0,3).map(e=>e.id));
 assert.equal(new Set(planned.map(e=>e.id)).size,8);
 assert.equal(planOverdueReceiptRows({entries:retirement},at,8).length,8);
});
test('capture and diagnostic allocations stay reserved and evidence mismatches remain backed off',()=>{
 const at=FACEBOOK_STORY_RETIREMENT_AUDITED_AT+60000;
 const retirement=FACEBOOK_STORY_RETIREMENT_SCOPE.slice(0,10).map(p=>retirementPlanEntry(p,at));
 retirement[1].reason='owner_retirement_evidence_mismatch';
 const ordinary=[{...member(101,'Instagram'),state:'verification_required',nextCheckAt:at-100}];
 const planned=planOverdueReceiptRows({entries:[...retirement,...ordinary]},at,5,retirement[0].id);
 assert.equal(planned.length,5);assert.equal(planned.some(e=>e.id===retirement[0].id||e.id===retirement[1].id),false);
 assert.equal(planned.at(-1).id,ordinary[0].id);
 assert.equal(planOverdueReceiptRows({entries:retirement},at,0).length,0);
});

import {PUBLICATION_OWNER_RETIREMENT} from './factory-facebook-story-retirement-proof.mjs';
test('separate exact publication-cohort owner retirement, never a publication receipt',async()=>{
 const p=PUBLICATION_OWNER_RETIREMENT,at=p.auditedAt+60000;
 for(const mode of ['exact','changed_hold','changed_id','interrupted','receipt_failure']){
  const bucket=r2(),e={id:p.id,profileId:p.profileId,platform:'Facebook',state:'verification_required',source:'factory_publication_reconciliation',firstSeen:at-60000,lastSeen:at-60000,nextCheckAt:at+3600000,reason:'no_exact_match_not_proof_of_absence'};
  await bucket.put(OVERDUE_LEDGER_KEY,JSON.stringify({schema:1,observedAt:at-60000,entries:[e],resolved:[]}));
  const row={id:p.uuid,airtable_record_id:p.id,content_profile_id:p.profileUuid,output_number:p.number,platform:'Facebook',platform_output_type:'Facebook Story',output_status:'Skipped',review_status:'Approved',publish_status:'Not Ready',do_not_publish:true,auto_publish_enabled:false,publish_retry_eligible:false,test_run_id:null,publish_hold_source:'owner',publish_hold_actor:'owner',publish_hold_reason:'Retired by owner 2026-12-28: already posted; no link was saved.',publish_hold_set_at:mode==='changed_hold'?'2026-12-29T02:07:27.171208Z':p.holdSetAt,publish_hold_released_at:null,published_at:null,platform_post_url:null};
  const bag={Platform_Post_ID:'1805581141084409',Platform_Media_ID:mode==='changed_id'?'30107709262156512':'30107709262156511',Publish_Error_Stage:'FACEBOOK_STORY_RATE_LIMIT_368',Studio_Publish_Dispatch_Note:'past-due-hold: FB story live on Graph; desc_len 0 so not stamped Published',Studio_Publish_Dispatch_Count:'2',Studio_Publish_Dispatch_At:'2026-11-14T21:42:12.883Z'};
  if(mode==='receipt_failure')bucket.failPut=k=>k.includes('owner-retirement-resolutions-v1/');
  let reads=0;
  const result=await reconcileOverdueReceipts({bucket,now:()=>at,held:mode==='interrupted'?[p.id]:[],verify:()=>assert.fail('must not contact provider'),readRows:async query=>{
   reads++;assert.match(query,/&limit=1$/);const fields=query.split('&select=')[1].split('&limit=')[0].split(',');return [Object.fromEntries(fields.map(field=>{const [k,alias]=field.split(':');return [k,alias?bag[k]??null:row[k]??null];}))];
  }});
  assert.equal(reads,1);assert.equal(result.providers,0);assert.deepEqual(result.resolved,[]);const {ledger}=await readOverdueLedger(bucket,at);
  assert.equal(ledger.resolved.length,0);assert.equal(ledger.factoryDiagnosticObservations,undefined);
  if(mode==='exact'){
   assert.deepEqual(result.retired,[p.id]);assert.equal(result.open,0);assert.equal(ledger.factoryPublicationOwnerRetirement.id,p.id);
   const key=[...bucket.objects.keys()].find(k=>k.includes('owner-retirement-resolutions-v1/'));assert.ok(key);assert.equal((await (await bucket.get(key)).json()).kind,'owner_retired_facebook_story');
   const member={id:p.id,profileId:p.profileId,platform:'Facebook',dueAt:at-120000};
   await recordOverdueObservation(bucket,handoff([member],at-1),at+1);assert.equal((await readOverdueLedger(bucket,at+1)).ledger.entries.length,0);
   await recordOverdueObservation(bucket,handoff([member],at+1),at+2);assert.equal((await readOverdueLedger(bucket,at+2)).ledger.entries[0].source,'factory_publication_reconciliation');
  }else{assert.deepEqual(result.retired,[]);assert.equal(result.open,1);assert.equal(ledger.factoryPublicationOwnerRetirement,undefined);}
 }
});
