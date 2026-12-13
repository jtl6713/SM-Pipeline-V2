import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { homogeneousDensifiedOutputUpsertGroups, mapPlanScheduleRow } from "./supabase-pipeline-reads.mjs";

test("#2574 mixed Story overrides must not create NOT NULL effective_resolution errors", () => {
  const reel = {
    airtable_record_id: "recReelNYC00000001",
    production_request_airtable_id: "recNYCProduction01",
    production_request_airtable_ids: ["recNYCProduction01"],
    brand_airtable_ids: ["recNYCBrand0000001"],
    platform: "Instagram", output_type: "Reel", enabled: true,
  };
  const story = {
    ...reel, airtable_record_id: "recStoryNYC0000001",
    platform: "Facebook", output_type: "Story",
    effective_resolution: {
      Voiceover_Mode_Override: "No",
      Background_Music_Mode_Override: "Yes",
      Video_Duration_Seconds_Override: 10,
    },
  };
  const short = { ...reel, airtable_record_id: "recYTShort00000001", platform: "YouTube", output_type: "Short" };
  const groups = homogeneousDensifiedOutputUpsertGroups([reel, story, short]);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups.flat(), [reel, short, story]);
  for (const group of groups) {
    const columnSets = group.map((row) => Object.keys(row).sort().join("|"));
    assert.equal(new Set(columnSets).size, 1, "each upsert group must have identical columns");
    for (const row of group) {
      if (row.output_type !== "Story") {
        assert.equal(Object.hasOwn(row, "effective_resolution"), false,
          "omitted JSONB must use database default, not explicit null");
      } else {
        assert.deepEqual(row.effective_resolution.Voiceover_Mode_Override, "No");
      }
    }
  }
});

test("#2574 mixed sparse production-output patches are not null-padded together", () => {
  const patch = { airtable_record_id: "recPatch000000001", scheduled_at: "2026-12-01T10:00:00Z" };
  const full = { airtable_record_id: "recFull0000000001", platform: "Instagram",
    output_type: "Reel", effective_resolution: {}, enabled: true,
    brand_airtable_ids: [], production_request_airtable_ids: [] };
  const groups = homogeneousDensifiedOutputUpsertGroups([patch,full]);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0],[patch]);
  assert.deepEqual(groups[1],[full]);
  assert.deepEqual(homogeneousDensifiedOutputUpsertGroups([]), []);
});

test("#2574 source applies grouped rows before PostgREST upsert", async () => {
  const src = await readFile(new URL("./supabase-pipeline-reads.mjs",import.meta.url),"utf8");
  const fn = src.slice(src.indexOf("async function upsertChunk("),
    src.indexOf("function profileLinkIds(", src.indexOf("async function upsertChunk(")));
  assert.match(fn,/table === "production_request_outputs"/);
  assert.match(fn,/homogeneousDensifiedOutputUpsertGroups\(rows\)/);
  assert.match(fn,/homogenizeUpsertRows\(group\)/);
});

test("link-only PRO commit never rewrites plan flags, clocks or overrides and requires typed FK receipt",async()=>{
  const src=await readFile(new URL("./supabase-pipeline-reads.mjs",import.meta.url),"utf8");
  const start=src.indexOf("async function commitProOutputRecords(");
  const end=src.indexOf("/** Commit idea, settings, or slide writes.",start);
  const pro="rec00000000000001",parent="rec00000000000002",output="rec00000000000003";
  const writes=[];let validReceipt=true;
  const fn=runInNewContext("("+src.slice(start,end).trim()+")",{
    studioSupabaseConfigured:()=>true,
    isPlainObject:value=>value&&typeof value==="object"&&!Array.isArray(value),
    readProOutputRow:async()=>({id:pro,fields:{Platform:"Facebook",Output_Type:"Reel",Enabled:false,Scheduled_At:"2027-01-12T00:00:00Z"}}),
    mapPlanScheduleRow,
    PRO_AUDIO_OVERRIDE_FIELDS:["Voiceover_Mode_Override","Background_Music_Mode_Override","Video_Duration_Seconds_Override"],
    recordLinkIds:value=>value,
    resolveSupabaseLinkedId:async(_e,table)=>table==="content_items"?"parent-uuid":"output-uuid",
    syncPlanScheduleRowsToSupabase:async(_e,rows)=>{writes.push({kind:"plan",rows});},
    supabaseRest:async(_e,path,opts)=>{
      if(!opts)return [{id:"output-uuid",platform:"Facebook",studio_output_type:"Reel",content_item_id:"parent-uuid",error_messages:{Production_Request_Output:[pro]}}];
      writes.push({kind:"link",path,opts});
      return validReceipt?[{id:"plan-uuid",airtable_record_id:pro,content_item_id:"parent-uuid",platform_output_id:"output-uuid"}]:[];
    },
  });
  const input=[{id:pro,fields:{Content_Item:[parent],Platform_Output:[output],Pipeline_Route_Status:"Routed"}}];
  await fn({},input);
  assert.equal(writes.length,1);
  assert.equal(writes[0].kind,"link");
  assert.equal(writes[0].opts.body.content_item_id,"parent-uuid");
  assert.equal(writes[0].opts.body.platform_output_id,"output-uuid");
  assert.equal(writes[0].opts.headers.Prefer,"return=representation");
  validReceipt=false;
  await assert.rejects(()=>fn({},input),/typed FK commit unverified/);
  assert.ok(writes.every(w=>w.kind==="link"));
});
test("ordinary Item4 writer excludes explicitly disabled destinations before rebuilding rows",async()=>{
  const src=await readFile(new URL("./worker-functions-01.mjs",import.meta.url),"utf8");
  const start=src.indexOf("export async function item4SyncPlanOutputs(");
  const end=src.indexOf("/*__STUDIO_WORKER_END:item4SyncPlanOutputs__*/",start);
  const body=src.slice(start,end);
  const line=body.split("\n").find(x=>x.includes("const enabledPlanItems="));
  assert.ok(line);
  const items=[{platform:"Facebook",output_type:"Reel"},{platform:"Facebook",output_type:"Story",enabled:false},{platform:"YouTube",output_type:"Short",enabled:true}];
  const actual=runInNewContext(line.trim()+"; enabledPlanItems",{items});
  assert.equal(actual.length,2);
  assert.equal(actual[0],items[0]);assert.equal(actual[1],items[2]);
  assert.match(body,/uniquePlanItems\(enabledPlanItems\)/);
  assert.match(body,/item4DestinationParity\(uniqueItems, committedRows/);
});
