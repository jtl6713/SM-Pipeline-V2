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
