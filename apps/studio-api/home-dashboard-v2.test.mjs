import test from 'node:test';
import assert from 'node:assert/strict';
import {buildDashboardSnapshot,dashboardPage,factoryDashboardEvidence} from './home-dashboard-v2-projection.mjs';
import {refreshDashboardCache,makeDashboardIndex,projectDashboardIndex,readRecoveryShadowInventory,readRecoveryFailedPhotoRouteHints,readRecoveryFailedMetadataRepairHints,readRecoveryPreDueInventory,readRecoveryPostIncidentIdeaIds,MAX_AGE_MS} from './home-dashboard-cache.mjs';
import {preDueRiskPlan,preventionPlan} from './recovery-prevention.mjs';
import {PRE_DUE_KEY} from './predue-readiness.mjs';
import {postIncidentIdeaIds,makePostIncidentIdeaHead,readPostIncidentIdeaHead} from './recovery-ideas-incident-4874.mjs';
import {projectRecoveryShadowInventory} from './recovery-shadow-inventory.mjs';
import {dashboardV2Request} from './home-dashboard-v2-http.mjs';
import {strictDashboardScan,dashboardOutputMode,dashboardRequestEvidence,readDashboardSource} from './home-dashboard-source.mjs';
const id=n=>'rec'+String(n).padStart(14,'0');
const chicago=id(90),miami=id(91);
const now=Date.parse('2026-11-29T12:00:00Z');
const profiles=[{id:chicago,name:'Chicago',theme:'chicago'},{id:miami,name:'Miami',theme:'miami'}];
const idea=(n,patch={})=>({id:id(n),profileId:chicago,title:'Idea '+n,status:'Generated',...patch});
const output=(n,patch={})=>({id:id(n),profileId:chicago,platform:'Facebook',output_title:'Output '+n,studio_output_type:'Reel',auto_publish_enabled:true,...patch});
const fixture={source:'supabase',ideas:[idea(1,{production_mode:'automatic',production_source:'idea'}),idea(2,{production_mode:'manual',production_source:'idea'}),idea(3),idea(4,{status:'Promoted'})],outputs:[
 output(10,{output_status:'In Production',render_status:'Waiting in Render Queue'}),
 output(11,{output_status:'Rendering',render_status:'Rendering'}),
 output(12,{output_status:'Failed',render_status:'Failed'}),
 output(13,{production_mode:'manual',review_status:'Approved',output_status:'Approved for Publishing',scheduled_post_date:'2026-11-29T17:30:00Z'}),
 output(14,{review_status:'Approved',output_status:'Approved for Publishing',scheduled_post_date:'2026-11-28T17:30:00Z'}),
 output(15,{review_status:'Approved',output_status:'Approved for Publishing'}),
 output(16,{review_status:'Approved',output_status:'Approved for Publishing',do_not_publish:true}),
 output(17,{profileId:miami,platform:'Instagram',review_status:'Approved',output_status:'Approved for Publishing',scheduled_post_date:'2026-11-29T16:30:00Z'}),
 output(18,{review_status:'Approved',output_status:'Published',published_at:'2026-11-29T10:00:00Z'}),
 output(19,{test_run_id:'canary',output_status:'Failed'}),
]};
function build(filters={}){return buildDashboardSnapshot(fixture,profiles,{now,generation:'g',...filters});}
const panel=(snap,name)=>snap.panels.find(p=>p.id===name);
test('all twelve panels share exact membership and disjoint donut counts',()=>{
 const snap=build();assert.equal(snap.panels.length,12);
 for(const p of snap.panels){
  const points=[p.total,...(p.segments||[]),...(p.points||[]),...(p.extras||[]),...(p.days||[]).flatMap(d=>[d.total,...d.segments])].filter(Boolean);
  for(const point of points){
   if(point.count===null){assert.equal(point.drilldown,null);continue;}
   assert.equal(dashboardPage(snap,point.drilldown.metricId).total,point.count);
  }
  if(p.kind==='donut')assert.equal(p.segments.reduce((a,x)=>a+x.count,0),p.total.count);
 }
 assert.equal(panel(snap,'ideas').total.count,3);
 assert.deepEqual(panel(snap,'ideas').segments.map(p=>p.count),[1,1,1]);
 assert.equal(panel(snap,'production').total.count,2);
 assert.equal(panel(snap,'publishing').total.count,5);
 assert.equal(panel(snap,'attention').total.count,3);
 assert.equal(panel(snap,'upcoming').days[0].total.count,2);
 assert.equal(panel(snap,'upcoming').days[0].segments[1].count,2);
});
test('scope filters and unavailable evidence are explicit',()=>{
 const snap=build({profileId:chicago,platform:'Facebook',outputType:'Reel',mode:'manual',days:14});
 assert.equal(panel(snap,'ideas').total.count,1);
 assert.equal(panel(snap,'upcoming').days.length,14);
 assert.equal(panel(snap,'upcoming').days[0].total.count,1);
 assert.equal(panel(snap,'factory').extras[1].count,null);
 assert.throws(()=>build({profileId:id(999)}));
 assert.throws(()=>build({days:10}));
});
test('record pagination rejects unknown metric and invalid range',()=>{
 const snap=build();const q=dashboardPage(snap,'ideas.total',0,1);
 assert.equal(q.total,3);assert.equal(q.nextOffset,1);assert.equal(q.records[0].id,id(1));
 assert.throws(()=>dashboardPage(snap,'unknown'));assert.throws(()=>dashboardPage(snap,'ideas.total',-1));assert.throws(()=>dashboardPage(snap,'ideas.total',0,101));
});
function bucketFixture(){
 const values=new Map();let revision=0;
 return {async get(k){const x=values.get(k);return x?{etag:x.etag,json:async()=>JSON.parse(x.value)}:null;},async put(k,value,opts={}){const old=values.get(k),c=opts.onlyIf;if(c?.etagMatches&&c.etagMatches!==old?.etag||c?.etagDoesNotMatch==='*'&&old)return null;const item={value,etag:String(++revision)};values.set(k,item);return {etag:item.etag};},values};
}
test('authenticated route uses durable scope-bound cache; no inventory scan on warm request',async()=>{
 const env={STUDIO_MEDIA:bucketFixture()},tasks=[];let scans=0;
 const refresh=(e,p,o)=>refreshDashboardCache(e,p,{...o,clock:()=>now,readSource:async()=>{scans++;return fixture;}});
 const deps={clock:()=>now,refresh,ctx:{waitUntil:p=>tasks.push(p)}};
 const url=new URL('https://example.test/api/profiles/overview/v2');
 const first=await dashboardV2Request(env,url,profiles,deps);
 assert.equal(first.status,202);assert.equal(first.body.pending,true);
 await Promise.all(tasks);assert.equal(scans,1);
 const aggregate=await dashboardV2Request(env,url,profiles,deps);
 assert.equal(aggregate.status,200);assert.equal(aggregate.body.source,'supabase');assert.equal(aggregate.body.groups,undefined);
 assert.equal(aggregate.body.cached,true);assert.equal(scans,1);
 const route=new URL('https://example.test/api/profiles/overview/v2/records');route.search=new URLSearchParams({generation:aggregate.body.generation,metric:'ideas.total',limit:'1'});
 const result=await dashboardV2Request(env,route,profiles,deps);
 assert.equal(result.status,200);assert.equal(result.body.total,3);
 assert.equal((await dashboardV2Request(env,route,[profiles[1]],deps)).status,409);
 assert.equal((await dashboardV2Request(env,route,profiles,{...deps,clock:()=>now+MAX_AGE_MS+1})).status,409);
 assert.equal((await dashboardV2Request(env,new URL(url+'?profile='+id(99)),profiles,deps)).status,403);
 const stale=await dashboardV2Request(env,url,profiles,{...deps,clock:()=>now+6*60000});
 assert.equal(stale.status,200);assert.equal(stale.body.stale,true);assert.equal(stale.body.generation,aggregate.body.generation);
 await Promise.all(tasks);
});
test('cache projection equals direct canonical projection for all filtered metric memberships',()=>{
 const index=makeDashboardIndex(fixture,profiles,now,String(now)+'-00000000-0000-4000-8000-000000000000');
 for(const f of [{profileId:'',platform:'',outputType:'',mode:'',days:7},{profileId:chicago,platform:'Facebook',outputType:'Reel',mode:'manual',days:14},{profileId:miami,platform:'Instagram',outputType:'Reel',mode:'unknown',days:30}]){
  const cached=projectDashboardIndex(index,f),direct=build(f);
  const points=s=>s.panels.flatMap(p=>[p.total,...(p.segments||[]),...(p.points||[]),...(p.extras||[]),...(p.days||[]).flatMap(d=>[d.total,...d.segments])].filter(Boolean).map(x=>[x.drilldown?.metricId||x.label,x.count]));
  assert.deepEqual(points(cached),points(direct));
 }
});
test('failed refresh never replaces last good head; CAS lease prevents concurrent scans',async()=>{
 const env={STUDIO_MEDIA:bucketFixture()};
 await refreshDashboardCache(env,profiles,{clock:()=>now,readSource:async()=>fixture});
 const url=new URL('https://example.test/api/profiles/overview/v2');
 const before=await dashboardV2Request(env,url,profiles,{clock:()=>now});
 let reads=0;
 const options={clock:()=>now+600000,readSource:async()=>{reads++;throw Error('database unavailable');}};
 const results=await Promise.allSettled([refreshDashboardCache(env,profiles,options),refreshDashboardCache(env,profiles,options)]);
 assert.equal(reads,1);assert.equal(results.filter(x=>x.status==='rejected').length,1);
 const after=await dashboardV2Request(env,url,profiles,{clock:()=>now+600000});
 assert.equal(after.body.generation,before.body.generation);assert.equal(after.body.stale,true);
});
test('strict source paging rejects incomplete, duplicate, wrong profile and ceilings',async()=>{
 const profileUuid='00000000-0000-4000-8000-000000000001';
 const a={airtable_record_id:id(1),content_profile_id:profileUuid},b={airtable_record_id:id(2),content_profile_id:profileUuid};
 const opts={profileUuid,pageSize:1,limit:2};
 const records=await strictDashboardScan(async path=>path.includes('gt.'+id(2))?[]:path.includes('gt.'+id(1))?[b]:[a],'x?scope=1',opts);
 assert.deepEqual(records,[a,b]);
 await assert.rejects(()=>strictDashboardScan(async()=>[a],'x?scope=1',opts),/repeated/);
 await assert.rejects(()=>strictDashboardScan(async()=>null,'x?scope=1',opts),/Incomplete/);
 await assert.rejects(()=>strictDashboardScan(async()=>[{...a,content_profile_id:'wrong'}],'x?scope=1',opts),/identity/);
 await assert.rejects(()=>strictDashboardScan(async path=>path.includes('gt.')?[b]:[a],'x?scope=1',{...opts,limit:1}),/ceiling/);
});

test('output mode comes only from the verified #3094 typed owner chain',()=>{
 const row={content_item_id:'content',content_profile_id:'profile',content_items:{id:'content',content_profile_id:'profile',production_request_id:'request',production_requests:{id:'request',idea_candidate_id:'idea',idea_candidates:{id:'idea',content_profile_id:'profile',production_mode:'manual',production_source:'idea'}}}};
 assert.equal(dashboardOutputMode(row),'manual');
 const mismatch=structuredClone(row);mismatch.content_items.production_requests.idea_candidates.content_profile_id='other';
 assert.equal(dashboardOutputMode(mismatch),null);
 const legacy=structuredClone(row);legacy.content_items.production_requests.idea_candidates.production_mode=null;
 assert.equal(dashboardOutputMode(legacy),null);
 const dedicated=structuredClone(row);dedicated.content_items.production_requests.idea_candidates.production_source='finished_video';
 assert.equal(dashboardOutputMode(dedicated),null);
 assert.equal(dashboardOutputMode({production_mode:'manual'}),null);
});

test('Factory package evidence distinguishes actual review readiness, revision and missing assets',()=>{
 const ready=output(41,{output_status:'Ready for Review',review_status:'Review Sent',render_status:'Rendered',final_file_url:'https://media.chicagoshining.com/video.mp4',thumbnail_url:'https://media.chicagoshining.com/cover.jpg',output_caption:'Caption',studio_state:'Ready for Review'});
 assert.equal(factoryDashboardEvidence(ready).stage,'Ready for approval');
 assert.equal(factoryDashboardEvidence({...ready,final_file_url:null}).stage,'Blocked review package');
 assert.equal(factoryDashboardEvidence({...ready,review_status:'Changes Requested'}).stage,'Repair / revision indicated');
 assert.equal(factoryDashboardEvidence({...ready,review_status:'Approved'}),null);
 assert.equal(factoryDashboardEvidence({...ready,output_status:'In Production',render_status:'Rendering',studio_state:'Rendering'}),null);
 assert.equal(factoryDashboardEvidence({...ready,output_notes:'origin=az-finished-video'}),null);
});

test('Work by Profile deduplicates overlapping output stages and keeps Ideas separate',()=>{
 const snap=build(),work=panel(snap,'work_by_profile');
 assert.equal(work.total.count,8);
 assert.deepEqual(work.points.map(x=>x.count),[7,1]);
 assert.equal(work.extras[0].count,3);
 assert.deepEqual(work.extras.slice(1).map(x=>x.count),[3,0]);
 assert.equal(work.total.drilldown.entity,'output');
 assert.equal(work.extras[0].drilldown.entity,'idea');
 const total=dashboardPage(snap,work.total.drilldown.metricId);
 assert.equal(new Set(total.records.map(r=>r.id)).size,8);
 assert.deepEqual(total.records.map(r=>r.id),[10,11,12,13,14,15,16,17].map(id));
 for(const p of [...work.points,...work.extras.slice(1)]){
  const records=dashboardPage(snap,p.drilldown.metricId).records;
  assert.equal(records.length,p.count);
  assert.ok(records.every(r=>r.profileId===p.drilldown.profileId&&r.entity===p.drilldown.entity));
 }
 const scoped=panel(build({profileId:miami,platform:'Instagram'}),'work_by_profile');
 assert.equal(scoped.points.length,1);assert.equal(scoped.points[0].drilldown.profileId,miami);
 assert.equal(scoped.total.count,1);assert.equal(scoped.extras[0].count,0);
});
test('cached profile work drawer cannot cross a selected profile, with exact filtered counts',async()=>{
 const env={STUDIO_MEDIA:bucketFixture()};
 await refreshDashboardCache(env,profiles,{clock:()=>now,readSource:async()=>fixture});
 const url=new URL('https://example.test/api/profiles/overview/v2?profile='+chicago+'&mode=manual');
 const deps={clock:()=>now};
 const aggregate=await dashboardV2Request(env,url,profiles,deps);
 assert.equal(aggregate.status,200);
 const work=panel(aggregate.body,'work_by_profile');
 assert.equal(work.total.count,1);assert.equal(work.points.length,1);
 assert.equal(work.extras[0].count,1);
 const route=new URL('https://example.test/api/profiles/overview/v2/records');
 route.search=new URLSearchParams({generation:aggregate.body.generation,metric:work.points[0].drilldown.metricId});
 const result=await dashboardV2Request(env,route,profiles,deps);
 assert.equal(result.status,200);assert.deepEqual(result.body.records.map(r=>r.id),[id(13)]);
 route.searchParams.set('metric','work_by_profile.output.'+miami);
 assert.equal((await dashboardV2Request(env,route,profiles,deps)).status,400);
});

test('additional panels distinguish unavailable evidence from verified empty observations',()=>{
 const snap=build();
 for(const id of ['publishing_performance','production_performance','agents','recovery_performance']){
  const p=panel(snap,id);assert.equal(p.total.count,null);assert.equal(p.total.drilldown,null);
  assert.ok(p.points.every(x=>x.count===null&&x.drilldown===null));
 }
 assert.match(panel(snap,'infrastructure_health').note,/additional infrastructure observation unavailable/);
 const empty={...fixture,analytics:{from:now-604800000,to:now,publication:[],production:[],recovery:{records:[],events:[]}}};
 const observed=buildDashboardSnapshot(empty,profiles,{now,generation:'g'});
 assert.equal(panel(observed,'publishing_performance').total.count,0);
 assert.equal(panel(observed,'recovery_performance').total.count,0);
});
test('history evidence stays separate from current inventory and retains exact cached profile scope',async()=>{
 const publicRow=output(101,{profileId:miami,platform:'Instagram',output_status:'Published',publicationEvidence:'recorded_public',production_mode:'manual'});
 const incomplete=output(102,{publicationEvidence:'stamp_only'});
 const history={...fixture,analytics:{from:now-604800000,to:now,publication:[publicRow,incomplete],production:[publicRow,fixture.outputs[0]],recovery:{records:[publicRow,fixture.outputs[0]],events:[{outputId:publicRow.id,actor:'quality_agent',outcome:'Corrected'},{outputId:publicRow.id,actor:'automated-publication-reconciler',outcome:'Corrected'},{outputId:fixture.outputs[0].id,actor:'desk_agent',outcome:'Blocked'}]},infrastructure:{observedAt:now,runner:'healthy',outageActive:false,productionPaused:false,guardedScheduler:true}}};
 const observed=buildDashboardSnapshot(history,profiles,{now,generation:'g'});
 assert.equal(panel(observed,'production').total.count,2);
 assert.equal(panel(observed,'publishing_performance').total.count,1);
 assert.equal(panel(observed,'publishing_performance').extras[0].count,1);
 assert.equal(panel(observed,'production_performance').total.count,2);
 assert.equal(panel(observed,'agents').total.count,2);
 assert.deepEqual(panel(observed,'agents').points.map(x=>x.count),[1,1,0]);
 assert.deepEqual(panel(observed,'recovery_performance').points.map(x=>x.count),[1,1,0,0,0]);
 assert.match(panel(observed,'infrastructure_health').note,/Runner health: healthy/);
 const index=makeDashboardIndex(history,profiles,now,String(now)+'-00000000-0000-4000-8000-000000000000');
 const filters={profileId:miami,platform:'Instagram',outputType:'Reel',mode:'manual',days:7};
 const projected=projectDashboardIndex(index,filters);
 const direct=buildDashboardSnapshot(history,profiles,{now,generation:'g',...filters});
 const counts=s=>s.panels.flatMap(p=>[p.total,...(p.points||[]),...(p.extras||[])].filter(Boolean).map(x=>[x.drilldown?.metricId||x.label,x.count]));
 assert.deepEqual(counts(projected),counts(direct));
 assert.equal(panel(projected,'agents').total.count,1);
 const env={STUDIO_MEDIA:bucketFixture()};
 await refreshDashboardCache(env,profiles,{clock:()=>now,readSource:async()=>history});
 const deps={clock:()=>now};
 const agg=await dashboardV2Request(env,new URL('https://example.test/api/profiles/overview/v2?profile='+miami+'&platform=Instagram&mode=manual'),profiles,deps);
 const route=new URL('https://example.test/api/profiles/overview/v2/records');
 route.search=new URLSearchParams({generation:agg.body.generation,metric:'performance.recovery.corrected'});
 const page=await dashboardV2Request(env,route,profiles,deps);
 assert.equal(page.status,200);assert.equal(page.body.total,1);assert.deepEqual(page.body.records.map(r=>r.id),[publicRow.id]);
});

test('Production drilldown exposes sanitized diagnostic evidence and typed update time without claiming live activity',()=>{
 const s=buildDashboardSnapshot({...fixture,outputs:[output(201,{production_mode:'automatic',output_status:'In Production',render_status:'Rendering',remotion_job_id:'job-20261129113000-example',record_updated_at:'2026-11-29T11:31:00Z'}),output(202,{production_mode:'manual',output_status:'In Production',render_status:'Waiting in Render Queue'}),output(203,{output_status:'In Production',render_status:'Rendering'})]},profiles,{now,generation:'g'});
 const rows=dashboardPage(s,'production.total').records;
 assert.equal(rows.length,3);
 assert.equal(rows[0].productionDiagnostic.state,'submitted');
 assert.equal(rows[0].productionDiagnostic.recorded_job_at,'2026-11-29T11:30:00Z');
 assert.equal(rows[0].lastRecordUpdateAt,'2026-11-29T11:31:00.000Z');
 assert.equal(rows[1].productionDiagnostic.state,'queued');
 assert.equal(rows[2].productionDiagnostic.state,'reconcile');
 assert.equal(rows[2].lastRecordUpdateAt,null);
 assert.equal(rows[2].mode,'unknown');
});

test('request progress is scoped to the exact typed owner chain and strips raw job details',()=>{
 const row={content_item_id:'content',content_profile_id:'profile',content_items:{id:'content',content_profile_id:'profile',production_request_id:'request',production_requests:{id:'request',idea_candidate_id:'idea',request_status:'Submitted',master_asset_status:'Ready',output_plan_status:'Ready',variant_status:'Ready',job_step:'stamp',job_percent:'58',job_updated_at:'2026-11-29T11:30:00Z',error:'private provider detail',idea_candidates:{id:'idea',content_profile_id:'profile',production_mode:'automatic',production_source:'idea'}}}};
 const e=dashboardRequestEvidence(row);
 assert.deepEqual(e,{status:'Submitted',masterAssetStatus:'Ready',outputPlanStatus:'Ready',variantStatus:'Ready',step:'stamp',percent:58,jobUpdatedAt:'2026-11-29T11:30:00.000Z'});
 const wrong=structuredClone(row);wrong.content_items.production_requests.idea_candidates.content_profile_id='different';assert.equal(dashboardRequestEvidence(wrong),null);
 const invalid=structuredClone(row);Object.assign(invalid.content_items.production_requests,{job_step:'private arbitrary detail',job_percent:'999',job_updated_at:'not a date'});assert.equal(dashboardRequestEvidence(invalid).step,null);assert.equal(dashboardRequestEvidence(invalid).percent,null);assert.equal(dashboardRequestEvidence(invalid).jobUpdatedAt,null);
 const snap=buildDashboardSnapshot({...fixture,outputs:[output(205,{production_mode:'automatic',output_status:'In Production',production_request_evidence:e})]},profiles,{now,generation:'g'});
 assert.deepEqual(dashboardPage(snap,'production.total').records[0].productionRequestEvidence,e);
});

test('scheduled-only cache headroom prevents an alternating skipped five-minute warm after a late completion',async()=>{
 const env={STUDIO_MEDIA:bucketFixture()};let at=now,scans=0;
 const readSource=async()=>{scans++;at+=35000;return fixture;};
 const opts={clock:()=>at,readSource};
 assert.equal((await refreshDashboardCache(env,profiles,opts)).ok,true);
 assert.equal(scans,1);
 // Next cron slot starts five minutes from prior start, not prior completion.
 at=now+300000;
 assert.deepEqual(await refreshDashboardCache(env,profiles,opts),{skipped:'fresh'});
 assert.equal(scans,1);
 const next=await refreshDashboardCache(env,profiles,{...opts,scheduledWarm:true});
 assert.equal(next.ok,true);assert.equal(scans,2);
 // No second scan even if the same warm is delivered again.
 assert.deepEqual(await refreshDashboardCache(env,profiles,{...opts,scheduledWarm:true}),{skipped:'fresh'});
 assert.equal(scans,2);
 // A genuinely recent UI/workflow refresh still suppresses a scheduled scan.
 at=next.observedAt+239999;
 assert.deepEqual(await refreshDashboardCache(env,profiles,{...opts,scheduledWarm:true}),{skipped:'fresh'});
 assert.equal(scans,2);
});
test('recovery cache rejects an expired valid head distinctly before loading its index',async()=>{
 const env={STUDIO_MEDIA:bucketFixture()};
 const four=[...profiles,{id:id(92),name:'NY',theme:'nyc'},{id:id(93),name:'LA',theme:'la'}];
 await refreshDashboardCache(env,four,{clock:()=>now,readSource:async()=>fixture});
 await assert.rejects(readRecoveryShadowInventory(env.STUDIO_MEDIA,four,now+600000),/recovery_home_snapshot_stale/);
 // Index loss cannot be a zero or be silently conflated with a stale head.
 for(const key of env.STUDIO_MEDIA.values.keys())if(key.includes('/index/'))env.STUDIO_MEDIA.values.delete(key);
 await assert.rejects(readRecoveryShadowInventory(env.STUDIO_MEDIA,four,now+1),/recovery_home_index_unavailable/);
});

test('private recovery Idea prefilter metadata is limited to existing Home members, never public aggregate or rows',()=>{
 const source={...fixture,priorityIdeas:{[id(1)]:'native_selection_candidate',[id(4)]:'narrated_selection_candidate'}};
 const index=makeDashboardIndex(source,profiles,now,'1764417600000-00000000-0000-4000-8000-000000000001');
 assert.equal(index.priorityIdeas[id(1)],'native_selection_candidate');
 assert.equal(Object.hasOwn(index.priorityIdeas,id(4)),false);
 assert.equal(Object.hasOwn(index.records[id(1)],'priorityIdeas'),false);
 assert.equal(Object.hasOwn(index.records[id(1)],'triage'),false);
 assert.equal(Object.hasOwn(projectDashboardIndex(index,{profileId:'',platform:'',outputType:'',mode:'',days:7}),'priorityIdeas'),false);
});


test('typed provider and media holds survive real dashboard source projection and pinned recovery membership',async()=>{
 const four=[...profiles,{id:id(92),name:'NY',theme:'nyc'},{id:id(93),name:'LA',theme:'la'}];
 const mapped=four.map((p,i)=>({airtable_record_id:p.id,id:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0')}));
 const due=new Date(now-60000).toISOString(),base={content_profile_id:mapped[0].id,output_status:'Approved for Publishing',review_status:'Approved',publish_status:'Ready to Publish',scheduled_post_date:due,studio_scheduled_at:due,do_not_publish:false,auto_publish_enabled:true};
 const raw=[
  {...base,airtable_record_id:id(501),platform:'Instagram',publish_hold_reason:'QA-IG-AP3C-AMBIGUOUS-PARENT: reconcile provider before re-create',auto_publish_enabled:false},
  {...base,airtable_record_id:id(502),platform:'TikTok',publish_hold_reason:'TIKTOK_9X16_REQUIRED: needs 9:16 before TTD0',auto_publish_enabled:false},
  {...base,airtable_record_id:id(503),platform:'Facebook',publish_hold_reason:null},
 ];
 let activeReads=0;
 const read=async(path)=>{
  if(path.startsWith('content_profiles?'))return mapped;
  if(path.startsWith('idea_candidates?'))return [];
  if(path.startsWith('platform_outputs?')&&path.includes('output_status.neq.Published')&&path.includes('publish_status.neq.Published')){
   activeReads++;
   const query=new URLSearchParams(path.split('?')[1]);
   const selected=query.get('select').split(',');
   assert.ok(selected.includes('error_messages:studio_home_dashboard_error_messages'));
   assert.equal(selected.includes('error_messages'),false);
   return raw.filter(r=>query.get('content_profile_id')==='eq.'+r.content_profile_id).map(r=>Object.fromEntries(Object.entries(r).filter(([key])=>selected.includes(key)||(key==='error_messages'&&selected.includes('error_messages:studio_home_dashboard_error_messages')))));
  }
  throw Error('No historical or auxiliary data in this fixture');
 };
 const source=await readDashboardSource({},four.map(p=>p.id),{read});
 assert.equal(activeReads,4); // unchanged, one short active page per profile
 assert.equal(source.outputs.find(r=>r.id===id(501)).publish_hold_reason,raw[0].publish_hold_reason);
 assert.equal(source.outputs.find(r=>r.id===id(502)).publish_hold_reason,raw[1].publish_hold_reason);
 const env={STUDIO_MEDIA:bucketFixture()};
 await refreshDashboardCache(env,four,{clock:()=>now,readSource:async()=>source});
 const recovery=await readRecoveryShadowInventory(env.STUDIO_MEDIA,four,now);
 assert.equal(recovery.buckets.past_due.rawCount,1);
 assert.deepEqual(recovery.buckets.past_due.rows.map(r=>r.id),[id(503)]);
});

test('section refresh projects one chart and never requests a rebuild or visibility query',async()=>{
 const env={STUDIO_MEDIA:bucketFixture()};let queued=0,fences=0,scans=0;
 const deps={clock:()=>now+600000,ctx:{waitUntil(){queued++}},refresh:async()=>{scans++},readFence:async()=>{fences++;throw Error('section cannot query fence')}};
 await refreshDashboardCache(env,profiles,{clock:()=>now,readSource:async()=>fixture});
 const url=new URL('https://example.test/api/profiles/overview/v2?panel=production');
 const result=await dashboardV2Request(env,url,profiles,deps);
 assert.equal(result.status,200);assert.deepEqual(result.body.panels.map(p=>p.id),['production']);
 assert.equal(result.body.sourceCurrentness,'unknown');
 const point=result.body.panels[0].total;
 const drill=await dashboardV2Request(env,new URL('https://example.test/api/profiles/overview/v2/records?generation='+encodeURIComponent(result.body.generation)+'&metric='+point.drilldown.metricId),profiles,deps);
 assert.equal(drill.body.total,point.count);
 const filtered=await dashboardV2Request(env,new URL('https://example.test/api/profiles/overview/v2?panel=ideas&profile='+miami),profiles,deps);
 assert.deepEqual(filtered.body.panels.map(p=>p.id),['ideas']);
 const missing=await dashboardV2Request({STUDIO_MEDIA:bucketFixture()},url,profiles,deps);
 assert.equal(missing.status,202);
 for(const bad of ['panel=unknown','panel=production&refresh=1','panel=ideas&panel=production']){
  assert.equal((await dashboardV2Request(env,new URL('https://example.test/api/profiles/overview/v2?'+bad),profiles,deps)).status,400);
 }
 assert.equal(queued,0);assert.equal(scans,0);assert.equal(fences,0);
});

test('Failed route hints reuse pinned Home membership, never leak to dashboard drilldown or refresh',async()=>{
 const four=[...profiles,{id:id(92),name:'NY',theme:'nyc'},{id:id(93),name:'LA',theme:'la'}];
 const rowId=id(820),notFailed=id(821),due=new Date(now+3600000).toISOString(),revision=new Date(now-60000).toISOString();
 const hint={id:rowId,profileId:chicago,revision,due},unmatched={id:notFailed,profileId:chicago,revision,due};
 const source={source:'supabase',ideas:[],outputs:[
  output(820,{platform:'TikTok',platform_output_type:'TikTok Slideshow',output_status:'Approved for Publishing',review_status:'Approved',publish_status:'Failed',publish_error_message:'TTD0_ROUTE',scheduled_post_date:due}),
  output(821,{output_status:'Approved for Publishing',review_status:'Approved',publish_status:'Ready to Publish',scheduled_post_date:due})],
  failedPhotoRouteHints:{[rowId]:hint,[notFailed]:unmatched}};
 const index=makeDashboardIndex(source,four,now,String(now)+'-00000000-0000-4000-8000-000000000001');
 assert.deepEqual(index.priorityFailedPhotoRoutes,[hint]);
 assert.equal(Object.hasOwn(index.records[rowId],'priorityFailedPhotoRoutes'),false);
 assert.equal(Object.hasOwn(projectDashboardIndex(index,{profileId:'',platform:'',outputType:'',mode:'',days:7}),'priorityFailedPhotoRoutes'),false);
 const env={STUDIO_MEDIA:bucketFixture()};let scans=0;
 await refreshDashboardCache(env,four,{clock:()=>now,readSource:async()=>{scans++;return source}});
 const get=env.STUDIO_MEDIA.get.bind(env.STUDIO_MEDIA);let headReads=0;
 env.STUDIO_MEDIA.get=async key=>{
  assert.ok(key.endsWith('/head.json'),'Failed lane must not download full index');
  headReads++;return get(key);
 };
 assert.deepEqual(await readRecoveryFailedPhotoRouteHints(env.STUDIO_MEDIA,four,()=>now),[hint]);
 assert.equal(headReads,2); // only same-generation head and pointer recheck

 assert.equal(scans,1); // existing warm only, no extra query or refresh
 await assert.rejects(readRecoveryFailedPhotoRouteHints(env.STUDIO_MEDIA,four,()=>now+600000),/stale|changed/);
 // Pre-upgrade head without priorityFailedMetadataRepairs returns [] cleanly
 assert.deepEqual(await readRecoveryFailedMetadataRepairHints(env.STUDIO_MEDIA,four,()=>now),[]);

 const metaHint={id:rowId,profileId:chicago,revision,kind:'fb_package_revision'};
 const metaUnmatched={id:notFailed,profileId:chicago,revision,kind:'fb_package_revision'};
 const metaSource={...source,failedMetadataRepairHints:{[rowId]:metaHint,[notFailed]:metaUnmatched}};
 const metaIndex=makeDashboardIndex(metaSource,four,now,String(now)+'-00000000-0000-4000-8000-000000000002');
 assert.deepEqual(metaIndex.priorityFailedMetadataRepairs,[metaHint]);
 assert.equal(Object.hasOwn(metaIndex.records[rowId],'priorityFailedMetadataRepairs'),false);
 assert.equal(Object.hasOwn(projectDashboardIndex(metaIndex,{profileId:'',platform:'',outputType:'',mode:'',days:7}),'priorityFailedMetadataRepairs'),false);
 const env2={STUDIO_MEDIA:bucketFixture()};
 await refreshDashboardCache(env2,four,{clock:()=>now,readSource:async()=>metaSource});
 assert.deepEqual(await readRecoveryFailedMetadataRepairHints(env2.STUDIO_MEDIA,four,()=>now),[metaHint]);
 await assert.rejects(readRecoveryFailedMetadataRepairHints(env2.STUDIO_MEDIA,four,()=>now+600000),/stale|changed/);
});

test('Past Due prevention reuses the sealed exact Home membership and structural receipt; no index, family/Ideas read or extra warm',async()=>{
 const four=[...profiles,{id:id(92),name:'NY',theme:'nyc'},{id:id(93),name:'LA',theme:'la'}];
 const map=four.map((p,i)=>({id:p.id,uuid:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0')}));
 const source={...fixture,recoveryProfileMap:map};
 const env={STUDIO_MEDIA:bucketFixture()};let scans=0;
 await refreshDashboardCache(env,four,{clock:()=>now,readSource:async()=>{scans++;return source}});
 const due=new Date(now+900000).toISOString();
 const items=[12,14,999].map(n=>({id:id(n),profile:map[0].uuid,output:n,platform:'Facebook',due,window:'2h',reasons:['ready_to_schedule_unarmed']}));
 await env.STUDIO_MEDIA.put(PRE_DUE_KEY,JSON.stringify({checked_at:new Date(now).toISOString(),status:'structural_scan_only',publication_authorized:false,output_writes:0,provider_writes:0,scanned:items.length,risk_count:items.length,items}));
 const old=await readRecoveryShadowInventory(env.STUDIO_MEDIA,four,now);
 const expected=preventionPlan(old,now).past_due;
 const get=env.STUDIO_MEDIA.get.bind(env.STUDIO_MEDIA);let heads=0,receipts=0;
 env.STUDIO_MEDIA.get=async key=>{
  if(key===PRE_DUE_KEY){receipts++;return get(key);}
  assert.ok(key.endsWith('/head.json'),'Past Due must not download index or unrelated evidence');
  heads++;return get(key);
 };
 const fresh=await readRecoveryPreDueInventory(env.STUDIO_MEDIA,four,()=>now);
 assert.deepEqual(preDueRiskPlan(fresh,now),expected);
 assert.deepEqual(expected.risks.map(r=>r.id),[id(999)]);
 assert.equal(heads,2);assert.equal(receipts,1);assert.equal(scans,1);
 const headKey=[...env.STUDIO_MEDIA.values.keys()].find(k=>k.endsWith('/head.json'));
 const original=JSON.parse(env.STUDIO_MEDIA.values.get(headKey).value);
 assert.equal(Object.hasOwn(original.aggregate,'priorityPreDueMembership'),false);
 for(const bad of [{...original,priorityPreDueMembership:null},
  {...original,priorityPreDueMembership:{...original.priorityPreDueMembership,failedIds:[]}},
  {...original,priorityPreDueMembership:{...original.priorityPreDueMembership,base:'different'}}]){
  await env.STUDIO_MEDIA.put(headKey,JSON.stringify(bad));
  await assert.rejects(readRecoveryPreDueInventory(env.STUDIO_MEDIA,four,()=>now),/predue_head_unverified/);
 }
 await env.STUDIO_MEDIA.put(headKey,JSON.stringify(original));
 await assert.rejects(readRecoveryPreDueInventory(env.STUDIO_MEDIA,four,()=>now+600000),/predue_head_unverified/);
 // Valid empty structural receipt is idle; malformed/absent receipt never
 // authorizes native execution. No second warm or database call.
 await env.STUDIO_MEDIA.put(PRE_DUE_KEY,JSON.stringify({checked_at:new Date(now).toISOString(),status:'structural_scan_only',publication_authorized:false,output_writes:0,provider_writes:0,scanned:0,risk_count:0,items:[]}));
 assert.equal(preDueRiskPlan(await readRecoveryPreDueInventory(env.STUDIO_MEDIA,four,()=>now),now).risks.length,0);
 assert.equal(scans,1);
});

test('post-incident Ideas compact head preserves prior rotation and cutoff without index reads',async()=>{
 const four=[...profiles,{id:id(92),name:'NY',theme:'nyc'},{id:id(93),name:'LA',theme:'la'}];
 const at=Date.parse('2026-12-22T12:00:00Z'),later=at+300000;
 const source={source:'supabase',outputs:[],ideas:[
  idea(900,{created_at:'2026-12-21T22:40:59.999Z'}),
  idea(901,{created_at:'2026-12-21T22:41:00Z'}),
  idea(902,{profileId:miami,created_at:'2026-12-22T11:55:00Z'}),
  idea(903,{status:'Promoted',created_at:'2026-12-22T11:56:00Z'}),
  idea(904,{created_at:'2026-12-22T12:03:00Z'}),
  idea(905,{created_at:'invalid'})]};
 source.priorityIdeas={[id(901)]:'narrated_selection_candidate',[id(902)]:'native_selection_candidate'};
 const index=makeDashboardIndex(source,four,at,String(at)+'-00000000-0000-4000-8000-000000000001');
 const head={schema:1,scope:index.scope,base:index.base,observedAt:at,aggregate:index.aggregate,homePastDueCount:index.homePastDueCount};
 const old=projectRecoveryShadowInventory(head,index,four.map(p=>p.id),at);
 head.priorityPostIncidentIdeas=makePostIncidentIdeaHead(index,index.aggregate);
 assert.deepEqual(new Set(head.priorityPostIncidentIdeas.candidates.map(x=>x[0])),new Set([id(901),id(902),id(904)]));
 assert.equal(head.priorityPostIncidentIdeas.triageCounts.narrated_selection_candidate,1);
 assert.equal(head.priorityPostIncidentIdeas.triageCounts.native_selection_candidate,1);
 assert.equal(head.priorityPostIncidentIdeas.triageCounts.unobserved,1);
 for(const slot of [at,later])assert.deepEqual(readPostIncidentIdeaHead(head,four,slot,slot),postIncidentIdeaIds(old,index,slot,slot));
 for(const change of [
  h=>delete h.priorityPostIncidentIdeas,h=>h.priorityPostIncidentIdeas.base='other',
  h=>h.priorityPostIncidentIdeas.memberCount++,h=>h.priorityPostIncidentIdeas.candidates.push([id(900),chicago,'2026-12-21T22:40:59.999Z']),
  h=>h.priorityPostIncidentIdeas.candidates.push(h.priorityPostIncidentIdeas.candidates[0]),
  h=>h.priorityPostIncidentIdeas.candidates[0][1]=id(999)
 ]){const bad=structuredClone(head);change(bad);assert.throws(()=>readPostIncidentIdeaHead(bad,four,at,at),/head_unverified/);}
 assert.throws(()=>readPostIncidentIdeaHead(head,four,at+600000,at+600000),/head_unverified/);
 const broken=structuredClone(index);broken.members['ideas.total'].pop();
 assert.equal(makePostIncidentIdeaHead(broken,broken.aggregate),null);
 assert.equal(Object.hasOwn(projectDashboardIndex(index,{profileId:'',platform:'',outputType:'',mode:'',days:7}),'priorityPostIncidentIdeas'),false);
 const env={STUDIO_MEDIA:bucketFixture()};let scans=0;
 await refreshDashboardCache(env,four,{clock:()=>at,readSource:async()=>{scans++;return source}});
 const get=env.STUDIO_MEDIA.get.bind(env.STUDIO_MEDIA);let headReads=0;
 env.STUDIO_MEDIA.get=async key=>{
  assert.ok(key.endsWith('/head.json'),'Ideas lane must not load the full Home index');
  headReads++;return get(key);
 };
 assert.deepEqual(await readRecoveryPostIncidentIdeaIds(env.STUDIO_MEDIA,four,at,()=>at),postIncidentIdeaIds(old,index,at,at));
 assert.equal(headReads,2);assert.equal(scans,1);
});
