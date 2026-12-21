/**
 * Exact original Miami six-destination I3/I4 handoff rescue.
 * No new producer, no direct status/PO write and NO provider or scheduling.
 * The existing promotion finalizer owns idempotent creation of the TWO missing
 * Story outputs and mandatory complete canonical readback.
 *
 * #11903 Facebook Reel already existed orphaned; it has now been
 * reconciled to its original PRO. Creating a new Facebook Reel is forbidden.
 */
export const MIAMI_FANOUT_TARGET_20261213=Object.freeze({
  request:"recNXztDjIg1gk5xc",requestUuid:"6fad57bf-8175-4559-b09c-a0c0276f66cd",
  job:"spj-9e217b8990b4",idea:"receNXoOCMqorHc55",
  parent:"rec15O7Lv77v4XmeU",parentUuid:"aa6d6508-deed-41a9-b4c2-c507e690739d",
  profileUuid:"65e9071a-d2fd-4898-88a4-111bf8a3bfb5",
  key:"studio/recovery/miami-3094/recNXztDjIg1gk5xc/six-destination-fanout-v1.json",
});
// Planned PRO MAE slots are legitimate intent, not a provider reservation.
// Original approved slots must match exactly; no schedule is written on PO.
const ORIGINAL_PRO_SCHEDULES=Object.freeze({
  recmXUCqnVM8t8TF1:"2027-01-11T03:15:00.000Z",
  rect6gwBazcmTSwwe:"2027-01-11T03:25:00.000Z",
  rec3a3lbvDf3B7rpe:"2027-01-10T00:23:00.000Z",
  recA0y3iornTysC6D:"2027-01-10T00:33:00.000Z",
  rec7iwoafb65ZFKEz:"2026-12-15T03:01:00.000Z",
  recTZi1CKjAA2C66G:"2027-01-08T08:31:00.000Z",
});
const exactOriginalProSlot=(p,id)=>{
  const ts=Date.parse(String(p?.scheduled_at||""));
  return Number.isFinite(ts)&&new Date(ts).toISOString()===ORIGINAL_PRO_SCHEDULES[id];
};
const DESTINATIONS=[
  ["recmXUCqnVM8t8TF1","Facebook","Reel","recEvRp4kZ3dCW1Hw",11903],
  ["rect6gwBazcmTSwwe","Facebook","Story",null,null],
  ["rec3a3lbvDf3B7rpe","Instagram","Reel","rec5mighzOzTa4hCp",11902],
  ["recA0y3iornTysC6D","Instagram","Story",null,null],
  ["rec7iwoafb65ZFKEz","TikTok","Video Draft","recixlMH5da9OQhB9",11901],
  ["recTZi1CKjAA2C66G","YouTube","Short","recKfGmTOxo1mJt6D",11863],
];
const eq=(a,b)=>a===b;
const unique=rows=>Array.isArray(rows) && new Set(rows).size===rows.length;
const key=(platform,type)=>platform+"::"+type;
const bag=row=>row?.error_messages&&typeof row.error_messages==="object"?row.error_messages:{};
const hasProviderEvidence=row=>{
  const m=bag(row);
  return Boolean(row?.platform_post_url||row?.published_at||row?.platform_publish_response
    ||row?.remotion_job_id||row?.final_file_url||row?.studio_preview_url
    ||row?.scheduled_post_date||row?.studio_scheduled_at||row?.youtube_scheduled_publish_at
    ||m.Platform_Post_ID||m.Publish_Locked_At||m.Publish_Started_At
    ||m.Last_Publish_Attempt_At||m.Studio_Publish_Dispatch_At
    ||Number(m.Publish_Attempt_Count||0)>0||Number(m.Studio_Publish_Dispatch_Count||0)>0);
};
const safelyHeld=row=>row && row.do_not_publish===true && row.auto_publish_enabled===false
  && row.output_status==="In Production" && row.review_status==="Pending Review"
  && row.publish_status==="Not Ready" && !hasProviderEvidence(row)
  && [null,undefined,"","Blocked","Ready for Render"].includes(row.render_status);
const list=rows=>Array.isArray(rows)?rows:[];

export function miamiPartialFanoutReason(scope){
  const t=MIAMI_FANOUT_TARGET_20261213;
  const {request:r,idea:i,parent:c,plans,outputs}=scope||{};
  if (!r||!i||!c||!Array.isArray(plans)||!Array.isArray(outputs))
    return "canonical_scope_unavailable";
  if (r.id!==t.requestUuid||r.airtable_record_id!==t.request
      ||r.request_status!=="Submitted"
      ||r.promoted_content_item_id!==t.parentUuid
      ||r.production_job?.step!=="stamp"||r.production_job?.job_id!==t.job
      ||r.production_job?.route!=="uploaded:photo_sequence"
      ||r.production_job?.detail!=="Waiting for complete committed platform destination handoff"
      ||r.production_job?.schema_version!=="studio.production-job.1"
      ||r.production_notes!=="origin=autonomous"
      ||r.master_asset_status!=="Ready"||r.output_plan_status!=="Ready"
      ||r.variant_status!=="Ready"||r.variant_manifest?.complete!==true
      ||r.output_plan?.schema_version!=="item4.output-plan.1"
      ||r.idea_candidate_id!==i.id||r.test_run_id)
    return "original_request_or_producer_identity_changed";
  const expected=DESTINATIONS.map(d=>key(d[1],d[2]));
  const proposed=list(r.output_plan.items).map(x=>key(x.platform,x.output_type));
  if (proposed.length!==6||!unique(proposed)||!expected.every(x=>proposed.includes(x)))
    return "original_six_destination_plan_changed";
  if (i.airtable_record_id!==t.idea||i.status!=="Promoted"
      ||i.content_profile_id!==t.profileUuid||i.production_mode!=="automatic"
      ||i.production_source!=="idea"
      ||i.payload?.Promoted_Content_Record_ID!==t.parent
      ||JSON.stringify(i.payload?.["Production Requests"])!==JSON.stringify([t.request]))
    return "idea_or_authority_changed";
  if (c.id!==t.parentUuid||c.airtable_record_id!==t.parent
      ||c.production_request_id!==t.requestUuid
      ||c.content_profile_id!==t.profileUuid
      ||JSON.stringify(c.extras?.Production_Request)!==JSON.stringify([t.request]))
    return "parent_owner_or_profile_changed";
  if (plans.length!==6||outputs.length!==4||!unique(plans.map(x=>x.airtable_record_id))
      ||!unique(outputs.map(x=>x.id))
      ||!unique(outputs.map(x=>key(x.platform,x.studio_output_type))))
    return "partial_inventory_changed_or_ambiguous";
  for(const [proId,platform,type,outputId,number] of DESTINATIONS){
    const matches=plans.filter(p=>p.airtable_record_id===proId);
    if(matches.length!==1)return "planned_destination_missing_or_duplicate";
    const p=matches[0];
    if(p.enabled!==true||p.production_request_id!==t.requestUuid
      ||p.platform!==platform||p.output_type!==type||!exactOriginalProSlot(p,proId))
      return "destination_intent_changed";
    const existing=outputs.filter(o=>o.platform===platform&&o.studio_output_type===type);
    if(!outputId){
      // The only two missing Platform Outputs may be created by the original
      // I3/I4 finalizer, never by this recovery module.
      if(existing.length||p.content_item_id||p.platform_output_id)
        return "missing_story_was_already_created_or_relinked";
      continue;
    }
    if(existing.length!==1)return "existing_original_output_missing_or_duplicate";
    const o=existing[0];
    if(o.airtable_record_id!==outputId||o.output_number!==number
        ||o.content_item_id!==t.parentUuid||o.content_profile_id!==t.profileUuid
        ||p.content_item_id!==t.parentUuid||p.platform_output_id!==o.id
        ||JSON.stringify(bag(o).Production_Request_Output)!==JSON.stringify([proId])
        ||!safelyHeld(o))
      return "original_existing_output_changed_or_unheld";
  }
  return null;
}

export function miamiCompleteFanoutReason(scope){
  const t=MIAMI_FANOUT_TARGET_20261213;
  const {request:r,plans,outputs}=scope||{};
  if(r?.airtable_record_id!==t.request||r.id!==t.requestUuid
    ||r.request_status!=="Promoted"
    ||!Array.isArray(plans)||plans.length!==6
    ||!Array.isArray(outputs)||outputs.length!==6)
    return "committed_complete_family_not_observed";
  if(!unique(plans.map(p=>p.platform_output_id))||!unique(outputs.map(o=>o.id))
      ||!unique(outputs.map(o=>key(o.platform,o.studio_output_type))))
    return "committed_family_not_unique";
  for(const [proId,platform,type,oldId,number] of DESTINATIONS){
    const p=plans.find(x=>x.airtable_record_id===proId);
    const o=outputs.find(x=>x.id===p?.platform_output_id);
    if(!p||!o||p.enabled!==true||p.production_request_id!==t.requestUuid
      ||p.content_item_id!==t.parentUuid||o.content_item_id!==t.parentUuid
      ||o.content_profile_id!==t.profileUuid
      ||p.platform!==platform||p.output_type!==type
      ||o.platform!==platform||o.studio_output_type!==type
      ||(oldId&&(o.airtable_record_id!==oldId||o.output_number!==number))
      ||o.do_not_publish!==true||o.auto_publish_enabled!==false
      ||o.published_at||o.platform_post_url||o.platform_publish_response
      ||o.scheduled_post_date||o.studio_scheduled_at||o.youtube_scheduled_publish_at)
      return "committed_family_identity_hold_or_schedule_mismatch";
  }
  return null;
}

/** One R2-first claim; never repeat after an uncertain original I3/I4 write. */
export async function recoverMiamiPartialFanout20261213({
  read,claim,finalize,writeReceipt,clock=()=>new Date()
}={}){
  const source=await read();
  const refusal=miamiPartialFanoutReason(source);
  if(refusal)return {status:"skipped",reason:refusal,publish_actions:0,schedule_actions:0};
  const startedAt=clock().toISOString();
  if(!await claim({request:MIAMI_FANOUT_TARGET_20261213.request,
     job:MIAMI_FANOUT_TARGET_20261213.job,planned:6,linked:4,
     created:4,missing:2,source:"original_i3_i4_only",at:startedAt}))
    return {status:"skipped",reason:"original_recovery_claim_already_exists",publish_actions:0,schedule_actions:0};
  let executionError=null;
  try { await finalize(); } catch (e) { executionError=String(e?.message||e).slice(0,160); }
  let after,reason="canonical_readback_unavailable";
  try {after=await read();reason=miamiCompleteFanoutReason(after)||null;}catch{}
  const result={status:reason?"unverified_no_automatic_repeat":"verified_six_of_six",
    reason:reason||null,execution_error:executionError,
    request:MIAMI_FANOUT_TARGET_20261213.request,
    after:after?.outputs?.length??null,
    linked:after?.plans?.filter(p=>p.platform_output_id).length??null,
    at:clock().toISOString(),publish_actions:0,schedule_actions:0,
    approval_actions:0,holds_released:0,provider_calls:0,
  };
  await writeReceipt(result);
  return result;
}
