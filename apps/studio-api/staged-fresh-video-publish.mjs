import {runScheduledTikTokInventory} from "./scheduled-tiktok-inventory.mjs";
import {readTikTokMilestoneHealth} from "./scheduled-tiktok-health.mjs";
import {historicalTikTokCatchupIds} from "./historical-backlog-mae.mjs";
import {verifyRestoredTikTokPhotoPackage,verifyRestoredTikTokOwner} from "./native-tiktok-restored-guard.mjs";
import {verifyOrdinaryTikTokPhotoPackage,verifyOrdinaryTikTokOwner} from "./ordinary-tiktok-photo-guard.mjs";
// #3159 bounded fresh approved videos across distinct lanes per five-minute budget.
// The normal publisher's outage fence remains in place for all other calls.
import { windowsOutageFreshCutoff } from "./windows-outage-control.mjs";
import {NORMAL_FRESH_GRACE_MS,normalFreshGraceScope} from "./normal-fresh-grace.mjs";
import { freshVideoEntryGate,freshVideoReservationMatches,freshVideoMarker,FRESH_VIDEO_FENCE_PREFIX,freshVideoTickKey,ordinaryTikTokTickKey,FRESH_VIDEO_MAX_PER_TICK,FRESH_VIDEO_CUTOFF,TIKTOK_INBOX_LEAD_MS } from "./staged-fresh-video-policy.mjs";
import { factorySupabaseApprovalRows } from "./factory-supabase-approval.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { supabaseRest,studioWriteSource,studioSupabaseConfigured } from "./supabase-pipeline-reads.mjs";
import { readScheduleReservationLane } from "./schedule-reservation-authority.mjs";
import { pipelineStageBackend } from "./worker-functions-01.mjs";
import { studioPublishDispatchTarget,studioDispatchOutageFreshVideo,studioStampPublishDispatch,studioPublishDispatchNote,verifyStagedFacebookStoryOwner } from "./worker-functions-03.mjs";
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const validId=id=>/^rec[A-Za-z0-9]{14}$/.test(String(id||""));
async function claim(bucket,key,receipt){
  const wrote=await bucket.put(key,JSON.stringify(receipt),{onlyIf:new Headers({"If-None-Match":"*"}),httpMetadata:{contentType:"application/json"}});
  if(!wrote)return false;
  const found=await bucket.get(key);
  return !!found&&same(JSON.parse(await found.text()),receipt);
}
export async function runStagedFreshVideoPublish(env,options={}) {
  if(options.ordinaryOnly===true&&options.read===undefined&&options.rest===undefined&&studioWriteSource(env)==="supabase"&&studioSupabaseConfigured(env)&&env.STUDIO_MEDIA) {
    // Both routes share the output approval lease and first-provider fence.
    // Run existing inventory even when the newly approved lane is empty.
    const ordinary=await runStagedFreshVideoPublishInternal(env,options).catch(()=>({status:"ordinary_admission_unavailable"}));
    const existing=await runScheduledTikTokInventory(env).catch(()=>({status:"existing_schedule_unavailable"}));
    // Read-only QA report once per five-minute boundary, after the normal lanes.
    const at=Date.now();
    const milestones=Math.floor(at/60000)%5===0?await readTikTokMilestoneHealth(q=>supabaseRest(env,q),at).catch(()=>({status:"unavailable"})):undefined;
    return {...ordinary,existing,...(milestones?{milestones}:{})};
  }
  return runStagedFreshVideoPublishInternal(env,options);
}
async function runStagedFreshVideoPublishInternal(env,{ordinaryOnly=false,now=Date.now,rest=(q,o)=>supabaseRest(env,q,o),
  read=async id=>(await factorySupabaseApprovalRows(env,[id])).get(id),
  reservation=entry=>readScheduleReservationLane(env,{content_profile_id:entry.profileId,platform:entry.row.platform}),
  lock=(id,fn)=>withOutputApprovalLock(env.STUDIO_MEDIA,id,fn),
  target=entry=>studioPublishDispatchTarget(entry.record)?.target,
  backend=name=>pipelineStageBackend(env,name).mode==="python",
  owner=(entry,gate)=>gate.ordinaryTiktok||gate.ordinaryPhoto?verifyOrdinaryTikTokOwner(entry,{rest}):gate.photoCount?verifyRestoredTikTokOwner(entry,{rest}):gate.target!=="FB-STORY-GRAPH"||verifyStagedFacebookStoryOwner(env,entry.record),
  photoReady=(entry,gate)=>gate?.ordinaryPhoto?verifyOrdinaryTikTokPhotoPackage(entry,{rest}):verifyRestoredTikTokPhotoPackage(entry,{rest}),
  dispatch=(entry,marker)=>studioDispatchOutageFreshVideo(env,entry,marker),
  stamp=(entry,result)=>studioStampPublishDispatch(env,entry.record,studioPublishDispatchNote(result)),
  sourceOk=()=>studioWriteSource(env)==="supabase"&&studioSupabaseConfigured(env)}={}){
  if((!ordinaryOnly&&env.STUDIO_3159_FRESH_VIDEO_DISABLED==="true")||!sourceOk()||!env.STUDIO_MEDIA)return {status:"unavailable",reason:"canonical_source_required"};
  const at=now();
  if(!Number.isFinite(at)||at<=FRESH_VIDEO_CUTOFF)return {status:"skipped",reason:"cutoff"};
  const bucket=env.STUDIO_MEDIA,slot=Math.floor(at/300000);
  const cutoff=windowsOutageFreshCutoff(FRESH_VIDEO_CUTOFF);
  const from=new Date(Math.max(cutoff,at-300000)).toISOString(),to=new Date(at).toISOString(),inboxTo=new Date(at+TIKTOK_INBOX_LEAD_MS).toISOString();
  const nativeEnabled=env.STUDIO_3096_NATIVE_TIKTOK_RESTORED_ENABLED==="true";
  // Primary slot remains shared with gallery work; supplemental slots may
  // use only a distinct profile/platform. Immutable existing slot owners
  // must be readable before any additional claim. One new dispatch per call.
  const usedLanes=new Set();
  let budgetIndex=0;
  for(;!ordinaryOnly&&budgetIndex<FRESH_VIDEO_MAX_PER_TICK;budgetIndex++){
    const existing=await bucket.get(freshVideoTickKey(slot,budgetIndex));
    if(!existing)break;
    let prior;
    try{prior=JSON.parse(await existing.text());}catch{return {status:"budget_used"};}
    if(prior?.slot!==slot||!validId(prior.id)||typeof prior.stage!=="string")return {status:"budget_used"};
    const owner=await read(prior.id);
    if(owner?.row?.airtable_record_id!==prior.id||!validId(owner.profileId)||!owner.row.platform)
      return {status:"budget_used"};
    usedLanes.add(owner.profileId+"|"+owner.row.platform);
  }
  if(budgetIndex>=FRESH_VIDEO_MAX_PER_TICK)return {status:"budget_used"};
  const tick=ordinaryOnly?null:freshVideoTickKey(slot,budgetIndex);
  const ordinaryQuery="platform_outputs?test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&publish_method=eq.Automated&published_at=is.null&platform=eq.TikTok&platform_output_type=in.(TikTok%20Video,TikTok%20Slideshow)&render_status=in.(Rendered,Native%20Photo%20Route)&scheduled_post_date=gt."+encodeURIComponent(new Date(cutoff).toISOString())+"&scheduled_post_date=lte."+encodeURIComponent(inboxTo)+"&studio_scheduled_at=not.is.null&or=(error_messages->SM_Factory_Supabase_Approval_Receipt->>tiktok_forward_schedule.eq.ordinary-tiktok-v1,error_messages->SM_Factory_Supabase_Approval_Receipt->tiktok_photo_package->>version.eq.ordinary-tiktok-photo-v1)&or=(tiktok_draft_status.is.null,tiktok_draft_status.eq.,tiktok_draft_status.eq.Waiting%20for%20Schedule,tiktok_draft_status.eq.Not%20Selected,tiktok_draft_status.eq.Ready%20for%20Assets)&or=(error_messages->>Studio_Publish_Dispatch_Count.is.null,error_messages->>Studio_Publish_Dispatch_Count.eq.0,error_messages->>Studio_Publish_Dispatch_Count.eq.)&select=airtable_record_id&order=scheduled_post_date.asc,airtable_record_id.asc&limit=80";
  const list=await rest(ordinaryOnly?ordinaryQuery:"platform_outputs?test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&publish_method=eq.Automated&render_status=in.(Rendered,Native%20Photo%20Route)&published_at=is.null&platform_output_type=in.(Facebook%20Reel,Facebook%20Story,Instagram%20Reel,Instagram%20Story,YouTube%20Short,TikTok%20Video,TikTok%20Slideshow)&scheduled_post_date=gt."+encodeURIComponent(from)+""+"&or=(and(platform_output_type.eq.TikTok%20Video,scheduled_post_date.lte."+encodeURIComponent(inboxTo)+"),"+"and(platform_output_type.eq.TikTok%20Slideshow,error_messages->SM_Factory_Supabase_Approval_Receipt->tiktok_photo_package->>version.eq.ordinary-tiktok-photo-v1,scheduled_post_date.lte."+encodeURIComponent(inboxTo)+"),"+(nativeEnabled?"and(platform_output_type.eq.TikTok%20Slideshow,airtable_record_id.in.(recx8BrHMemXATmYc,recorT18VvqOTUFMq,rectmXzJfDC0r4dtn),scheduled_post_date.lte."+encodeURIComponent(inboxTo)+"),":"")+"and(platform_output_type.neq.TikTok%20Video,platform_output_type.neq.TikTok%20Slideshow,scheduled_post_date.lte."+encodeURIComponent(to)+"))"+"&select=airtable_record_id&order=scheduled_post_date.asc,airtable_record_id.asc&limit=20");
  if(!Array.isArray(list)||list.length>(ordinaryOnly?80:20))return {status:"unavailable",reason:"inventory_unverified"};
  // Exact recovery candidates are already canonical, re-read and fenced
  // below. No date/approval writes and no broad future inventory scan.
  const catchupIds=ordinaryOnly?[]:historicalTikTokCatchupIds(at);
  // Prioritize the existing five-minute inventory. A separate bounded read
  // avoids starving normal TikTok or current slots with older candidates.
  let grace=[];
  if(!ordinaryOnly){
    const graceFrom=new Date(Math.max(cutoff,at-NORMAL_FRESH_GRACE_MS)).toISOString();
    const q="platform_outputs?test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&publish_method=eq.Automated&published_at=is.null&render_status=eq.Rendered&platform_output_type=in.(Facebook%20Reel,Facebook%20Story,Instagram%20Reel,Instagram%20Story,YouTube%20Short)&scheduled_post_date=gt."+encodeURIComponent(graceFrom)+"&scheduled_post_date=lte."+encodeURIComponent(from)+"&error_messages->SM_Factory_Supabase_Approval_Receipt->>actor_provenance=eq.authenticated_factory_submission&select=airtable_record_id&order=scheduled_post_date.asc,airtable_record_id.asc&limit=20";
    try{const rows=await rest(q);if(Array.isArray(rows)&&rows.length<=20)grace=rows;}catch{/* current slot work remains independent */}
  }
  const candidates=[...catchupIds.map(id=>({airtable_record_id:id})),...list,...grace];
  const seen=new Set(),ordinaryResults=[];
  for(const item of candidates){
    if(seen.has(item.airtable_record_id))continue;
    seen.add(item.airtable_record_id);
    const id=item.airtable_record_id;
    if(!validId(id))continue;
    let outcome;
    try{
      outcome=await lock(id,async()=>{
        const entry=await read(id),gate=freshVideoEntryGate(entry,now());
        if(!gate.ok)return {status:"skipped",reason:gate.reason};
        if(Boolean(gate.ordinaryTiktok)!==ordinaryOnly)return {status:"skipped",reason:"separate_ordinary_tiktok_lane"};
        if(gate.photoCount&&!gate.ordinaryPhoto&&!nativeEnabled)return {status:"skipped",reason:"restored_native_photo_disabled"};
        if(gate.due<=cutoff)return {status:"skipped",reason:"outage_overdue_requires_mae_reschedule"};
        const lane=entry.profileId+"|"+(ordinaryOnly?entry.row.platform_output_type:entry.row.platform);
        if(usedLanes.has(lane))return {status:"skipped",reason:"lane_budget_used"};
        const laneTick=ordinaryOnly?ordinaryTikTokTickKey(slot,entry.profileId,entry.row.platform_output_type):tick;
        if(ordinaryOnly&&await bucket.get(laneTick))return {status:"skipped",reason:"ordinary_lane_busy"};
        if(target(entry)!==gate.target||!gate.backends.every(backend))return {status:"skipped",reason:"native_python_route_unverified"};
        const ledger=await reservation(entry);
        if(!freshVideoReservationMatches(entry,ledger))return {status:"skipped",reason:"exact_committed_reservation_unverified"};
        // Extended ordinary grace never falls back to a legacy slot or rebook.
        if(normalFreshGraceScope(entry.record)&&now()-gate.due>=300000&&(!ledger.recent_reservations.some(r=>r.platform_output_record_id===id)||ledger.lock?.owner_operation_id||ledger.active_reservation&&ledger.active_reservation.committed!==true))return {status:"skipped",reason:"ordinary_grace_requires_current_committed_reservation"};
        const key=FRESH_VIDEO_FENCE_PREFIX+id+".json";
        if(await bucket.get(key))return {status:"skipped",reason:"prior_fenced_dispatch_requires_provider_reconciliation"};
        if(!await owner(entry,gate))return {status:"skipped",reason:"provider_owner_unverified"};
        const latest=await read(id),latestGate=freshVideoEntryGate(latest,now());
        const latestLedger=await reservation(latest);
        if(!latestGate.ok||latestGate.due<=cutoff||!same(entry.row,latest.row)||entry.profileId!==latest.profileId||
          !freshVideoReservationMatches(latest,latestLedger)||target(latest)!==latestGate.target||
          !latestGate.backends.every(backend))return {status:"skipped",reason:"authority_changed_before_dispatch"};
        if(latestGate.photoCount&&((!latestGate.ordinaryPhoto&&!nativeEnabled)||!await photoReady(latest,latestGate)))return {status:"skipped",reason:"exact_native_photo_bytes_or_claim_unverified"};
        const enteredAt=now();
        if(normalFreshGraceScope(latest.record)&&enteredAt-latestGate.due>=300000&&(!latestLedger.recent_reservations.some(r=>r.platform_output_record_id===id)||latestLedger.lock?.owner_operation_id||latestLedger.active_reservation&&latestLedger.active_reservation.committed!==true))return {status:"skipped",reason:"ordinary_grace_requires_current_committed_reservation"};
        if(!ordinaryOnly&&Math.floor(enteredAt/300000)!==slot)return {status:"deferred",reason:"tick_changed"};
        const claimSlot=ordinaryOnly?Math.floor(enteredAt/300000):slot;
        const claimKey=ordinaryOnly?ordinaryTikTokTickKey(claimSlot,entry.profileId,entry.row.platform_output_type):laneTick;
        if(!await claim(bucket,claimKey,{id,stage:"fresh-video-initial",slot:claimSlot}))return {status:ordinaryOnly?"skipped":"budget_used"};
        if(ordinaryOnly)usedLanes.add(lane);
        const marker=freshVideoMarker(latest,latestGate,enteredAt,budgetIndex);
        if(!await claim(bucket,key,marker))return {status:"blocked",reason:"initial_fence_unverified"};
        // Never erase the marker, even if the remote response or stamp is lost.
        const result=await dispatch(latest,marker);
        await stamp(latest,result);
        return {status:result?.ok===false?"dispatch_unconfirmed_no_replay":"dispatch_returned",
          output:latest.row.output_number,target:latestGate.target,skipped:result?.skipped||null};
      });
    }catch{return {status:"dispatch_unconfirmed_no_replay"};}
    if(ordinaryOnly){if(outcome.status!=="skipped")ordinaryResults.push(outcome);continue;}
    if(outcome.status!=="skipped")return outcome;
  }
  if(ordinaryOnly)return {status:"ordinary_tiktok_scan",inspected:list.length,results:ordinaryResults};
  return {status:usedLanes.size?"budget_used":"no_eligible_fresh_video",inspected:list.length};
}
