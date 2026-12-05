// Existing global MAE tick owns this exact non-publishing repair transaction.
import { REVIEWED_REPAIR_ID as ID,REVIEWED_REPAIR_PROFILE as PROFILE,REVIEWED_REPAIR_KEY as KEY,
  REVIEWED_REPAIR_SHA as SHA,ORIGINAL_REPAIR_SLOT,reviewedRepairEvidence,reviewedRepairLedgerReceipt } from "./reviewed-repair-mae-policy.mjs";
import { factorySupabaseReservationRows } from "./factory-supabase-approval.mjs";
import { factoryBatchLock,factoryBatchUnlock } from "./factory-approval-queue.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { runAtomicScheduleTransaction } from "./schedule-reservation-transaction.mjs";
import { scheduleReservationLaneEnabled,readScheduleReservationLane } from "./schedule-reservation-authority.mjs";
import { supabaseRest } from "./supabase-pipeline-reads.mjs";
import { maeScheduleNextSlot,maeScheduleLaneKey,MAE_SCHEDULE_GAP_MS } from "./mae-schedule.mjs";
const ms=v=>Date.parse(String(v??""));
const hold="Music duration not verified; repair before rendering.";
const skip=reason=>({status:"deferred",output:11195,reason});
const sameTime=(a,b)=>Number.isFinite(ms(a))&&ms(a)===ms(b);
export function reviewedRepairEntry(entry){
  const r=entry?.row,g=reviewedRepairEvidence(entry?.record);
  if(!g.ok)return g;
  if(r?.output_number!==11195||r.id!=="579c89fc-e7a1-4c63-91d5-6e3d6f3757b6"||
    entry.profileId!==PROFILE||entry.profileUuid!=="3d0d5221-9e53-4513-972c-67b70963a97d"||
    entry.profileTimeZone!=="America/Chicago"||r.content_item_id!=="f90567ef-afa0-46d3-9aba-65b99d4170ca"||
    !r.content_item_airtable_id||!r.updated_at||r.publish_hold_reason!==hold||r.auto_publish_enabled!==false||
    r.publish_status!=="Ready to Schedule"||r.render_total_frames!==900||
    r.published_at||r.platform_post_url||r.platform_publish_response||r.publish_asset_url)
      return {ok:false,reason:"reviewed_repair_canonical_state_changed"};
  return g;
}
export async function recoverReviewedRepairMae(env,{horizonDays,now=Date.now}={},deps={}){
  const bucket=env.STUDIO_MEDIA,rest=deps.rest||((q,o)=>supabaseRest(env,q,o));
  const read=deps.read|| (async()=> (await factorySupabaseReservationRows(env,[ID])).get(ID));
  const readLane=deps.readLane||(()=>readScheduleReservationLane(env,{content_profile_id:PROFILE,platform:"Instagram"}));
  const claim=deps.claim||((owner)=>factoryBatchLock(bucket,PROFILE,owner,now()));
  const release=deps.release||((owner)=>factoryBatchUnlock(bucket,PROFILE,owner));
  const lock=deps.lock|| (fn=>withOutputApprovalLock(bucket,ID,fn,{owner:"reviewed-repair-"+crypto.randomUUID()}));
  const fence=deps.fence||(()=>bucket.get("studio/state/initial-publish-fence/v1/"+ID+".json"));
  const atomic=deps.atomic||((args,callbacks)=>runAtomicScheduleTransaction(env,args,callbacks,{maxWaitMs:2000}));
  if(!Number.isInteger(horizonDays)||horizonDays<1||horizonDays>90||
     !(deps.enabled?deps.enabled():scheduleReservationLaneEnabled(env,PROFILE,"Instagram")))
    return skip("reviewed_repair_atomic_lane_unavailable");
  const owner="reviewed-repair-"+crypto.randomUUID();
  if(!await claim(owner))return skip("reviewed_repair_profile_busy");
  const cas=async(entry,phase,receipt,signal)=>{
    const rows=await rest("rpc/studio_3096_reviewed_repair_mae_cas",{method:"POST",signal,
      body:{p_expected_updated_at:entry.row.updated_at,p_expected_bag:entry.row.error_messages,p_phase:phase,p_receipt:receipt},
      headers:{Prefer:"return=representation"}});
    if(!Array.isArray(rows)||rows.length!==1||rows[0].id!==entry.row.id)
      throw Error("reviewed_repair_cas_not_verified");
  };
  try{return await lock(async()=>{
    let entry=await read(),g=reviewedRepairEntry(entry);
    if(!g.ok)return skip(g.reason);
    if(await fence())return skip("reviewed_repair_provider_fence_present");
    const finish=async()=>{
      const latest=await read(),state=reviewedRepairEntry(latest);
      if(!state.ok||state.state!=="pending_commit"||await fence())
        return skip("reviewed_repair_pending_state_changed");
      const receipt=reviewedRepairLedgerReceipt(latest,await readLane(),state.receipt);
      if(!receipt||ms(receipt.scheduled_for)<=now()+120000)
        return skip("reviewed_repair_durable_commit_unverified");
      await cas(latest,"finalize",receipt);
      const v=await read(),proof=reviewedRepairEvidence(v?.record,{committed:true});
      if(!proof.ok||v.row.publish_hold_reason||v.row.auto_publish_enabled!==true||
         !reviewedRepairLedgerReceipt(v,await readLane(),proof.receipt)||await fence())
        throw Error("reviewed_repair_final_readback_unverified");
      return {status:"rescheduled",output:11195,rescheduled:true,scheduled_for:proof.receipt.scheduled_for,committed_count:1};
    };
    // Resume only by exact committed ledger readback, never replay a pending write.
    if(g.state==="pending_commit")return finish();
    const original=entry.row;
    let pendingReceipt;
    const result=await atomic({content_profile_id:PROFILE,platform:"Instagram",output_type:"Instagram Reel",
      platform_output_record_id:ID,content_item_id:original.content_item_airtable_id,
      owner_operation_id:"reviewed-repair-3096:"+ID+":"+SHA},{
      legacy:async()=>{throw Error("reviewed_repair_atomic_required");},
      plan:async({token,occupied_reservations=[]})=>{
        entry=await read();g=reviewedRepairEntry(entry);
        if(!g.ok||g.state!=="bound"||entry.row.updated_at!==original.updated_at||await fence())
          throw Error("reviewed_repair_original_changed");
        const at=now(),occupied=[],lane=[],key=maeScheduleLaneKey("Instagram","Instagram Reel");
        let complete=false;
        for(let offset=0;offset<3000;offset+=500){
          const rows=await rest("platform_outputs?content_profile_id=eq."+encodeURIComponent(entry.profileUuid)+
            "&platform=eq.Instagram&scheduled_post_date=gte."+encodeURIComponent(new Date(at-MAE_SCHEDULE_GAP_MS).toISOString())+
            "&scheduled_post_date=lt."+encodeURIComponent(new Date(at+(horizonDays+2)*86400000).toISOString())+
            "&select=airtable_record_id,platform_output_type,scheduled_post_date&order=scheduled_post_date.asc,airtable_record_id.asc&limit=500&offset="+offset);
          if(!Array.isArray(rows)||rows.length>500)throw Error("reviewed_repair_occupancy_unverified");
          for(const other of rows){if(other.airtable_record_id===ID)continue;const t=ms(other.scheduled_post_date);
            if(!Number.isFinite(t))throw Error("reviewed_repair_bad_occupancy");
            occupied.push(t);if(maeScheduleLaneKey("Instagram",other.platform_output_type)===key)lane.push(t);}
          if(rows.length<500){complete=true;break;}
        }
        if(!complete||!Array.isArray(occupied_reservations))throw Error("reviewed_repair_occupancy_incomplete");
        for(const other of occupied_reservations){if(other.platform_output_record_id===ID)continue;const t=ms(other.scheduled_iso);
          if(!Number.isFinite(t))throw Error("reviewed_repair_bad_ledger_occupancy");
          occupied.push(t);if(maeScheduleLaneKey("Instagram",other.output_type)===key)lane.push(t);}
        const pick=maeScheduleNextSlot({timeZone:entry.profileTimeZone,now:new Date(at),horizonDays,laneOccupiedMs:lane,platformOccupiedMs:occupied});
        if(!pick.ok||!(ms(pick.iso)>at+600000)||!token?.reservation_id||!Number.isSafeInteger(token.fencing_generation))
          throw Error("reviewed_repair_no_verified_slot");
        pendingReceipt={version:"3096-reviewed-repair-mae-v1",state:"pending_commit",output_record_id:ID,
          profile_record_id:PROFILE,candidate_sha256:SHA,original_scheduled_at:ORIGINAL_REPAIR_SLOT,
          planned_at:new Date(at).toISOString(),scheduled_for:pick.iso,time_zone:entry.profileTimeZone,
          reservation_id:token.reservation_id,fencing_generation:token.fencing_generation};
        return {action:"move",previousIso:original.scheduled_post_date,selectedIso:pick.iso};
      },
      write:async(_plan,{signal})=>{
        if(await fence())throw Error("reviewed_repair_provider_fence_appeared");
        await cas(entry,"reserve",pendingReceipt,signal);
        return true;
      },
      verify:async()=>{
        const v=await read(),s=reviewedRepairEntry(v);
        if(!s.ok||s.state!=="pending_commit"||s.receipt.reservation_id!==pendingReceipt.reservation_id||
           s.receipt.fencing_generation!==pendingReceipt.fencing_generation||!sameTime(v.row.scheduled_post_date,pendingReceipt.scheduled_for)||
           await fence())throw Error("reviewed_repair_pending_readback_unverified");
        return v.row.scheduled_post_date;
      }
    });
    if(!result?.atomic_schedule||(!result.commit&&!result.already_committed))
      throw Error("reviewed_repair_atomic_commit_unverified");
    return finish();
  });}finally{await release(owner);}
}
