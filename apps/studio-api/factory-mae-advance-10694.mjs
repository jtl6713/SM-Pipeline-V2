// Owner-authorized, bounded repair of the exact native gallery booking after
// the Factory MAE ordering correction. The normal scheduler is the sole
// planner; the existing profile/output leases and atomic reservation lane own
// the mutation. No new discovery, approvals, publishing calls or media reads.
import {supabaseRest,studioWriteSource,studioSupabaseConfigured} from "./supabase-pipeline-reads.mjs";
import {factorySupabaseNextApprovedSlot} from "./factory-supabase-approval.mjs";
import {factoryBatchLock,factoryBatchUnlock} from "./factory-approval-queue.mjs";
import {withOutputApprovalLock} from "./output-approval-lease.mjs";
import {runAtomicScheduleTransaction} from "./schedule-reservation-transaction.mjs";
import {scheduleReservationLaneEnabled} from "./schedule-reservation-authority.mjs";
import {publicationSeason} from "./seasonal-schedule.mjs";
import {renderingReviewHoldPresent} from "./rendering-review-publication-hold.mjs";

export const MAE_ADVANCE_PROFILE="recpNlNn6U6eq0M9r";
const OUTPUT="recg9sZggvNOGQO54", UUID="7b8504a1-34ab-4f20-8ac3-082bfba046e4";
const PROFILE_UUID="65e9071a-d2fd-4898-88a4-111bf8a3bfb5";
const CONTENT_UUID="3ca60cda-05b6-473c-8e83-6d5b7a66d5c6", CONTENT="recYzY6G9RbazfB8C";
const APPROVAL="8ea1d5b4-d385-42e7-85bf-359b868d744b", APPROVED="2027-01-01T06:17:00.692Z";
const OLD="2027-03-31T09:30:00.000Z", ZONE="America/New_York";
const EXPIRY=Date.parse("2027-01-03T06:17:00Z"), LEAD=35*60000;
const JOB="studio/state/factory-approvals/v2/quality/mae-advance-10694-v1.json";
const RECEIPT="SM_Quality_Factory_MAE_Advance_v1";
const projection="id,airtable_record_id,output_number,content_profile_id,content_item_id,content_item_airtable_id,platform,platform_output_type,studio_output_type,output_title,output_caption,output_status,review_status,publish_status,publish_method,render_status,fb_publish_status,selected_clip_count,image_count,assets_ready_count,image_output_selected,do_not_publish,auto_publish_enabled,publish_retry_eligible,publish_hold_reason,publish_hold_released_at,publish_hold_set_at,publish_next_retry_at,test_run_id,published_at,platform_post_url,platform_publish_response,platform_publish_response_text,scheduled_post_date,studio_scheduled_at,updated_at,error_messages";
const identity="platform_outputs?id=eq."+UUID+"&airtable_record_id=eq."+OUTPUT;
const ms=v=>Date.parse(String(v||""));
const absent=v=>v==null||v===false||["","null","{}","[]"].includes(typeof v==="object"?JSON.stringify(v):String(v).trim());
const ordered=v=>Array.isArray(v)?v.map(ordered):v&&typeof v==="object"
  ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,ordered(v[k])])):v;
const same=(a,b)=>JSON.stringify(ordered(a))===JSON.stringify(ordered(b));
const approval=r=>r?.error_messages?.SM_Factory_Supabase_Approval_Receipt;
const repair=r=>r?.error_messages?.SM_Quality_Native_Gallery_Count_Reconciliation_v1;

export function maeAdvance10694Eligible(r, expected=OLD) {
  const a=approval(r),g=repair(r),b=r?.error_messages;
  return !!r && r.id===UUID && r.airtable_record_id===OUTPUT && r.output_number===10694 &&
    r.content_profile_id===PROFILE_UUID && r.content_item_id===CONTENT_UUID && r.content_item_airtable_id===CONTENT &&
    r.platform==="Facebook" && r.platform_output_type==="Facebook Photo Set" && r.studio_output_type==="Multi-Image Post" &&
    r.output_status==="Approved for Publishing" && r.review_status==="Approved" && r.publish_status==="Ready to Schedule" &&
    r.publish_method==="Automated" && r.render_status==="Native Photo Route" && r.fb_publish_status==="Ready for Assets" &&
    r.selected_clip_count===9 && r.image_count===9 && r.assets_ready_count===9 && r.image_output_selected===true &&
    r.do_not_publish===false && r.auto_publish_enabled===true && r.publish_retry_eligible===false &&
    [r.publish_hold_reason,r.publish_hold_set_at,r.publish_next_retry_at,r.test_run_id,r.published_at,r.platform_post_url,
      r.platform_publish_response,r.platform_publish_response_text].every(absent) &&
    ms(r.publish_hold_released_at)<=ms(APPROVED) && ms(r.scheduled_post_date)===ms(expected) && ms(r.studio_scheduled_at)===ms(expected) &&
    !!b && typeof b==="object" && !Array.isArray(b) && !publicationSeason(r) &&
    !renderingReviewHoldPresent(k=>b[k]) &&
    ["Studio_Publish_Dispatch_At","Studio_Publish_Dispatch_Note","Publish_Started_At","Last_Publish_Attempt_At","Publish_Locked_By","Publish_Locked_At",
      "Platform_Post_ID","Platform_Media_ID","FB_Photo_ID","FB_Post_ID","FB_Video_ID","FB_Photo_Response_JSON","Platform_Publish_Response",
      "Platform_Publish_Response_JSON","Manual_Published_URL"].every(k=>absent(b[k])) &&
    ["Studio_Publish_Dispatch_Count","Publish_Attempt_Count"].every(k=>Number(b[k]||0)===0) &&
    a?.authority==="supabase" && a.actor_provenance==="authenticated_factory_submission" && a.request_id===APPROVAL &&
    a.output_record_id===OUTPUT && a.profile_record_id===MAE_ADVANCE_PROFILE && a.output_number===10694 &&
    a.approved_at===APPROVED && a.scheduled===true && a.published===false && ms(a.scheduled_for)===ms(OLD) &&
    a.scheduled_timezone===ZONE && !a.key_date &&
    g?.request_id===APPROVAL && g.output_record_id===OUTPUT && g.verified_slide_count===9 && g.authority==="verified_final_gallery";
}

export async function advanceFactoryMae10694(env,{now=Date.now,rest=(q,o)=>supabaseRest(env,q,o),
  transaction=runAtomicScheduleTransaction,planSlot=factorySupabaseNextApprovedSlot,
  lockProfile=factoryBatchLock,unlockProfile=factoryBatchUnlock,lockOutput=withOutputApprovalLock}={}) {
  const bucket=env?.STUDIO_MEDIA;
  if (now()>=EXPIRY || !bucket?.get || !bucket?.put || studioWriteSource(env)!=="supabase" ||
    !studioSupabaseConfigured(env) || !scheduleReservationLaneEnabled(env,MAE_ADVANCE_PROFILE,"Facebook")) return "inactive";
  if (await bucket.get(JOB)) return "settled";
  const owner=crypto.randomUUID();
  if (!await lockProfile(bucket,MAE_ADVANCE_PROFILE,owner,now())) return "busy";
  try {
    return await lockOutput(bucket,OUTPUT,async()=>{
      // Claim once before any DB work. Ambiguous execution is retained for
      // independent reconciliation, not replayed. On expiry no R2 or SQL reads.
      const claim=await bucket.put(JOB,JSON.stringify({state:"claimed",output_number:10694,at:new Date(now()).toISOString()}),
        {onlyIf:new Headers({"If-None-Match":"*"})});
      if(!claim)return "settled";
      const read=async()=>{
        const rows=await rest(identity+"&select="+projection+"&limit=2");
        if(!Array.isArray(rows)||rows.length!==1)throw Error("exact gallery identity unavailable");
        return rows[0];
      };
      try {
        const result=await transaction(env,{content_profile_id:MAE_ADVANCE_PROFILE,platform:"Facebook",
          output_type:"Facebook Photo Set",platform_output_record_id:OUTPUT,content_item_id:CONTENT,
          operation_id:"quality-mae-10694-v1"},{
          legacy:async()=>{throw Error("atomic reservation lane required");},
          plan:async({occupied_reservations=[]})=>{
            const row=await read();
            if(!maeAdvance10694Eligible(row)||ms(row.updated_at)!==ms(APPROVED)||row.error_messages[RECEIPT])
              throw Error("original approval, readiness or schedule changed");
            const slot=await planSlot(env,{row,profileId:MAE_ADVANCE_PROFILE,profileUuid:PROFILE_UUID,profileTimeZone:ZONE},undefined,
              {durableOccupiedMs:occupied_reservations.map(r=>ms(r.scheduled_iso)),leadMs:LEAD,includePreviousGap:true});
            if(!slot.iso||ms(slot.iso)>=ms(OLD)||ms(slot.iso)<=now()+30*60000)throw Error("no safely earlier booking");
            return {action:"move",selectedIso:slot.iso,previousIso:OLD,row};
          },
          write:async(plan,{signal,token})=>{
            if(ms(plan.selectedIso)<=now()+30*60000)throw Error("booking no longer has sufficient lead");
            const proof={request_id:APPROVAL,original_scheduled_for:OLD,scheduled_for:plan.selectedIso,
              reservation_id:token.reservation_id,fencing_generation:token.fencing_generation,
              authority:"quality_atomic_mae_advance",at:new Date(now()).toISOString()};
            const q=identity+"&content_profile_id=eq."+PROFILE_UUID+
              "&updated_at=eq."+encodeURIComponent(plan.row.updated_at)+"&scheduled_post_date=eq."+encodeURIComponent(plan.row.scheduled_post_date)+
              "&studio_scheduled_at=eq."+encodeURIComponent(plan.row.studio_scheduled_at)+"&do_not_publish=eq.false&auto_publish_enabled=eq.true"+
              "&publish_status=eq."+encodeURIComponent("Ready to Schedule")+"&published_at=is.null&test_run_id=is.null&select=id";
            const updated=await rest(q,{method:"PATCH",signal,headers:{Prefer:"return=representation"},body:{
              scheduled_post_date:plan.selectedIso,studio_scheduled_at:plan.selectedIso,updated_at:proof.at,
              error_messages:{...plan.row.error_messages,[RECEIPT]:proof}
            }});
            if(!Array.isArray(updated)||updated.length!==1||updated[0].id!==UUID)throw Error("exact schedule CAS not confirmed");
            return proof;
          },
          verify:async(proof,plan)=>{
            const stored=await read();
            if(!maeAdvance10694Eligible(stored,plan.selectedIso)||!same(stored.error_messages[RECEIPT],proof)||
               !same(approval(stored),approval(plan.row))||!same(repair(stored),repair(plan.row)))
              throw Error("schedule or original approval readback not confirmed");
            return new Date(ms(stored.scheduled_post_date)).toISOString();
          },
        });
        if(!result.atomic_schedule||!result.value)throw Error("atomic commit receipt unavailable");
        await bucket.put(JOB,JSON.stringify({state:"committed",output_number:10694,...result.value}));
        console.log("Factory Quality earlier MAE booking committed",10694,result.value.scheduled_for);
        return "committed";
      }catch(error){
        await bucket.put(JOB,JSON.stringify({state:"needs_reconciliation",output_number:10694,
          at:new Date(now()).toISOString(),phase:error?.schedule_reservation_phase||"unknown",
          reason:String(error?.message||error).slice(0,180)}));
        console.warn("Factory Quality earlier MAE booking retained",10694,String(error?.message||error).slice(0,140));
        return "retained";
      }
    });
  }finally{await unlockProfile(bucket,MAE_ADVANCE_PROFILE,owner);}
}
