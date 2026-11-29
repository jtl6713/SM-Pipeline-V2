import test from 'node:test';
import assert from 'node:assert/strict';
import {buildDashboardSnapshot,dashboardPage,factoryDashboardEvidence,prepareDashboardSource} from './home-dashboard-v2-projection.mjs';
import {dashboardV2Request} from './home-dashboard-v2-http.mjs';
import {refreshDashboardCache,DASHBOARD_RECORD_RETENTION_MS} from './home-dashboard-snapshot-cache.mjs';
import {strictDashboardScan,dashboardOutputMode} from './home-dashboard-source.mjs';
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
test('all six panels share exact membership and disjoint donut counts',()=>{
 const snap=build();assert.equal(snap.panels.length,6);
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
function fakeBucket(){
 const data=new Map();let sequence=0,reads=0;
 return {get readCount(){return reads;},async get(k){reads++;const v=data.get(k);return v?{etag:v.etag,json:async()=>JSON.parse(v.body)}:null;},
 async put(k,body,options){const prev=data.get(k),condition=options?.onlyIf;if(condition?.etagDoesNotMatch==='*'&&prev||condition?.etagMatches&&prev?.etag!==condition.etagMatches)return null;const v={body,etag:String(++sequence)};data.set(k,v);return v;}};
}
test('cold GET returns pending without waiting on source; durable warm snapshot is fast and exact across requests',async()=>{
 const env={STUDIO_MEDIA:fakeBucket()},url=new URL('https://example.test/api/profiles/overview/v2');
 let release;const barrier=new Promise(resolve=>{release=resolve});let reads=0;const pending=[];
 const refresh=(env,profiles)=>refreshDashboardCache(env,profiles,{clock:()=>now,readSource:async()=>{reads++;await barrier;return fixture;}});
 const cold=await dashboardV2Request(env,url,profiles,{clock:()=>now,defer:p=>pending.push(p),refresh});
 assert.equal(cold.status,202);assert.equal(cold.body.pending,true);assert.equal(pending.length,1);
 release();await pending[0];assert.equal(reads,1);
 const before=env.STUDIO_MEDIA.readCount;
 const aggregate=await dashboardV2Request(env,url,profiles,{clock:()=>now,refresh:()=>{throw Error('warm read must not scan')}});
 assert.equal(env.STUDIO_MEDIA.readCount-before,1,'warm default must read only the precomputed head');
 assert.equal(aggregate.status,200);assert.equal(aggregate.body.source,'supabase');assert.equal(aggregate.body.groups,undefined);
 const route=new URL(url+'/records?generation='+encodeURIComponent(aggregate.body.generation)+'&metric=ideas.total&limit=1');
 const result=await dashboardV2Request(env,route,profiles,{clock:()=>now});
 assert.equal(result.status,200);assert.equal(result.body.total,3);
 assert.equal((await dashboardV2Request(env,route,[profiles[1]],{clock:()=>now})).status,409);
 assert.equal((await dashboardV2Request(env,route,profiles,{clock:()=>now+DASHBOARD_RECORD_RETENTION_MS+1})).status,409);
 assert.equal((await dashboardV2Request(env,new URL(url+'?profile='+id(99)),profiles,{clock:()=>now})).status,403);
 const filtered=await dashboardV2Request(env,new URL(url+'?profile='+chicago+'&mode=manual'),profiles,{clock:()=>now});
 assert.equal(filtered.body.panels.find(p=>p.id==='ideas').total.count,1);
 const drawer=await dashboardV2Request(env,new URL(url+'/records?generation='+encodeURIComponent(filtered.body.generation)+'&metric=ideas.total'),profiles,{clock:()=>now});
 assert.equal(drawer.body.total,1);
});
test('stale read returns last good data, concurrent refresh deduplicates and failure cannot erase it',async()=>{
 const env={STUDIO_MEDIA:fakeBucket()},url=new URL('https://example.test/api/profiles/overview/v2');
 await refreshDashboardCache(env,profiles,{clock:()=>now,readSource:async()=>fixture});
 const pending=[];let reads=0;const later=now+125000;
 const refresh=(env,profiles)=>refreshDashboardCache(env,profiles,{clock:()=>later,readSource:async()=>{reads++;throw Error('source unavailable')}});
 const options={clock:()=>later,defer:p=>pending.push(p),refresh};
 const results=await Promise.all([dashboardV2Request(env,url,profiles,options),dashboardV2Request(env,url,profiles,options)]);
 assert.ok(results.every(r=>r.status===200&&r.body.stale===true&&r.body.observedAt===now));
 await Promise.all(pending);assert.equal(reads,1);
 const still=await dashboardV2Request(env,url,profiles,{clock:()=>later});
 assert.equal(still.body.observedAt,now);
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

test('compact materialized rows preserve every projected count and drawer identity without creative payloads',()=>{
 const raw={...fixture,outputs:fixture.outputs.map(r=>({...r,arbitrary_creative_blob:'private-manifest',output_caption:'not persisted'}))};
 const compact=prepareDashboardSource(raw,profiles,now);
 assert.ok(!JSON.stringify(compact).includes('private-manifest'));
 assert.ok(!JSON.stringify(compact).includes('not persisted'));
 const direct=buildDashboardSnapshot(raw,profiles,{now,generation:'compact',days:30});
 const materialized=buildDashboardSnapshot(JSON.parse(JSON.stringify(compact)),profiles,{now,generation:'compact',days:30});
 assert.deepEqual(materialized.panels,direct.panels);assert.deepEqual(materialized.groups,direct.groups);
 assert.throws(()=>buildDashboardSnapshot(compact,profiles,{now:now+1,generation:'other'}),/observation/);
});
