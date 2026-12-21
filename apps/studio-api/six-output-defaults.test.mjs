import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {automaticIdeaRouteDefaults,readyProductionIdeaPlan} from "./idea-auto-selected-admission.mjs";
import {automaticNarratedRoute} from "./automatic-narrated-idea-readiness.mjs";
import {photoReadyRoutePlan,photoReadyRoutePlanMatches,photoReadyUnmaterializedPlanRows} from "./photo-ready-auto-route.mjs";
import {AUTONOMOUS_STANDARD_PLATFORMS as all,autonomousPlanOverrides,autonomousPlanExtras} from "./autonomous-produce.mjs";
import {item4DestinationParity} from "./item4-plan-integrity.mjs";
const read=n=>readFileSync(new URL("./worker-functions-0"+n+".mjs",import.meta.url),"utf8");
const type="Vertical Short Video", f=(r,k)=>r.fields[k];
const idea={id:"idea",fields:{Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Candidate_Status:"Generated",Production_Content_Type:type,Suggested_Platforms:["Instagram"]}};
const profile={fields:{Active:true,Autonomous_Produce_Enabled:true,Default_Platforms:["Facebook"]}};
test("suggestions cannot shrink default short video delivery; explicit selections win",()=>{
 for(const explicit of [[],["Facebook","YouTube"]]){
  const fields={...idea.fields,Production_Target_Platforms:explicit}, expected=explicit.length?explicit:all;
  assert.deepEqual(automaticNarratedRoute(fields,profile).platforms,expected);
  assert.deepEqual(automaticIdeaRouteDefaults(fields).platforms,expected);
  assert.deepEqual(readyProductionIdeaPlan({fields},{fields:{}},{f,canonicalProductionPlatforms:x=>x,PR_PLATFORMS:new Set(all),linkedRecordIds:()=>[],AUTONOMOUS_STANDARD_PLATFORMS:all}).platforms,expected);
 }
});
const items=photoReadyRoutePlan({type,platforms:all}).expected.map(x=>({...x,companion:x.output_type==="Story"}));
const one=read(1),six=read(6);
test("every standard video route is required exactly once before output sync",()=>{
 const section=one.slice(one.indexOf("// Reject a partial standard video plan"),one.indexOf('let plan={schema_version:"item4.output-plan.1"'));
 assert.ok(section.includes("No partial plan"));
 const check=new Function("deps","with(deps){"+section+"}");
 const run=plannedItems=>check({plannedItems,packageId:"video",platforms:all,AUTONOMOUS_STANDARD_PLATFORMS:all,finishedVideo:false,vibeCut:false,acceptedEz:null,overrides:{},autonomousPlanOverrides,autonomousPlanExtras,HttpError:Error});
 run(items);
 for(const row of items){
  assert.throws(()=>run(items.filter(x=>x!==row)),/409/);
  assert.throws(()=>run([...items,row]),/409/);
 }
});
const section=six.slice(six.indexOf("  const standardVideo = !acceptedEz"),six.indexOf("  if(acceptedEz&&!automaticEzDestinationPlanMatches(current,acceptedEz.destination))"));
const execute=new Function("deps","with(deps){return (async()=>{"+section+"})()}");
async function run({changed={},linked=false,scheduled=false,complete=false}={}){
 const requestId="original",fields={Active:true,Request_Status:"Draft",Production_Notes:"origin=autonomous",Idea_Candidate:["idea"],Studio_Output_Plan_JSON:JSON.stringify({items:complete?items:items.slice(0,4)})};
 const current={id:requestId,fields};
 let builds=0;
 const rows=items.slice(0,4).map((x,i)=>({id:String(i),fields:{Production_Request:[requestId],Enabled:true,Platform:x.platform,Output_Type:x.output_type,Platform_Output_Exists:linked,Content_Item_Exists:false,Platform_Output:[],Content_Item:[],Scheduled_At:scheduled?"tomorrow":null}}));
 await execute({env:{AIRTABLE_IDEA_TABLE_ID:"ideas"},PRODUCTION_REQUEST_TABLE:"requests",authorization:null,
 current,requestId,idea,f,pick:{content_type:type},acceptedEz:null,ownerPhotoPlan:null,photoReadyPlan:null,ownerPlanMismatch:false,photoReadyMismatch:false,
 AUTONOMOUS_STANDARD_PLATFORMS:all,photoReadyRoutePlan,photoReadyRoutePlanMatches,item4ParseJson:JSON.parse,autonomousHasUsableItem4Plan:()=>true,
 airtableFetch:async(_,table)=>table==="ideas"?idea:{id:requestId,fields:{...fields,...changed}},
 outputRowsForProductionRequest:async()=>rows,productionRequestRevisionOpen:()=>false,promotionCompleted:()=>false,parseStudioProductionJob:()=>null,
 linkedRecordIds:v=>v||[],photoReadyUnmaterializedPlanRows,item4DestinationParity,HttpError:Error,verifyAutomaticMode:async()=>{},
 studioInternalJsonRequest:(url,request)=>({request,url}),autonomousPlanOverrides,autonomousPlanExtras,
 buildItem4OutputPlan:async(req)=>{assert.deepEqual(req.platforms,all);assert.equal(req.extras.length,2);builds++}});
 return builds;
}
test("only an untouched incomplete draft rebuilds once",async()=>{
 assert.equal(await run({}),1);
 assert.equal(await run({complete:true}),0);
 for(const opt of [{linked:true},{scheduled:true},{changed:{Request_Status:"Submitted"}},{changed:{Target_Platforms:["Facebook"]}},{changed:{Studio_Master_Assets_JSON:"changed"}}])
  await assert.rejects(run(opt),/409/);
});
