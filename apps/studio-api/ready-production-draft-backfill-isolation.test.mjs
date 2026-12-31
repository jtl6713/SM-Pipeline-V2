import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("#2574 optional Supabase Draft backfill failure cannot starve Ready R2 claims", async () => {
  const source = await readFile(new URL("./worker-functions-04.mjs", import.meta.url), "utf8");
  const start = source.indexOf("async function studioReadyProductionCronResume(");
  const end = source.indexOf("export { studioReadyProductionCronResume };", start);
  assert.ok(start >= 0 && end > start);
  const cron = source.slice(start,end);
  assert.match(cron, /stage = "discovery";/);
  assert.match(cron, /await discoverReadyProductionIdeas\(/);
  assert.match(cron, /stage = "enqueue";/);
  assert.match(cron, /stage = "draft_backfill";/);
  assert.match(cron, /await Promise\.allSettled\(\[/);
  assert.match(cron, /discoverReadyVibeProductionDrafts/);
  assert.match(cron, /discoverAssetReadyProductionDrafts/);
  assert.match(cron, /draftReadErrors\.push\(\{ source, reason \}\)/);
  assert.match(cron, /optional_draft_read_errors: draftReadErrors/);
  assert.match(cron, /stage = "claim"/);
  assert.ok(cron.indexOf("stage = \"claim\"") > cron.indexOf("await Promise.allSettled(["));
  assert.doesNotMatch(cron, /const \[recentVibes, ordinaryDrafts\] = await Promise\.all\(/);
  assert.match(cron, /readyProductionSelectJobs\(jobs\.filter\(job=>!completionReceiptRestricted\(job\)\),/);
  assert.match(cron, /exactCompletion=await exactCompletionCandidate\(/);
  assert.ok(cron.indexOf("prioritizeCompletionCandidate(selected,exactCompletion") < cron.indexOf("stage = \"claim\""));
  assert.match(cron, /generation\?exactCompletion:canonicalReturned\.get\(job\.idea_id\)\|\|null, generation\)/);
  assert.match(cron, /await readyProductionClaim\(/);
  assert.match(cron, /final_approval: "human_only"/);
});


test("automatic library recovery uses canonical claim and full readback before missing-asset deferral", async()=>{
  const source=await readFile(new URL("./worker-functions-04.mjs",import.meta.url),"utf8");
  const delivery=await readFile(new URL("./ready-production-delivery.mjs",import.meta.url),"utf8");
  assert.match(delivery,/listSupabaseReadyAutomaticLibraryDrafts\(env,\{limit\}\)/);
  assert.match(delivery,/const libraryRecovery=autonomousLibraryRecoveryEvidence\(idea,requestRecord\)/);
  assert.match(delivery,/canonical\.length!==1\|\|canonical\[0\]\.id!==requestRecord\.id/);
  const claim=source.slice(source.indexOf("async function processReadyProductionClaim("),source.indexOf("async function studioReadyProductionCronResume("));
  assert.match(claim,/const listenerOwned=Boolean\(requestRecord && ordinaryPhotoReadyDraft/);
  assert.match(claim,/if \(!manualAssetSelection\) \{\s*if\(selectedResume\)\{/);
  const resume=claim.slice(claim.indexOf("if(selectedResume){"),claim.indexOf("}else if(!libraryRecovery && !listenerOwned)"));
  assert.match(resume,/await withIdeaDraftAdmissionLease/);
  assert.match(resume,/await verifyEmptySelectedDraftRequest/);
  assert.match(resume,/await qualifyAutomaticSelection/);
  assert.match(resume,/await assertOwned\(\);\s*await attachItem4LibraryAssetIds/);
  assert.match(claim,/\}else if\(!libraryRecovery && !listenerOwned\)await attachItem4LibraryAssetIds/);
  assert.match(claim,/await finishAutonomousProductionRequest/);
  const autonomous=await readFile(new URL("./worker-functions-06.mjs",import.meta.url),"utf8");
  assert.match(autonomous,/reason==="resume_missing_assets"&&autonomousMasterMediaIds/);
  const start=autonomous.indexOf("  if (harvestThisHour) {");
  const end=autonomous.indexOf("  // Manual / dry-run: one idea.",start);
  assert.ok(start>=0&&end>start);
  const hour=autonomous.slice(start,end);
  assert.ok(hour.indexOf("await resumeAutonomousDrafts")<hour.indexOf("await fillAutonomousScheduledHour"));
});


test("#3094 prepared-library priority requires aged, active, unpromoted ready owned draft",async()=>{
  const {preparedLibraryDraftPriority}=await import("./ready-production-delivery.mjs");
  const now=Date.parse("2026-12-09T05:00:00Z"),idea="recoE881KDJTZeASI";
  const row={id:"rec0JKrFxSGHd1MHu",fields:{Idea_Candidate:[idea],Active:true,Request_Status:"Draft",Studio_Master_Asset_Status:"Ready",Studio_Output_Plan_Status:"Ready",Studio_Variant_Status:"Ready",Studio_Master_Asset_Count:5,Production_Notes:"autonomous_resume=deferred reason=resume_missing_assets",Created_At:"2026-12-08T22:00:00Z"}};
  assert.equal(preparedLibraryDraftPriority(row,idea,now),true);
  for(const patch of [{Active:false},{Request_Status:"Submitted"},{Studio_Variant_Status:"Preparing"},{Promoted_Content_Item:["recExisting"]},{Production_Notes:"operator draft"},{Test_Run_ID:"test"},{Created_At:"2026-12-09T04:45:00Z"},{Idea_Candidate:["recOther"]}]){
    assert.equal(preparedLibraryDraftPriority({...row,fields:{...row.fields,...patch}},idea,now),false,JSON.stringify(patch));
  }
  const src=await readFile(new URL("./worker-functions-04.mjs",import.meta.url),"utf8");
  assert.match(src,/\(verifiedVibeDraft \|\| preparedLibrary\)/);
  assert.match(src,/preparedLibraryIdeaIds: \[\.\.\.new Set\(priorityLibraryIdeaIds\)\]/);
});
