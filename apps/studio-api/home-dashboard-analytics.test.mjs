import test from 'node:test';
import assert from 'node:assert/strict';
import {dashboardPublicationEvidence,dashboardRecoveryEvents,dashboardInfrastructure,readDashboardAnalytics} from './home-dashboard-analytics.mjs';
const id=n=>'rec'+String(n).padStart(14,'0');
const now=Date.parse('2026-11-29T12:00:00Z'),from=now-604800000,at=new Date(now-1000).toISOString();
const publication={platform:'YouTube',output_status:'Published',published_at:at,platform_post_url:'https://www.youtube.com/watch?v=abc123'};
test('stored public evidence requires typed timestamp, published status and correct provider URL',()=>{
 assert.equal(dashboardPublicationEvidence(publication,from,now),'recorded_public');
 for(const patch of [{platform_post_url:'https://youtube.com.example.com/watch?v=abc'},{platform_post_url:'https://youtu.be/'},{platform_post_url:'http://youtu.be/abc'},{platform_post_url:'https://tiktok.com/video/123'},{output_status:'Approved for Publishing'}])assert.equal(dashboardPublicationEvidence({...publication,...patch},from,now),'stamp_only');
 assert.equal(dashboardPublicationEvidence({...publication,published_at:null},from,now),null);
 assert.equal(dashboardPublicationEvidence({...publication,published_at:new Date(now).toISOString()},from,now),null);
});
const audit=(n,patch={})=>({airtable_record_id:id(n),output_record_id:id(100),event_key:'event-'+n,exception_signature:'AUTONOMOUS-PUBLICATION-RECONCILIATION',actor:'automated-publication-reconciler',role:'quality_agent',created_at:at,intent_json:{record_id:id(100),phase:'outcome',outcome:'Corrected'},...patch});
test('ledger excludes intent and conflicting identities, detects incomplete and duplicate scans',()=>{
 const rows=[audit(1),audit(2,{intent_json:{record_id:id(100),phase:'intent'}}),audit(3,{intent_json:{record_id:id(101),phase:'outcome',outcome:'Corrected'}})];
 assert.deepEqual(dashboardRecoveryEvents(rows,from,now),[{outputId:id(100),actor:'automated-publication-reconciler',outcome:'Corrected',timestamp:at}]);
 assert.throws(()=>dashboardRecoveryEvents([rows[0],rows[0]],from,now),/Invalid/);
 assert.throws(()=>dashboardRecoveryEvents(Array(501).fill(rows[0]),from,now),/incomplete/);
});
test('optional evidence is scoped to exact canonical owners, never trusts an event profile hint',async()=>{
 const profile={id:'00000000-0000-4000-8000-000000000001',airtable_record_id:id(90)};
 const row={airtable_record_id:id(100),content_profile_id:profile.id};
 const ledger=[audit(1),audit(2,{output_record_id:id(101),intent_json:{record_id:id(101),phase:'outcome',outcome:'Corrected',profile_id:id(90)}})];
 const paths=[];
 const read=async path=>{paths.push(path);if(path.startsWith('exception_recovery_messages?'))return ledger;if(path.includes('airtable_record_id=in.'))return [row];throw Error('unexpected');};
 const result=await readDashboardAnalytics({}, {read,profiles:[profile],scan:async()=>[],outputFields:'airtable_record_id,content_profile_id',mapRows:rows=>rows.map(r=>({id:r.airtable_record_id,profileId:profile.airtable_record_id})),now});
 assert.equal(result.publication.length,0);
 assert.deepEqual(result.recovery.records.map(r=>r.id),[id(100)]);
 assert.deepEqual(result.recovery.events.map(r=>r.outputId),[id(100)]);
 assert.ok(paths.some(p=>p.includes('content_profile_id=in.('+profile.id+')')));
 const failed=await readDashboardAnalytics({}, {read:async()=>{throw Error('unavailable')},profiles:[profile],scan:async()=>{throw Error('unavailable')},outputFields:'airtable_record_id',mapRows:r=>r,now});
 assert.equal(failed.publication,null);assert.equal(failed.production,null);assert.equal(failed.recovery,null);
});
test('infrastructure observation is read-only, unknown on absent config and sanitized on failures',async()=>{
 const unknown=await dashboardInfrastructure({}, {now});assert.equal(unknown.runner,'unknown');
 const healthy=await dashboardInfrastructure({PIPELINE_RUNNER_URL:'https://runner.example.test'}, {now,fetcher:async(url,init)=>{assert.equal(url,'https://runner.example.test/health');assert.equal(init.method,'GET');return {ok:true,json:async()=>({ok:true,secret:'do not expose'})};}});
 assert.equal(healthy.runner,'healthy');assert.equal(healthy.secret,undefined);
 const down=await dashboardInfrastructure({PIPELINE_RUNNER_URL:'https://runner.example.test'}, {now,fetcher:async()=>{throw Error('secret endpoint')}});
 assert.equal(down.runner,'unreachable from Worker');assert.equal(JSON.stringify(down).includes('secret'),false);
});

test('#5098 changes-only 7-day history matches the full read and skips unchanged rows',async()=>{
 const {strictDashboardScan}=await import('./home-dashboard-source.mjs');
 const P='00000000-0000-4000-8000-000000000001',profile={id:P,airtable_record_id:id(90)};
 const db=new Map();
 const put=(n,patch={})=>{const prev=db.get(id(n));db.set(id(n),{airtable_record_id:id(n),content_profile_id:P,output_status:'Published',
  published_at:new Date(now-n*3600000).toISOString(),production_approved_at:new Date(now-(n+2)*3600000).toISOString(),
  output_caption:'c'.repeat(400),content_item_id:'c'+n,content_items:{id:'c'+n,production_requests:{job_step:'done'}},...prev,...patch,
  studio_row_version:(prev?.studio_row_version??10+n)+(prev?1:0)});};
 for(let n=1;n<=40;n++)put(n);
 let fullRows=0;
 const top=s=>{const out=[];let d=0,c='';for(const ch of s){if(ch==='(')d++;if(ch===')')d--;if(ch===','&&!d){out.push(c);c='';}else c+=ch;}out.push(c);return out.map(f=>f.split('(')[0].split('!')[0]);};
 const read=async path=>{
  if(path.startsWith('exception_recovery_messages?'))return [];
  const q=new URLSearchParams(path.slice(path.indexOf('?')+1)),fields=top(q.get('select'));
  const ranges=q.getAll('published_at').length?['published_at',q.getAll('published_at')]:['production_approved_at',q.getAll('production_approved_at')];
  const lo=decodeURIComponent(ranges[1][0].slice(4)),hi=decodeURIComponent(ranges[1][1].slice(3));
  let list=[...db.values()].filter(r=>r[ranges[0]]>=lo&&r[ranges[0]]<hi).sort((a,b)=>a.airtable_record_id.localeCompare(b.airtable_record_id));
  const f=q.get('airtable_record_id');
  if(f?.startsWith('gt.'))list=list.filter(r=>r.airtable_record_id>f.slice(3));
  if(f?.startsWith('in.('))list=list.filter(r=>f.slice(4,-1).split(',').includes(r.airtable_record_id));
  list=list.slice(0,Number(q.get('limit')));
  if(fields.includes('output_caption'))fullRows+=list.length;
  return list.map(r=>Object.fromEntries(fields.map(k=>[k,structuredClone(r[k]??null)])));
 };
 const store=new Map(),caches={};
 const rowCacheFor=key=>caches[key]??={load:async k=>store.has(key+k)?JSON.parse(store.get(key+k)):null,save:async(k,v)=>{store.set(key+k,JSON.stringify(v));return true;}};
 const args={read,profiles:[profile],scan:strictDashboardScan,outputFields:'airtable_record_id,content_profile_id,output_status,published_at,output_caption,content_item_id,content_items!fk(id,production_requests!fk2(job_step))',
  mapRows:rows=>rows.map(r=>({...r})),fetcher:async()=>new Response('{}')};
 const run=async(t,delta)=>{const r=await readDashboardAnalytics({},{...args,now:t,...(delta?{ownerPart:'content_item_id,content_items!fk(id,production_requests!fk2(job_step))',rowCacheFor}:{})});return {publication:r.publication,production:r.production};};
 assert.deepEqual(await run(now,true),await run(now,false));
 fullRows=0;
 const second=await run(now+300000,true);
 assert.equal(fullRows,0,'unchanged history is not re-read in full');
 assert.deepEqual(second,await run(now+300000,false));
 put(5,{output_status:'Failed'});
 db.get(id(6)).content_items={id:'c6',production_requests:{job_step:'escalated'}};
 fullRows=0;
 const third=await run(now+600000,true);
 assert.equal(fullRows,2,'only the changed row is re-read in full, once per history list');
 assert.deepEqual(third,await run(now+600000,false));
 assert.equal(third.publication.find(r=>r.airtable_record_id===id(6)).content_items.production_requests.job_step,'escalated');
});
