import test from "node:test";
import assert from "node:assert/strict";
import { newIdeaProductionCapture, splitIdeaProductionCapture, projectIdeaProductionMode, ideaProductionModeSelect } from "./production-mode-capture.mjs";
import { studioSideTableCommit, airtableShapedIdeaFromSupabase, appendIdeaProductionRequestLink } from "./supabase-pipeline-reads.mjs";

const enabled={STUDIO_PRODUCTION_MODE_CAPTURE:"true",SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"sb_secret_test"};
const id="rec12345678901234";
const sourceFields={Studio_Production_Mode:"automatic",Studio_Production_Source:"idea"};
const response=rows=>new Response(JSON.stringify(rows),{status:200,headers:{"content-type":"application/json"}});

test("capture is disabled by default and never authorizes a manual opt-in yet",()=>{
  assert.deepEqual(newIdeaProductionCapture({},"idea"),{});
  assert.equal(ideaProductionModeSelect({}),"");
  assert.equal(ideaProductionModeSelect(enabled),",production_mode,production_source");
  assert.deepEqual(newIdeaProductionCapture(enabled,"script_a_short"),{
    Studio_Production_Mode:"automatic",Studio_Production_Source:"script_a_short",
  });
  assert.throws(()=>splitIdeaProductionCapture(enabled,{...sourceFields,Studio_Production_Mode:"manual"},{creating:true}),/Invalid/);
});
test("ordinary edits and forged JSON markers cannot overwrite typed mode",()=>{
  const capture=splitIdeaProductionCapture(enabled,{...sourceFields,Candidate_Title:"Edited"},{creating:false});
  assert.deepEqual(capture,{fields:{Candidate_Title:"Edited"},typed:{}});
  assert.deepEqual(projectIdeaProductionMode({},sourceFields),{});
  assert.deepEqual(projectIdeaProductionMode({production_source:"script_a_short",production_mode:"manual"},sourceFields),{});
  assert.deepEqual(projectIdeaProductionMode({production_source:"idea",production_mode:"manual"},sourceFields),{
    Studio_Production_Source:"idea",Studio_Production_Mode:"manual",
  });
});
test("Supabase record projection uses only typed mode and source, not payload",()=>{
  const raw={airtable_record_id:id,payload:{...sourceFields,Candidate_Title:"Test"}};
  assert.equal(airtableShapedIdeaFromSupabase(raw).fields.Studio_Production_Mode,undefined);
  assert.equal(airtableShapedIdeaFromSupabase({...raw,production_mode:"manual",production_source:"idea"}).fields.Studio_Production_Mode,"manual");
});
test("new Idea capture writes typed mode once in the same insert and returns committed receipt",async()=>{
  const original=globalThis.fetch;
  const writes=[];
  try {
    globalThis.fetch=async(url,init)=>{
      const href=String(url),method=String(init?.method||"GET").toUpperCase();
      if(method==="POST"&&href.includes("/idea_candidates?")){
        const body=JSON.parse(init.body);
        writes.push({href,body});
        return response([{airtable_record_id:body[0].airtable_record_id,payload:{...body[0].payload,Candidate_ID:42},production_mode:body[0].production_mode,production_source:body[0].production_source}]);
      }
      return response([]);
    };
    const result=await studioSideTableCommit(enabled,"Idea Candidates","POST","",JSON.stringify({fields:{Candidate_Title:"Nighttime",...sourceFields}}));
    assert.equal(result.ok,true);
    assert.equal(writes.length,1);
    assert.equal(writes[0].href.includes("on_conflict"),false);
    assert.equal(writes[0].body[0].production_mode,"automatic");
    assert.equal(writes[0].body[0].production_source,"idea");
    assert.equal(writes[0].body[0].payload.Studio_Production_Mode,undefined);
    assert.equal(result.records[0].fields.Studio_Production_Mode,"automatic");
    assert.equal(result.records[0].fields.Candidate_ID,42);
  } finally {globalThis.fetch=original;}
});
test("ordinary PATCH strips a stale or forged mode and preserves canonical manual metadata",async()=>{
  const original=globalThis.fetch;
  const writes=[];
  try {
    globalThis.fetch=async(url,init)=>{
      const href=String(url),method=String(init?.method||"GET").toUpperCase();
      if(href.includes("/idea_candidates?")&&method==="GET") return response([{airtable_record_id:id,updated_at:"2026-11-29T00:00:00Z",payload:{Candidate_Title:"Original",Candidate_ID:42},production_mode:"manual",production_source:"idea"}]);
      if(method==="PATCH"&&href.includes("/idea_candidates?")) {
        const body=JSON.parse(init.body); writes.push(body);
        assert.match(href,/updated_at=eq\./);
        return response([{airtable_record_id:id,updated_at:body.updated_at,payload:body.payload,production_mode:"manual",production_source:"idea"}]);
      }
      return response([]);
    };
    const result=await studioSideTableCommit(enabled,"Idea Candidates","PATCH",id,JSON.stringify({fields:{Candidate_Title:"Edited",...sourceFields}}));
    assert.equal(result.ok,true);
    assert.equal(writes.length,1);
    assert.equal(writes[0].production_mode,undefined);
    assert.equal(writes[0].payload.Studio_Production_Mode,undefined);
    assert.equal(result.records[0].fields.Studio_Production_Mode,"manual");
  } finally {globalThis.fetch=original;}
});
test("existing row collision aborts before any capture write",async()=>{
  const original=globalThis.fetch;
  let writes=0;
  try {
    globalThis.fetch=async(url,init)=>{
      if(String(init?.method||"GET").toUpperCase()==="POST") writes++;
      return response([{payload:{},production_mode:"manual",production_source:"idea"}]);
    };
    await assert.rejects(()=>studioSideTableCommit(enabled,"Idea Candidates","POST","",JSON.stringify({fields:{...sourceFields}})),/not unique/);
    assert.equal(writes,0);
  } finally {globalThis.fetch=original;}
});

test("Vibe Cut typed capture round-trips without granting manual or AZ authority",()=>{
  const fields=newIdeaProductionCapture(enabled,"vibe_cut");
  assert.deepEqual(fields,{Studio_Production_Mode:"automatic",Studio_Production_Source:"vibe_cut"});
  assert.deepEqual(splitIdeaProductionCapture(enabled,fields,{creating:true}),{fields:{},typed:{production_mode:"automatic",production_source:"vibe_cut"}});
  assert.deepEqual(projectIdeaProductionMode({production_mode:"automatic",production_source:"vibe_cut"},{}),fields);
  assert.deepEqual(projectIdeaProductionMode({production_mode:"manual",production_source:"vibe_cut"},fields),{});
  assert.throws(()=>newIdeaProductionCapture({...enabled,STUDIO_PRODUCTION_MODE_ROUTING:"true",STUDIO_PRODUCTION_EDITOR_GUARD:"true",STUDIO_MANUAL_IDEA_CREATE:"true"},"vibe_cut",{requestedMode:"manual",humanChoice:true}),/human Idea/);
});

test("candidate snapshot revision conflict cannot overwrite a racing listening change",async()=>{
  const original=globalThis.fetch;
  let writes=0;
  try {
    globalThis.fetch=async(url,init)=>{
      const href=String(url),method=String(init?.method||"GET").toUpperCase();
      if(href.includes("/idea_candidates?")&&method==="GET") return response([{airtable_record_id:id,updated_at:"2026-11-29T00:00:00Z",payload:{Candidate_Title:"Original",Studio_Candidate_Photo_Watch:{enabled:true}}}]);
      if(method==="PATCH"&&href.includes("/idea_candidates?")) {
        writes++;
        assert.match(href,/updated_at=eq\./);
        assert.equal(JSON.parse(init.body).payload.Studio_Candidate_Photo_Watch.enabled,true);
        return response([]); // a newer candidate-only write won the CAS
      }
      if(method==="POST") assert.fail("must not retry a stale snapshot as an upsert");
      return response([]);
    };
    await assert.rejects(()=>studioSideTableCommit(enabled,"Idea Candidates","PATCH",id,JSON.stringify({fields:{Candidate_Title:"Edited"}})),/revision changed or write unverified/);
    assert.equal(writes,1);
  } finally {globalThis.fetch=original;}
});

test("reciprocal request link never overwrites a newer candidate revision",async()=>{
  const original=globalThis.fetch, requestId="rec12345678901235";
  let writes=0;
  try {
    globalThis.fetch=async(url,init)=>{
      const href=String(url),method=String(init?.method||"GET").toUpperCase();
      if(method==="GET") return response([{airtable_record_id:id,updated_at:"2026-11-29T00:00:00Z",payload:{Studio_Candidate_Photo_Watch:{enabled:false}}}]);
      assert.equal(method,"PATCH");
      assert.match(href,/updated_at=eq\./);
      const body=JSON.parse(init.body);
      assert.equal(body.payload.Studio_Candidate_Photo_Watch.enabled,false);
      assert.deepEqual(body.payload["Production Requests"],[requestId]);
      writes++;
      return response([]);
    };
    await assert.rejects(()=>appendIdeaProductionRequestLink(enabled,id,requestId),/revision changed or write unverified/);
    assert.equal(writes,1);
  } finally {globalThis.fetch=original;}
});

test("reviewed production target captures new automatic ideas without a new binding",()=>{
 const env={SUPABASE_URL:"https://vkwvscgisqsbuwagdvtb.supabase.co"};
 for(const source of ["idea","script_a_short","finished_video","vibe_cut"]) {
  const fields=newIdeaProductionCapture(env,source);
  assert.deepEqual(splitIdeaProductionCapture(env,fields,{creating:true}).typed,{production_mode:"automatic",production_source:source});
  assert.deepEqual(splitIdeaProductionCapture(env,fields,{creating:false}).typed,{});
 }
 assert.deepEqual(newIdeaProductionCapture({SUPABASE_URL:env.SUPABASE_URL+".other.test"},"idea"),{});
 assert.throws(()=>newIdeaProductionCapture(env,"idea",{requestedMode:"manual",humanChoice:true}),/not yet enabled/);
});

import { productionModeReleaseEnv } from "./production-mode-capture.mjs";
import { productionModeRoutingEnabled } from "./manual-production-list.mjs";
import { editorGuardEnabled, manualIdeaCreateEnabled } from "./production-editor-boundary.mjs";
import { dedicatedProductionRoutesEnabled } from "./dedicated-production-routes.mjs";
import { automaticEzIntakeEnabled } from "./automatic-ez-intake.mjs";
import { storyFirstAutomaticHandoffEnabled } from "./story-first-automatic-handoff.mjs";
import { dedicatedVibeIntakeEnabled } from "./vibe-dedicated-intake.mjs";
test("coordinated production cutover enables all existing workflow routes together, without changing binding or publishing authority",()=>{
 const original={SUPABASE_URL:"https://vkwvscgisqsbuwagdvtb.supabase.co",STUDIO_MEDIA:{},STUDIO_3096_HISTORICAL_MAE_ENABLED:"false"};
 const env=productionModeReleaseEnv(original);
 for(const enabled of [productionModeRoutingEnabled,editorGuardEnabled,manualIdeaCreateEnabled,dedicatedProductionRoutesEnabled,automaticEzIntakeEnabled,storyFirstAutomaticHandoffEnabled,dedicatedVibeIntakeEnabled]) assert.equal(enabled(env),true);
 assert.equal(original.STUDIO_PRODUCTION_MODE_ROUTING,undefined);
 assert.equal(env.STUDIO_MEDIA,original.STUDIO_MEDIA);
 assert.equal(env.STUDIO_3096_HISTORICAL_MAE_ENABLED,"false");
 const other={SUPABASE_URL:"https://example.supabase.co"};
 assert.equal(productionModeReleaseEnv(other),other);
});
