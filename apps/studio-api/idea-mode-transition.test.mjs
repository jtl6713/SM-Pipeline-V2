import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {ideaModeTransitionEnabled, modeTransitionInput, ordinaryModeChoiceEligible, modeTransitionJobIdle, transitionIdeaMode} from "./idea-mode-transition.mjs";
const ideaId="rec12345678901234",profileId="recProfile1234567",actor="recActor123456789",revision="2026-11-29T00:00:00Z";
const base={Candidate_Status:"Generated",Content_Profile:[profileId],Production_Content_Type:"Carousel"};
test("manual choice preserves acquisition hold; automatic cannot release it",()=>{
 const held={...base,Candidate_Status:"On Hold",Asset_Readiness:"Needs new media"};
 assert.equal(ordinaryModeChoiceEligible(held,"manual"),true);
 assert.equal(ordinaryModeChoiceEligible(held,"automatic"),false);
});
test("ordinary source only, no promoted/request links or dedicated input",()=>{
 assert.equal(ordinaryModeChoiceEligible(base,"automatic"),true);
 for(const fields of [{...base,Studio_Production_Source:"vibe_cut"},{...base,Production_Config_Notes:"origin=az-finished-video"},{...base,"Production Requests":[ideaId]},{...base,Candidate_Status:"Approved"}])
  assert.equal(ordinaryModeChoiceEligible(fields,"manual"),false);
});
test("strict transition request; no injected owner or release flag",()=>{
 const body={content_profile_id:profileId,production_mode:"manual",expected_revision:revision};
 assert.deepEqual(modeTransitionInput(body),{profileId,mode:"manual",revision});
 assert.throws(()=>modeTransitionInput({...body,release_hold:true}));
 assert.throws(()=>modeTransitionInput({...body,expected_revision:""}));
});
test("active or uncertain job states never permit mode transitions",()=>{
 for(const status of ["queued","retry_wait","running","awaiting_review","unknown"])assert.equal(modeTransitionJobIdle({status}),false);
 assert.equal(modeTransitionJobIdle({status:"completed",owner:"stale"}),false);
 assert.equal(modeTransitionJobIdle(null),true);
});
function fixture(overrides={}){
 const calls=[];
 const input={profileId,mode:"manual",revision};
 const args={input,ideaId,actor,token:"token",claim:async()=>{calls.push("claim");return {admitted:true}},
 load:async()=>({id:ideaId,fields:base,revision}),readJob:async()=>null,
 renew:async()=>({admitted:true}),release:async()=>{calls.push("release")},
 commit:async()=>{calls.push("commit");return {idea_id:ideaId,profile_id:profileId,production_mode:"manual",revision,audit_id:"audit"}},
 ...overrides};
 return {args,calls};
}
test("mode receipt only after shared lease, fresh revision and exact audited commit",async()=>{
 const {args,calls}=fixture();assert.equal((await transitionIdeaMode(args)).audit_id,"audit");
 assert.deepEqual(calls,["claim","commit","release"]);
});
test("stale revision, active job and lost lease do not commit",async()=>{
 for(const overrides of [{load:async()=>({id:ideaId,fields:base,revision:"other"})},{readJob:async()=>({status:"running"})},{renew:async()=>({admitted:false})}]){
  const {args,calls}=fixture(overrides);await assert.rejects(transitionIdeaMode(args));assert.deepEqual(calls,["claim","release"]);
 }
});
test("unconfirmed commit never retries",async()=>{
 let writes=0;const {args,calls}=fixture({commit:async()=>{writes++;return null}});
 await assert.rejects(transitionIdeaMode(args),/receipt/);assert.equal(writes,1);assert.deepEqual(calls,["claim","release"]);
});

test("SQL CAS and audit are one transaction with narrow service-role access",()=>{
 const sql=readFileSync(new URL("./migrations/20261130_idea_mode_transition_3094.sql",import.meta.url),"utf8");
 assert.match(sql,/for update;/i);
 assert.match(sql,/v\.updated_at is distinct from p_revision/i);
 assert.match(sql,/exists \(select 1 from public\.production_requests where idea_candidate_id=v\.id\)/i);
 assert.match(sql,/update public\.idea_candidates set production_mode=p_mode,production_source='idea',updated_at=v_next/i);
 assert.match(sql,/insert into public\.studio_idea_mode_audit/i);
 assert.match(sql,/security invoker/i);
 assert.match(sql,/enable row level security/i);
 assert.match(sql,/revoke all on function.*from public,anon,authenticated/i);
 assert.doesNotMatch(sql,/update public\.production_requests|update public\.platform_outputs|delete from/i);
});
test("inline selector uses exact candidate PATCH, no implicit hold or photo change",()=>{
 const js=readFileSync(new URL("../studio-web/assets/app-item4-1008.js",import.meta.url),"utf8");
 const start=js.indexOf("  async function changeIdeaModeFromRow(");
 const end=js.indexOf("  const ideaRowWatchInFlight",start);
 const block=js.slice(start,end);
 assert.ok(start>=0&&end>start);
 assert.match(block,/method:"PATCH",retries:0/);
 assert.match(block,/expected_revision:idea\.production_mode_revision/);
 assert.match(block,/receipt\.audit_id/);
 assert.match(block,/profile!==selectedProfileId/);
 assert.doesNotMatch(block,/\/hold|\/restore|publish|candidate_media_watch:/i);
});
test("four profile identities remain separate; wrong profile or receipt cannot succeed",async()=>{
 for (const profile of ["recChicago1234567","recLosAnge1234567","recMiami123456789","recNewYork1234567"]){
  const {args}=fixture({input:{profileId:profile,mode:"manual",revision},load:async()=>({id:ideaId,revision,fields:{...base,Content_Profile:[profile]}}),
   commit:async()=>({idea_id:ideaId,profile_id:profile,production_mode:"manual",revision,audit_id:"audit"})});
  assert.equal((await transitionIdeaMode(args)).profile_id,profile);
  const wrong={...args,commit:async()=>({idea_id:ideaId,profile_id:profileId,production_mode:"manual",revision,audit_id:"audit"})};
  await assert.rejects(transitionIdeaMode(wrong),/receipt/);
 }
});

test("unsupported Factory revision cannot send an automatic Idea into manual Production",()=>{
 const js=readFileSync(new URL("./worker-functions-04.mjs",import.meta.url),"utf8");
 const start=js.indexOf("export async function factorySendBackContent(");
 const end=js.indexOf("/*__STUDIO_WORKER_END:factorySendBackContent__*/",start);
 const block=js.slice(start,end);
 const guard=block.indexOf("if (productionModeRoutingEnabled(env) && !producer?.automatic)");
 const firstWrite=block.indexOf("await acceptFactoryRevisionAtomic(");
 assert.doesNotMatch(block,/await airtableBatchUpdate\(/);
 assert.ok(guard>=0&&firstWrite>guard);
 assert.match(block.slice(guard,firstWrite),/!isExplicitManualIdea\(ownerIdea\)/);
 assert.match(block.slice(guard,firstWrite),/owners\.length !== 1/);
 assert.match(block.slice(guard,firstWrite),/no outputs changed/);
});

import {ideaProductionModeSelect, productionModeCaptureEnabled, scopedIdeaModeTransitionEnabled} from "./production-mode-capture.mjs";
import {productionModeRoutingEnabled} from "./manual-production-list.mjs";
import {manualIdeaCreateEnabled} from "./production-editor-boundary.mjs";
test("existing Idea selector activates without global routing or new manual creation",()=>{
 const env={STUDIO_IDEA_MODE_TRANSITION:"true"};
 const owner={permissions:{ideas_edit:true,production_configure:true}};
 assert.equal(ideaModeTransitionEnabled(env,owner),true);
 assert.equal(ideaModeTransitionEnabled({},owner),false);
 assert.equal(ideaModeTransitionEnabled(env,{permissions:{ideas_edit:true}}),false);
 assert.equal(ideaProductionModeSelect(env),",production_mode,production_source");
 assert.equal(productionModeCaptureEnabled(env),false);
 assert.equal(productionModeRoutingEnabled(env),false);
 assert.equal(manualIdeaCreateEnabled(env),false);
});

test("source-controlled activation requires the exact production database; no added binding",()=>{
 const env={SUPABASE_URL:"https://vkwvscgisqsbuwagdvtb.supabase.co"};
 const owner={permissions:{ideas_edit:true,production_configure:true}};
 assert.equal(scopedIdeaModeTransitionEnabled(env),true);
 assert.equal(ideaModeTransitionEnabled(env,owner),true);
 assert.equal(ideaProductionModeSelect(env),",production_mode,production_source");
 assert.equal(productionModeRoutingEnabled(env),false);
 assert.equal(manualIdeaCreateEnabled(env),false);
 for (const url of ["https://example.supabase.co","https://vkwvscgisqsbuwagdvtb.supabase.co.other.test","http://vkwvscgisqsbuwagdvtb.supabase.co"])
   assert.equal(scopedIdeaModeTransitionEnabled({SUPABASE_URL:url}),false);
});

test("ordinary unheld mode selection is independent of historical acquisition readiness",()=>{
 for(const type of ["Carousel","Photo Set","Feed Post","Vertical Short Video","Longform Video"]){
  const fields={...base,Production_Content_Type:type,Asset_Readiness:"Needs new media"};
  assert.equal(ordinaryModeChoiceEligible(fields,"automatic"),true);
  assert.equal(ordinaryModeChoiceEligible({...fields,Studio_Hold_At:"2026-12-15T00:00:00Z"},"automatic"),false);
  assert.equal(ordinaryModeChoiceEligible({...fields,"Production Requests":[ideaId]},"automatic"),false);
  assert.equal(ordinaryModeChoiceEligible({...fields,Production_Config_Notes:"new original photos only"},"automatic"),false);
 }
});
test("forward RPC migration removes only the historical readiness veto, preserves CAS, holds and service grants",()=>{
 const sql=readFileSync(new URL("./migrations/20261216_idea_mode_media_preference_4615.sql",import.meta.url),"utf8");
 const historical=readFileSync(new URL("./migrations/20261130_idea_mode_transition_3094.sql",import.meta.url),"utf8");
 const expected=historical.slice(historical.indexOf("create or replace function")).replace("or v.payload->>'Asset_Readiness'='Needs new media' or v_notes ~*","or v_notes ~*");
 assert.equal(sql.slice(sql.indexOf("create or replace function")),expected);
});
