import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  assessProductionFactoryHandoff,
  scanRecentProductionFactoryHandoffs,
} from "./quality-factory-handoff.mjs";
import { runQualityFactoryHandoffCron } from "./quality-factory-handoff-cron.mjs";

const CONTENT = "aa6d6508-deed-41a9-b4c2-c507e690739d";
const PROFILE = "65e9071a-d2fd-4898-88a4-111bf8a3bfb5";
const DESTINATIONS = [
  ["Facebook","Reel"],["Facebook","Story"],["Instagram","Reel"],
  ["Instagram","Story"],["TikTok","Video Draft"],["YouTube","Short"],
];
const request = () => ({
  airtable_record_id:"recNXztDjIg1gk5xc",
  promoted_content_item_id:CONTENT, request_status:"Submitted",
  production_notes:"origin=autonomous",
  production_job:{
    schema_version:"studio.production-job.1",step:"stamp",
    route:"uploaded:photo_sequence",
    updated_at:"2026-12-12T15:19:37Z",
    detail:"Waiting for complete committed platform destination handoff",
  },
  output_plan:{
    schema_version:"item4.output-plan.1",
    items:DESTINATIONS.map(([platform,output_type])=>({platform,output_type})),
  },
});
const outputs=()=>[["Instagram","Reel"],["TikTok","Video Draft"],["YouTube","Short"]].map(([platform,studio_output_type],i)=>({
  airtable_record_id:"rec"+String(i+1).padStart(14,"0"),
  output_number:[11902,11901,11863][i],
  content_item_id:CONTENT, content_profile_id:PROFILE,
  platform,studio_output_type,output_status:"In Production",
  review_status:"Pending Review",publish_status:"Not Ready",
  render_status:null,do_not_publish:true,
}));

test("the real Miami 6-plan/3-PO parked Submitted job MUST fail Quality at fanout",()=>{
  const report=assessProductionFactoryHandoff({request:request(),outputs:outputs(),
    checkedAt:"2026-12-13T06:00:00Z"});
  assert.equal(report.status,"repair_required");
  assert.equal(report.stage,"fanout");
  assert.equal(report.expected_count,6);
  assert.equal(report.actual_count,3);
  assert.deepEqual(report.findings.map(f=>[f.platform,f.output_type]).sort(),[
    ["Facebook","Reel"],["Facebook","Story"],["Instagram","Story"]].sort());
  assert.ok(report.findings.every(f=>f.reason==="planned_output_missing" &&
    f.automatic_action_authorized===false &&
    /original I3\/I4 partial-fanout continuation/.test(f.existing_worker)));
  assert.equal(report.publishing_authorized,false);
});

test("no-output, partial, and duplicated family are never declared ready for Factory",()=>{
  for(const set of [[],outputs(),[...outputs(),outputs()[0]]]){
    const report=assessProductionFactoryHandoff({
      request:{...request(),request_status:"Promoted",production_job:{step:"done"}},
      outputs:set,
    });
    assert.ok(["repair_required","blocked"].includes(report.status));
    assert.equal(report.stage,"fanout");
    assert.equal(report.publishing_authorized,false);
  }
});

test("unresolved QA searches ordinary autonomous stamp jobs, not only cited-trend library",async()=>{
  const calls=[];
  const report=await scanRecentProductionFactoryHandoffs({
    scope:"unresolved_oldest",limit:8,checkedAt:"2026-12-13T06:00:00Z",
    read:async path=>{
      calls.push(path);
      if(path.startsWith("production_requests?"))return [request()];
      if(path.startsWith("platform_outputs?"))return outputs();
      throw Error("unexpected source; must be native Supabase only");
    },
  });
  assert.equal(calls.length,2);
  assert.match(calls[0],/production_job->>step[.]eq[.]stamp/);
  assert.match(calls[0],/production_job->>route[.]eq[.]uploaded%3Aphoto_sequence/);
  assert.doesNotMatch(calls[0],/production_notes[.]like/);
  assert.match(calls[0],/limit=8/);
  assert.equal(report.incomplete_count,1);
  assert.equal(report.reports[0].expected_count,6);
  assert.equal(report.reports[0].actual_count,3);
  assert.equal(report.findings.length,3);
});

test("unresolved Quality cron scans eight requests per tick without retry or publishing",async()=>{
  const calls=[];
  const receipt=await runQualityFactoryHandoffCron({
    minute:7,read:async path=>{
      calls.push(path);return [];
    },
  });
  assert.equal(calls.length,1);
  assert.match(calls[0],/limit=8/);
  assert.equal(receipt.publish_actions,0);
  assert.equal(receipt.schedule_actions,0);
  assert.equal(receipt.approval_actions,0);
});

test("durable database guard blocks request promotion and Factory stage independently",()=>{
  const sql=readFileSync(new URL("./migrations/20261213_quality_complete_fanout_lifecycle_gate.sql",
    import.meta.url),"utf8");
  for(const critical of [
    "studio_quality_committed_fanout_20261213",
    "studio_guard_fanout_promotion_20261213",
    "studio_guard_fanout_factory_20261213",
    "BEFORE UPDATE OF request_status, production_job ON public.production_requests",
    "BEFORE INSERT OR UPDATE OF output_status ON public.platform_outputs",
    "CREATE OR REPLACE FUNCTION", "SECURITY INVOKER",
    "public.production_request_outputs","public.platform_outputs",
    "production_request_id=p_request_id", "expected_count=pro_count",
    "expected_count=po_count","expected_count=po_distinct",
    "expected_count=matching_count","expected_count=live_output_count",
    "NEW.output_status NOT IN ('Ready for Review','Approved for Publishing')",
    "QUALITY_FANOUT_INCOMPLETE",
  ]) assert.ok(sql.includes(critical),critical+" is a mandatory invariant");
  assert.match(sql,/REVOKE ALL ON FUNCTION/);
  assert.doesNotMatch(sql,/SECURITY DEFINER|DO_NOT_PUBLISH\s*=\s*false|publish_status\s*=\s*'Published'/i);
});
