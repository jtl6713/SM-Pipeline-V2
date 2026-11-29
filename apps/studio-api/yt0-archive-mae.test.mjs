import test from "node:test";
import assert from "node:assert/strict";
import {YT0_ARCHIVE_ROWS} from "./yt0-archive-mae-manifest.mjs";
import {YT0_ARCHIVE_EVIDENCE,yt0ArchiveMarker,yt0ArchiveRecordEvidence,yt0ArchivePackage} from "./yt0-archive-mae.mjs";
import {assessFreshSupabasePublish,planAuditedEarlyHoldMaeReschedule} from "./approved-publish-flow.mjs";
import {freshVideoRecordGate} from "./staged-fresh-video-policy.mjs";
import {overdueMaeSchedulePatch} from "./overdue-mae-recovery.mjs";
const now=Date.parse("2026-11-29T17:00:00Z");
function fixture(x){
  return {id:x.rid,fields:{Output_ID:x.n,Content_Profile:[x.profile],Content_Item:[x.item],Platform:"YouTube",Platform_Output_Type:"YouTube Short",
    Output_Status:"Approved for Publishing",Review_Status:"Approved",Render_Status:"Rendered",Publish_Method:"Automated",
    Publish_Status:"Ready to Schedule",Do_Not_Publish:false,Auto_Publish_Enabled:true,Output_Title:x.title,Output_Caption:x.caption,
    Final_File_URL:x.final,Publish_Asset_URL:x.media,Studio_Preview_URL:x.media,Asset_Set_Revision:x.revision,
    YouTube_Stage:"YT1",YouTube_Package_Status:"Ready",YouTube_Upload_Status:"Ready",Review_Decision_At:x.approval,
    Publish_Started_At:x.prep,Last_Publish_Attempt_At:x.prep,Studio_Publish_Dispatch_At:x.dispatch,Studio_Publish_Dispatch_Count:1,
    Scheduled_Post_Date:x.slot,Studio_Scheduled_At:x.secondary,YouTube_Scheduled_Publish_At:x.yt_slot,[YT0_ARCHIVE_EVIDENCE]:yt0ArchiveMarker(x)}};
}
const ctx={nowMs:now,timeZone:"America/Chicago",horizonDays:90,laneOccupiedMs:[],platformOccupiedMs:[],occupancyComplete:true};
function committed(x,r,plan,state="committed"){
  return {id:r.id,fields:{...r.fields,...x.pkg,Scheduled_Post_Date:plan.scheduled_for,Studio_Scheduled_At:plan.scheduled_for,
    YouTube_Scheduled_Publish_At:plan.scheduled_for,Studio_Overdue_MAE_Recovery_Receipt:{...plan.receipt,state}}};
}
test("all 91 exact proofs plan only future normal MAE and require committed due-time receipt",()=>{
  assert.equal(YT0_ARCHIVE_ROWS.length,91);
  assert.equal(new Set(YT0_ARCHIVE_ROWS.map(x=>x.rid)).size,91);
  for(const x of YT0_ARCHIVE_ROWS){
    const r=fixture(x);
    assert.equal(yt0ArchiveRecordEvidence(r,now,{planning:true}).ok,true,String(x.n));
    assert.equal(assessFreshSupabasePublish(r,{nowMs:now}).eligible,false);
    const p=planAuditedEarlyHoldMaeReschedule(r,ctx);
    assert.equal(p.ok,true,JSON.stringify([x.n,p]));
    assert.equal(p.receipt.preparation_kind,"yt0");
    const due=Date.parse(p.scheduled_for);
    assert.ok(due>now);
    const pending=committed(x,r,p,"pending_commit");
    assert.equal(assessFreshSupabasePublish(pending,{nowMs:due}).eligible,false);
    const c=committed(x,r,p);
    assert.equal(assessFreshSupabasePublish(c,{nowMs:due-1}).eligible,false);
    assert.equal(assessFreshSupabasePublish(c,{nowMs:due}).reason,"audited_yt0_preparation_first_publish");
    assert.equal(freshVideoRecordGate(c,due).auditedYt0,true);
    assert.equal(freshVideoRecordGate(c,due+300000).ok,false);
    const row={airtable_record_id:x.rid,platform:"YouTube",error_messages:{[YT0_ARCHIVE_EVIDENCE]:yt0ArchiveMarker(x),Studio_Publish_Dispatch_Count:1,Last_Publish_Attempt_At:x.prep}};
    const patch=overdueMaeSchedulePatch(row,p,"pending_commit",now);
    assert.equal(patch.error_messages.YouTube_Idempotency_Key,x.pkg.YouTube_Idempotency_Key);
    assert.equal(patch.error_messages.Publish_Attempt_Count,x.pkg.Publish_Attempt_Count);
    assert.equal(patch.error_messages.Studio_Publish_Dispatch_Count,1);
    assert.equal(patch.error_messages.Last_Publish_Attempt_At,x.prep);
    assert.equal(patch.youtube_scheduled_publish_at,p.scheduled_for);
  }
});
test("no proof, unknown output, mutated owner, media, slot, provider identity or package cannot enter",()=>{
  const x=YT0_ARCHIVE_ROWS[0],r=fixture(x),p=planAuditedEarlyHoldMaeReschedule(r,ctx),due=Date.parse(p.scheduled_for);
  for(const [k,v] of [[YT0_ARCHIVE_EVIDENCE,null],["Content_Profile",["rec00000000000000"]],["Studio_Publish_Dispatch_Count",2],
    ["Publish_Started_At","2026-11-28"],["YouTube_Video_ID","abcdefghijk"],["YouTube_Upload_Job_ID","job"],
    ["Publish_Asset_URL","https://media.chicagoshining.com/changed.mp4"],["Output_Caption","changed"],
    ["YouTube_Idempotency_Key","new-key"],["YouTube_Response_JSON","{}"],["Do_Not_Publish",true],
    ["YouTube_Upload_Started_At","2026-10-19"],["Publish_Error_Message","failed"]]){
    const changed={id:r.id,fields:{...r.fields,[k]:v}};
    assert.equal(planAuditedEarlyHoldMaeReschedule(changed,ctx).ok,false,k);
    const c=committed(x,r,p);c.fields[k]=v;
    assert.equal(assessFreshSupabasePublish(c,{nowMs:due}).eligible,false,k);
  }
  assert.equal(planAuditedEarlyHoldMaeReschedule({...r,id:"rec00000000000000"},ctx).ok,false);
  const c=committed(x,r,p);c.fields.YouTube_Scheduled_Publish_At=x.slot;
  assert.equal(freshVideoRecordGate(c,due).ok,false);
  assert.throws(()=>yt0ArchivePackage({airtable_record_id:x.rid,error_messages:{[YT0_ARCHIVE_EVIDENCE]:yt0ArchiveMarker(x),YouTube_Idempotency_Key:"different"}}));
});

test("documented rebook lineage is required for the six previously moved slots",()=>{const rows=YT0_ARCHIVE_ROWS.filter(x=>x.rebook_event);assert.equal(rows.length,6);for(const x of rows){const r=fixture(x);assert.equal(yt0ArchiveRecordEvidence(r,now,{planning:true}).ok,true);for(const k of ["rebook_event","historical_slot"]){const marker={...r.fields[YT0_ARCHIVE_EVIDENCE]};delete marker[k];assert.equal(yt0ArchiveRecordEvidence({...r,fields:{...r.fields,[YT0_ARCHIVE_EVIDENCE]:marker}},now,{planning:true}).ok,false);}}});
