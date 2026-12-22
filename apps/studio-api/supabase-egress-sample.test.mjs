import test from "node:test";
import assert from "node:assert/strict";
import {buildSupabaseEgressSample,makeSupabaseEgressSampler,withSupabaseEgressLane} from "./supabase-egress-sample.mjs";
const input={url:"https://private.example/rest/v1/platform_outputs?select=id,error_messages&output_title=eq.secret-value&limit=2",
 method:"GET",response:new Response(null,{status:200,headers:{"content-length":"3"}}),
 text:"[\"é\"]",parsed:["é"]};
test("sample reports decoded bytes separately from header, no raw filters/body/hostname",()=>{
 const item=buildSupabaseEgressSample(input);
 assert.equal(item.endpoint,"platform_outputs");
 assert.equal(item.rows,1);
 assert.equal(item.decoded_utf8_bytes,6);
 assert.equal(item.decoded_utf16_units,5);
 assert.equal(item.reported_content_length,3);
 assert.equal(item.limit,2);
 assert.match(item.projection,/^projected:[0-9a-f]{8}$/);
 const encoded=JSON.stringify(item);
 for(const secret of ["secret-value","private.example","output_title","error_messages","é"])assert.ok(!encoded.includes(secret));
 assert.equal(buildSupabaseEgressSample({...input,url:"https://private.example/rest/v1/unknown_sensitive_table?select=*"}).endpoint,"other");
 assert.equal(buildSupabaseEgressSample({...input,url:"https://private.example/auth/v1/token"}),null);
});
test("large responses avoid a duplicate allocation; unknown byte count is not zero",()=>{
 const large="x".repeat(1024*1024+1);
 const item=buildSupabaseEgressSample({...input,text:large,response:new Response(null)});
 assert.equal(item.decoded_utf8_bytes,null);
 assert.equal(item.decoded_utf16_units,large.length);
 assert.equal(item.reported_content_length,null);
});
test("sampling cap and opt-out are bounded; no timer, I/O, or throwing logger affects caller",()=>{
 let clock=0,r=0.5;const entries=[];
 const observe=makeSupabaseEgressSampler({random:()=>r,now:()=>clock,log:x=>entries.push(x)});
 observe({},input);assert.equal(entries.length,0);
 r=0;
 observe({STUDIO_SUPABASE_EGRESS_SAMPLE_ENABLED:"false"},input);assert.equal(entries.length,0);
 for(let i=0;i<100;i++)observe({},input);
 assert.equal(entries.length,16);
 clock=60000;observe({},input);assert.equal(entries.length,17);
 const bad=makeSupabaseEgressSampler({random:()=>0,log:()=>{throw Error("log unavailable");}});
 assert.doesNotThrow(()=>bad({},input));assert.doesNotThrow(()=>bad({},null));
});

test("large outliers survive random sampling saturation without exceeding hard cap",()=>{
 const entries=[];const observe=makeSupabaseEgressSampler({random:()=>0,now:()=>0,log:x=>entries.push(x)});
 for(let i=0;i<50;i++)observe({},input);
 const large={...input,text:"x".repeat(1024*1024+1)};
 for(let i=0;i<50;i++)observe({},large);
 assert.equal(entries.length,20);assert.equal(entries.filter(e=>e.sample_reason==="large").length,4);
 assert.equal(entries.at(-1).decoded_utf8_bytes,null);
 assert.equal(entries.at(-1).decoded_utf8_lower_bound,large.text.length);
 const other=[];const skipRandom=makeSupabaseEgressSampler({random:()=>.99,now:()=>0,log:e=>other.push(e)});
 skipRandom({},input);skipRandom({},large);
 assert.equal(other.length,1);assert.equal(other[0].sample_reason,"large");
});

test("route burst warnings account for unsampled responses and reset each minute without claiming billed bytes",()=>{
 let clock=0;const alerts=[],samples=[];
 const observe=makeSupabaseEgressSampler({random:()=>.99,now:()=>clock,log:e=>samples.push(e),burstLog:e=>alerts.push(e)});
 const payload={...input,text:"x".repeat(1024*1024)};
 for(let i=0;i<64;i++)observe({},payload);
 assert.equal(samples.length,0);
 assert.deepEqual(alerts.map(e=>e.threshold_decoded_bytes),[16,64].map(n=>n*1024*1024));
 assert.equal(alerts[0].requests,16);
 assert.equal(alerts[0].endpoint,"platform_outputs");
 assert.equal(alerts[0].provider_billed_bytes,null);
 assert.ok(!JSON.stringify(alerts).includes("secret-value"));
 clock=60000;
 for(let i=0;i<16;i++)observe({},payload);
 assert.equal(alerts.length,3);
 assert.equal(alerts[2].minute_slot,1);
});

test("fixed agent labels isolate concurrent requests and aggregate unsampled completed responses",()=>{
 let clock=0;const samples=[],summaries=[];
 const observe=makeSupabaseEgressSampler({random:()=>.99,now:()=>clock,log:e=>samples.push(e),laneLog:e=>summaries.push(e)});
 const shared={};const ideas=withSupabaseEgressLane(shared,"ideas_agent"),failed=withSupabaseEgressLane(shared,"failed_quality_census");
 observe(ideas,input);observe(failed,input);observe(ideas,input);observe(shared,input);
 assert.equal(samples.length,0);assert.equal(summaries.length,0);
 clock=60000;observe(shared,input);
 assert.equal(summaries.length,2);
 assert.deepEqual(summaries.map(x=>[x.lane,x.completed_responses,x.returned_array_rows,x.decoded_utf8_lower_bound]),[["ideas_agent",2,2,input.text.length*2],["failed_quality_census",1,1,input.text.length]]);
 assert.ok(summaries.every(x=>x.provider_billed_bytes===null&&x.minute_slot===0));
 assert.throws(()=>withSupabaseEgressLane(shared,"user-supplied-value"),/unknown internal/);
 const tagged=[];makeSupabaseEgressSampler({random:()=>0,log:e=>tagged.push(e)})(ideas,input);
 assert.equal(tagged[0].lane,"ideas_agent");
 assert.equal(Object.getOwnPropertySymbols(shared).length,0);
});

test("complete shared-helper summary includes unsampled untagged and tagged responses",()=>{
 let clock=0;const summaries=[],samples=[];
 const observe=makeSupabaseEgressSampler({random:()=>.99,now:()=>clock,log:x=>samples.push(x),summaryLog:x=>summaries.push(x),laneLog:()=>{}});
 const tagged=withSupabaseEgressLane({}, "ready_idea_discovery");
 observe({},input);observe({},input);observe(tagged,input);
 observe({}, {...input,response:new Response(null,{status:503}),parsed:null,text:"é"});
 assert.equal(samples.length,0);assert.equal(summaries.length,0);
 clock=60000;observe({},input);
 assert.equal(summaries.length,1);
 const s=summaries[0];assert.equal(s.provider_billed_bytes,null);assert.equal(s.minute_slot,0);
 const untagged=s.groups.find(g=>g.lane==="unattributed"&&g.status==="2xx");
 assert.equal(untagged.completed_responses,2);assert.equal(untagged.returned_array_rows,2);
 assert.equal(untagged.decoded_utf8_lower_bound,input.text.length*2);assert.equal(untagged.reported_content_length_bytes,6);
 assert.equal(untagged.unknown_content_length,0);
 const fail=s.groups.find(g=>g.status==="5xx");assert.equal(fail.unknown_row_count,1);assert.equal(fail.unknown_content_length,1);
 assert.equal(s.groups.find(g=>g.lane==="ready_idea_discovery").completed_responses,1);
 for(const value of ["secret-value","private.example","error_messages","é"])assert.ok(!JSON.stringify(s).includes(value));
});
test("summary caps projection cardinality without dropping response totals, resets and honors opt-out",()=>{
 let clock=0;const summaries=[];
 const observe=makeSupabaseEgressSampler({random:()=>.99,now:()=>clock,summaryLog:x=>summaries.push(x)});
 for(let i=0;i<200;i++)observe({}, {...input,url:"https://private.example/rest/v1/platform_outputs?select=field"+i});
 observe({STUDIO_SUPABASE_EGRESS_SAMPLE_ENABLED:"false"},input);
 clock=60000;observe({},input);
 // #5098: 128 groups (127 labeled + overflow) per isolate minute.
 assert.equal(summaries[0].groups.length,128);
 assert.equal(summaries[0].groups.reduce((a,g)=>a+g.completed_responses,0),200);
 assert.equal(summaries[0].groups.find(g=>g.lane==="overflow").completed_responses,73);
 assert.equal(summaries[0].groups.find(g=>g.lane==="overflow").projection_fields,null);
 clock=120000;observe({},input);assert.equal(summaries[1].groups.length,1);
 assert.doesNotThrow(()=>makeSupabaseEgressSampler({now:()=>clock,summaryLog:()=>{throw Error("offline")}})({},input));
});


test("management and due census labels distinguish identical projections without exposing values",()=>{
 let clock=0;const summaries=[],laneSummaries=[];
 const observe=makeSupabaseEgressSampler({random:()=>.99,now:()=>clock,summaryLog:e=>summaries.push(e),laneLog:e=>laneSummaries.push(e)});
 const shared={STUDIO_SUPABASE_EGRESS_SAMPLE_ENABLED:"true"};
 const lanes=["factory_desk_management","management_formula","failed_quality_census","failed_quality_due"];
 for(const lane of lanes)observe(withSupabaseEgressLane(shared,lane),input);
 observe(shared,input);
 clock=60000;observe(shared,input);
 assert.equal(summaries[0].groups.length,5);
 assert.equal(summaries[0].groups.reduce((n,g)=>n+g.completed_responses,0),5);
 assert.ok(lanes.every(lane=>summaries[0].groups.some(g=>g.lane===lane&&g.completed_responses===1&&g.decoded_utf8_lower_bound===input.text.length)));
 assert.equal(new Set(summaries[0].groups.map(g=>g.projection)).size,1);
 assert.equal(laneSummaries.length,4);
 assert.ok(laneSummaries.every(g=>g.provider_billed_bytes===null));
 assert.equal(Object.getOwnPropertySymbols(shared).length,0);
 assert.ok(!JSON.stringify(summaries).includes("secret-value"));
});

test("#5098 summary reports field count and largest page size as numbers only",()=>{
 let clock=0;const summaries=[];
 const observe=makeSupabaseEgressSampler({random:()=>.99,now:()=>clock,summaryLog:x=>summaries.push(x)});
 const sel="secret_col_a,secret_col_b,secret_rel(inner_x,inner_y),error_messages->Some_Key";
 for(const limit of ["25","250","abc"])observe({}, {...input,url:"https://private.example/rest/v1/platform_outputs?select="+encodeURIComponent(sel)+"&limit="+limit});
 observe({}, {...input,url:"https://private.example/rest/v1/platform_outputs?id=eq.1"});
 clock=60000;observe({},input);
 const [projected,implicit]=[summaries[0].groups.find(g=>g.projection.startsWith("projected:")),summaries[0].groups.find(g=>g.projection==="implicit-all")];
 assert.equal(projected.projection_fields,4);
 assert.equal(projected.max_limit,250);
 assert.equal(projected.completed_responses,3);
 assert.equal(implicit.projection_fields,null);
 assert.equal(implicit.max_limit,null);
 for(const value of ["secret_col","inner_x","error_messages","Some_Key","private.example"])assert.ok(!JSON.stringify(summaries).includes(value));
});


test("#4874 native Past Due agent and legacy attribution are accepted, isolated and non-mutating",()=>{
 let clock=0;const summaries=[],sampled=[];
 const observe=makeSupabaseEgressSampler({random:()=>0,now:()=>clock,log:x=>sampled.push(x),laneLog:x=>summaries.push(x)});
 const shared={};
 const native=withSupabaseEgressLane(shared,"past_due_agent"),legacy=withSupabaseEgressLane(shared,"past_due_legacy");
 observe(native,input);observe(legacy,input);observe(native,input);
 assert.deepEqual(sampled.map(x=>x.lane),["past_due_agent","past_due_legacy","past_due_agent"]);
 clock=60000;observe(shared,input);
 assert.deepEqual(summaries.map(x=>[x.lane,x.completed_responses]),[["past_due_agent",2],["past_due_legacy",1]]);
 assert.ok(summaries.every(x=>x.provider_billed_bytes===null));
 assert.equal(Object.getOwnPropertySymbols(shared).length,0);
 assert.throws(()=>withSupabaseEgressLane(shared,"past_due_unreviewed"),/unknown internal egress lane/);
});
