import test from "node:test";
import assert from "node:assert/strict";
import { outageUnattemptedEvidence,planOutageUnattemptedMaeReschedule,OUTAGE_MAE_RECEIPT } from "./outage-mae-rebook.mjs";
import { assessFreshSupabasePublish } from "./approved-publish-flow.mjs";
import { overdueMaeSchedulePatch, overdueMaeSelectorPreflight, runOutageMaeRebookCron } from "./overdue-mae-recovery.mjs";
const nowMs=Date.parse("2026-11-29T01:20:00Z");
const profile="recBBBBBBBBBBBBBB", output="recAAAAAAAAAAAAAA";
const slot="2026-11-27T03:01:00.000Z";
function fixture(){
  const approval={authority:"supabase",scheduled:true,published:false,output_record_id:output,profile_record_id:profile,output_number:9,request_id:"req-original",approved_at:"2026-11-26T13:25:01.745Z",scheduled_for:slot,actor_provenance:"authenticated_factory_submission",approval_actor_record_id:"recCCCCCCCCCCCCCC"};
  const row={id:"uuid",airtable_record_id:output,output_number:9,content_item_id:"content",content_profile_id:"profile",updated_at:"2026-11-28T11:00:00Z",platform:"YouTube",platform_output_type:"YouTube Short",render_status:"Rendered",final_file_url:"https://media.example/video.mp4",publish_method:"Automated",do_not_publish:false,auto_publish_enabled:true,review_status:"Approved",output_status:"Approved for Publishing",publish_status:"Ready to Schedule",scheduled_post_date:slot,studio_scheduled_at:slot,youtube_scheduled_publish_at:slot,output_caption:"approved caption",error_messages:{SM_Factory_Supabase_Approval_Receipt:approval}};
  const record={id:output,fields:{Platform:row.platform,Platform_Output_Type:row.platform_output_type,Content_Profile:[profile],Output_Status:row.output_status,Review_Status:row.review_status,Publish_Status:row.publish_status,Auto_Publish_Enabled:true,Do_Not_Publish:false,Scheduled_Post_Date:slot,Studio_Scheduled_At:slot,Final_File_URL:row.final_file_url,Output_Caption:row.output_caption,...row.error_messages}};
  return {row,record,profileId:profile,profileTimeZone:"America/Chicago"};
}
const context={nowMs,timeZone:"America/Chicago",horizonDays:30,laneOccupiedMs:[],platformOccupiedMs:[],occupancyComplete:true};
test("exact original approved missed video plans future MAE without changing original receipt",()=>{
  const entry=fixture(),before=structuredClone(entry);
  const plan=planOutageUnattemptedMaeReschedule(entry,context);
  assert.equal(plan.ok,true,plan.reason);
  assert.ok(Date.parse(plan.scheduled_for)>nowMs);
  assert.deepEqual(entry,before);
  const pending=overdueMaeSchedulePatch(entry.row,plan,"pending_commit",nowMs,OUTAGE_MAE_RECEIPT);
  assert.equal(pending.error_messages[OUTAGE_MAE_RECEIPT].state,"pending_commit");
  assert.deepEqual(pending.error_messages.SM_Factory_Supabase_Approval_Receipt,before.row.error_messages.SM_Factory_Supabase_Approval_Receipt);
  assert.equal(pending.youtube_scheduled_publish_at,plan.scheduled_for);
  const futureRecord={id:output,fields:{...entry.record.fields,Scheduled_Post_Date:plan.scheduled_for,Studio_Scheduled_At:plan.scheduled_for,[OUTAGE_MAE_RECEIPT]:pending.error_messages[OUTAGE_MAE_RECEIPT]}};
  assert.equal(assessFreshSupabasePublish(futureRecord,{nowMs:Date.parse(plan.scheduled_for)}).reason,"outage_mae_commit_unverified");
  futureRecord.fields[OUTAGE_MAE_RECEIPT].state="committed";
  assert.equal(assessFreshSupabasePublish(futureRecord,{nowMs:Date.parse(plan.scheduled_for)}).eligible,true);
  futureRecord.fields.Studio_Scheduled_At=slot;
  assert.equal(assessFreshSupabasePublish(futureRecord,{nowMs:Date.parse(plan.scheduled_for)}).reason,"outage_mae_commit_unverified");
});
test("reject held, attempted, mismatched, stale and incomplete candidates",()=>{
  const mutations=[
    e=>e.row.do_not_publish=true,e=>e.row.auto_publish_enabled=false,e=>e.row.render_status="Blocked",
    e=>e.row.studio_scheduled_at="2026-11-28T03:01:00Z",e=>e.row.final_file_url="",
    e=>e.row.error_messages.Publish_Locked_At="2026-11-26T09:00:00Z",
    e=>e.row.error_messages.Studio_Publish_Dispatch_Count=1,
    e=>e.row.error_messages.SM_Factory_Supabase_Approval_Receipt.actor_provenance="legacy_batch_actor_not_captured",
    e=>e.row.error_messages.SM_Factory_Supabase_Approval_Receipt.profile_record_id="recDDDDDDDDDDDDDD",
    e=>e.row.error_messages.SM_Factory_Supabase_Approval_Receipt.scheduled_for="2026-11-27T04:01:00Z",
    e=>e.row.error_messages.Studio_Render_Review_Hold_Active=true,
    e=>e.row.error_messages[OUTAGE_MAE_RECEIPT]={state:"pending_commit"},
    e=>e.row.platform_output_type="YouTube Photo",e=>e.record.fields.Platform_Post_ID="123456789",
    e=>e.row.published_at="2026-11-27T03:01:00Z"
  ];
  for(const mutate of mutations){const e=fixture();mutate(e);assert.equal(outageUnattemptedEvidence(e,nowMs).ok,false);}
  assert.equal(planOutageUnattemptedMaeReschedule(fixture(),{...context,occupancyComplete:false}).ok,false);
});


test("oversized full CAS is blocked before reservation and pending receipt cannot exceed bound",()=>{
 const small=fixture();small.row.id="uuid-small";
 assert.equal(overdueMaeSelectorPreflight(small.row).ok,true);
 const big=structuredClone(small);big.row.error_messages.large="!".repeat(18000);
 assert.equal(overdueMaeSelectorPreflight(big.row).reason,"overdue_mae_exact_selector_too_large");
 const plan=planOutageUnattemptedMaeReschedule(small,context);
 assert.equal(overdueMaeSelectorPreflight(small.row,plan,nowMs).ok,true);
});
test("cron skips oversized first candidate and does not spend tick on it",async()=>{
 const first=fixture(),second=fixture();first.row.error_messages.large="x".repeat(18000);
 const secondId="recEEEEEEEEEEEEEE";second.row.airtable_record_id=second.record.id=secondId;
 second.row.error_messages.SM_Factory_Supabase_Approval_Receipt.output_record_id=secondId;
 second.record.fields.SM_Factory_Supabase_Approval_Receipt.output_record_id=secondId;
 const store=new Map(),seen=[];
 const env={STUDIO_MEDIA:{get:async k=>store.has(k)?{text:async()=>store.get(k)}:null,put:async(k,v)=>{if(store.has(k))return null;store.set(k,v);return {key:k}}}};
 const result=await runOutageMaeRebookCron(env,{horizonDays:30,now:()=>nowMs,sourceOk:()=>true,rest:async()=>[first,second].map(e=>({airtable_record_id:e.record.id})),read:async()=>new Map([[first.record.id,first],[secondId,second]]),recover:async(id)=>{seen.push(id);return {rescheduled:true,scheduled_for:"2026-11-30T12:00:00Z"}}});
 assert.equal(result.status,"rescheduled");assert.deepEqual(seen,[secondId]);
});
