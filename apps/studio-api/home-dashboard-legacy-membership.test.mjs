import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyHomeContribution,homeOutputContribution,homeIdeaContribution} from './profile-summary-classification.mjs';
import {legacyHomeCount,legacyHomePage,legacyHomeMembership} from './home-dashboard-legacy-membership.mjs';

const now=Date.parse('2026-11-29T12:00:00Z');
const id=n=>'rec'+String(n).padStart(14,'0');
const profile=id(90),other=id(91);
const entry=(n,kind,contribution,extra={})=>({kind,record_id:id(n),profile_id:profile,approved_future_at:0,overdue_due_at:0,contribution,...extra});
const fb=(patch={})=>({...emptyHomeContribution(),calendar_platform:'Facebook',...patch});
const entries=[
 entry(1,'idea',homeIdeaContribution({status:'Generated'})),
 entry(2,'idea',homeIdeaContribution({status:'Promoted'})),
 entry(3,'output',fb({in_production:1})),
 entry(4,'output',fb({awaiting_approval:1})),
 entry(5,'output',fb({ready_by_platform:{Facebook:1,Instagram:0,TikTok:0,YouTube:0}}),{approved_future_at:now+1000}),
 entry(6,'output',fb({manual_action_required:1}),{approved_future_at:now,overdue_due_at:now}),
 entry(7,'output',fb({failed_outputs:1,approved_missing_date:1})),
 entry(8,'output',{...emptyHomeContribution(),calendar_platform:'Instagram',failed_outputs:1},{profile_id:other}),
];
const snapshot={complete:true,degraded:false,source:'supabase',version:3,observedAt:now,entries,profileIds:[profile,other]};
const query=(metricId,entity='output',extra={})=>({metricId,entity,snapshotGeneration:'3:'+now,...extra});
test('exact legacy counts and drill-down share one membership',()=>{
 for(const [metric,entity,n] of [['ideas.unpromoted','idea',1],['production.active','output',1],['factory.awaiting_approval','output',1],['publishing.approved_unpublished','output',1],['publishing.future_calendar','output',1],['publishing.past_due_calendar','output',1],['publishing.no_date','output',1],['attention.failed','output',2],['attention.manual','output',1],['attention.overdue_evidence','output',1]]){
  const q=query(metric,entity);
  assert.equal(legacyHomeCount(snapshot,q),n);
  assert.equal(legacyHomePage(snapshot,q).records.length,n);
 }
});
test('overlapping legacy flags count each output once',()=>{
 const q=query('attention.unique_legacy_flags');
 assert.deepEqual(legacyHomeMembership(snapshot,q).map(r=>r.id),[id(6),id(7),id(8)]);
});
test('profile/platform filters and stable pagination',()=>{
 const q=query('attention.failed');
 assert.equal(legacyHomeCount(snapshot,{...q,profileId:profile}),1);
 assert.equal(legacyHomeCount(snapshot,{...q,platform:'Instagram'}),1);
 assert.equal(legacyHomeCount(snapshot,{...q,profileId:profile,platform:'Instagram'}),0);
 assert.deepEqual(legacyHomePage(snapshot,q,{limit:1}),{snapshotGeneration:q.snapshotGeneration,total:2,records:[{id:id(7),profileId:profile,entity:'output'}],nextOffset:1});
 assert.equal(legacyHomePage(snapshot,q,{offset:1,limit:1}).nextOffset,null);
});
test('deadline crossing uses pinned clock, not current browser time',()=>{
 const newer={...snapshot,observedAt:now+1000};
 const q=query('publishing.past_due_calendar');
 assert.throws(()=>legacyHomeCount(newer,q),/snapshot changed/);
 assert.equal(legacyHomeCount(newer,{...q,snapshotGeneration:'3:'+(now+1000)}),2);
});
test('incomplete, stale, unsupported or unauthorized data fail closed',()=>{
 const q=query('attention.failed');
 for(const patch of [{complete:false},{degraded:true},{source:'airtable'},{entries:[...entries,entries[0]]}])assert.throws(()=>legacyHomeCount({...snapshot,...patch},q));
 for(const patch of [{productionMode:'automatic'},{outputType:'Reel'},{profileId:id(999)},{entity:'idea'},{snapshotGeneration:'old'},{metricId:'constructor'}])assert.throws(()=>legacyHomeCount(snapshot,{...q,...patch}));
 assert.throws(()=>legacyHomePage(snapshot,q,{limit:101}));
 assert.throws(()=>legacyHomeCount({...snapshot,entries:[entry(9,'output',{})]},q));
});
test('existing canonical failure predicate feeds exact failure membership',()=>{
 const c=homeOutputContribution({platform:'Facebook',output_status:'Failed'});
 assert.equal(legacyHomeCount({...snapshot,entries:[entry(11,'output',c)]},query('attention.failed')),1);
});
