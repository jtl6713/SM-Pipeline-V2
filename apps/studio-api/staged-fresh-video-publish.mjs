import {runScheduledTikTokInventory} from "./scheduled-tiktok-inventory.mjs";
import {readTikTokMilestoneHealth} from "./scheduled-tiktok-health.mjs";
import {historicalTikTokCatchupIds,HISTORICAL_RECEIPT} from "./historical-backlog-mae.mjs";
import {verifyRestoredTikTokPhotoPackage,verifyRestoredTikTokOwner} from "./native-tiktok-restored-guard.mjs";
import {verifyOrdinaryTikTokPhotoPackage,verifyOrdinaryTikTokOwner} from "./ordinary-tiktok-photo-guard.mjs";
// #3159 bounded fresh approved videos across distinct lanes per five-minute budget.
// The normal publisher's outage fence remains in place for all other calls.
import { windowsOutageFreshCutoff } from "./windows-outage-control.mjs";
import { freshVideoEntryGate,freshVideoReservationMatches,freshVideoMarker,FRESH_VIDEO_FENCE_PREFIX,freshVideoTickKey,ordinaryTikTokTickKey,freshVideoTickBudget,FRESH_VIDEO_CUTOFF,TIKTOK_INBOX_LEAD_MS,historicalCatchupDayStart,VIRGIN_PAST_DUE_LOOKBACK_MS,FRESH_VIDEO_OUTPUT_TYPES } from "./staged-fresh-video-policy.mjs";
import { factorySupabaseApprovalRows } from "./factory-supabase-approval.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import {explicitPublishNowReceiptAligned} from "./publish-now-command.mjs";
import { supabaseRest,studioWriteSource,studioSupabaseConfigured } from "./supabase-pipeline-reads.mjs";
import { readScheduleReservationLane } from "./schedule-reservation-authority.mjs";
import { commitOrdinaryMissingReservation, commitScheduleMiss } from "./ordinary-missing-reservation.mjs";
import { calendarPastDueMaeEvidence } from "./calendar-past-due-mae.mjs";
import { armNoteUnpublishedFirstSend, assessFreshSupabasePublish } from "./approved-publish-flow.mjs";
import { pipelineStageBackend } from "./worker-functions-01.mjs";
import { studioPublishDispatchTarget,studioDispatchOutageFreshVideo,studioStampPublishDispatch,studioPublishDispatchNote,verifyStagedFacebookStoryOwner } from "./worker-functions-03.mjs";
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const validId=id=>/^rec[A-Za-z0-9]{14}$/.test(String(id||""));
const freshTypeIn=()=>FRESH_VIDEO_OUTPUT_TYPES.map(t=>encodeURIComponent(t)).join(",");
/** True only when schedule-miss actually moved the due (next tick can publish). */
function scheduleMissMoved(booked){
  return !!booked?.ok && Number(booked.writes||0)>0 && booked.already_committed!==true;
}
/** Soft identity that blocks assessFresh but is not a confirmed remote. */
function pastDueNeedsFixThenPublish(entry,nowMs){
  const calendar=calendarPastDueMaeEvidence(entry,nowMs);
  if(!calendar||calendar.immediate_publish!==true)return false;
  // #4038: once assessFresh already admits (YT0 prep / FB Slideshow Video Ready /
  // stale attempt stamps), soft-heal MUST NOT rebook due=now-90s every tick —
  // that parks Past Due forever behind reservation_committed and never dispatches
  // (3519/2885 after 1133).
  const record=entry?.record;
  if(record&&assessFreshSupabasePublish(record,{nowMs}).eligible===true)return false;
  const f=entry?.record?.fields||{},bag=entry?.row?.error_messages||{};
  const soft=(k)=>{
    const v=f[k]??bag[k];
    if(v==null)return false;
    if(typeof v==="number")return v>0;
    if(typeof v==="string"){const t=v.trim();return t!==""&&t!=="0";}
    if(typeof v==="object")return !Array.isArray(v)&&Object.keys(v).length>0;
    return Boolean(v);
  };
  // Local AP0 eligibility leftovers (RESCUE_SKIP / not_eligible_video_type) are
  // scrubbed in the publish loop before soft-heal. Do not treat them as soft
  // identity that forces calendar MAE — that rebooked 2885 every tick and never
  // reached the clear/dispatch path under 1139.
  const localEligibilityLeftover=/not_eligible_video_type|heal-miss/i.test(String(f.Publish_Error_Message||bag.Publish_Error_Message||""))
    ||(/RESCUE_SKIP/i.test(String(f.Publish_Error_Stage||bag.Publish_Error_Stage||""))
      &&/not_eligible_video_type|heal-miss/i.test(String(f.Publish_Error_Message||bag.Publish_Error_Message||"")));
  const softKeys=["Publish_Attempt_Count","Studio_Publish_Dispatch_Count","Studio_Publish_Dispatch_Note","Studio_Publish_Dispatch_At",
    "Publish_Error_Stage","Publish_Error_Message","Publish_Locked_By","Publish_Locked_At",
    "Publish_Started_At","Last_Publish_Attempt_At",
    "IG_Story_Attempt_Count","IG_Story_Response_JSON","IG_Story_Locked_By","IG_Story_Locked_At",
    "IG_Story_Container_ID","IG_Story_Post_ID","Platform_Media_ID","FB_Slideshow_Attempt_Count","FB_Slideshow_Error_Message",
    "IG_Carousel_Error_Stage","IG_Carousel_Error_Message"];
  if(!localEligibilityLeftover&&softKeys.some(soft))return true;
  const type=String(entry?.row?.platform_output_type||f.Platform_Output_Type||"");
  // Only the owning output type's stage can force a soft heal — cross-platform
  // bag leftovers must not keep thrashing calendar MAE after 1129.
  if(type==="Instagram Story"){
    const story=String(f.IG_Story_Status||bag.IG_Story_Status||"").trim();
    if(story&&!["Not Needed","Ready"].includes(story))return true;
  }
  if(type==="Facebook Reel"){
    const slide=String(f.FB_Slideshow_Status||bag.FB_Slideshow_Status||"").trim();
    if(slide&&!["Not Required","Ready to Render"].includes(slide))return true;
    const fbPub=String(f.FB_Publish_Status||bag.FB_Publish_Status||entry?.row?.fb_publish_status||"").trim();
    if(fbPub&&fbPub!=="Ready for Assets")return true;
  }
  if(type==="YouTube Longform"||type==="YouTube Short"){
    const yt=f.YouTube_Response_JSON??bag.YouTube_Response_JSON;
    if(yt!=null&&String(yt).trim()!==""&&String(yt).trim()!=="{}")return true;
  }
  return false;
}
async function claim(bucket,key,receipt){
  const wrote=await bucket.put(key,JSON.stringify(receipt),{onlyIf:new Headers({"If-None-Match":"*"}),httpMetadata:{contentType:"application/json"}});
  if(!wrote)return false;
  const found=await bucket.get(key);
  return !!found&&same(JSON.parse(await found.text()),receipt);
}
export async function runStagedFreshVideoPublish(env,options={}) {
  if(!options.onlyOutputId&&options.ordinaryOnly===true&&options.read===undefined&&options.rest===undefined&&studioWriteSource(env)==="supabase"&&studioSupabaseConfigured(env)&&env.STUDIO_MEDIA) {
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
async function runStagedFreshVideoPublishInternal(env,{ordinaryOnly=false,onlyOutputId=null,now=Date.now,rest=(q,o)=>supabaseRest(env,q,o),
  read=async id=>(await factorySupabaseApprovalRows(env,[id])).get(id),
  reservation=entry=>readScheduleReservationLane(env,{content_profile_id:entry.profileId,platform:entry.row.platform}),
  lock=(id,fn)=>withOutputApprovalLock(env.STUDIO_MEDIA,id,fn),
  target=entry=>studioPublishDispatchTarget(entry.record)?.target,
  backend=name=>pipelineStageBackend(env,name).mode==="python",
  owner=(entry,gate)=>gate.ordinaryTiktok||gate.ordinaryPhoto?verifyOrdinaryTikTokOwner(entry,{rest}):gate.photoCount?verifyRestoredTikTokOwner(entry,{rest}):gate.target!=="FB-STORY-GRAPH"||verifyStagedFacebookStoryOwner(env,entry.record),
  photoReady=(entry,gate)=>gate?.ordinaryPhoto?verifyOrdinaryTikTokPhotoPackage(entry,{rest}):verifyRestoredTikTokPhotoPackage(entry,{rest}),
  dispatch=(entry,marker)=>studioDispatchOutageFreshVideo(env,entry,marker),
  stamp=(entry,result)=>studioStampPublishDispatch(env,entry.record,studioPublishDispatchNote(result)),
  atomic,
  sourceOk=()=>studioWriteSource(env)==="supabase"&&studioSupabaseConfigured(env)}={}){
  if((!ordinaryOnly&&env.STUDIO_3159_FRESH_VIDEO_DISABLED==="true")||!sourceOk()||!env.STUDIO_MEDIA)return {status:"unavailable",reason:"canonical_source_required"};
  if(onlyOutputId&&!validId(onlyOutputId))return {status:"unavailable",reason:"invalid_exact_output"};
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
  const maxBudget=freshVideoTickBudget(env);
  let budgetIndex=0;
  for(;!ordinaryOnly&&budgetIndex<maxBudget;budgetIndex++){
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
  if(budgetIndex>=maxBudget)return {status:"budget_used"};
  const tick=ordinaryOnly?null:freshVideoTickKey(slot,budgetIndex);
  const ordinaryQuery="platform_outputs?test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&publish_method=eq.Automated&published_at=is.null&platform=eq.TikTok&platform_output_type=in.(TikTok%20Video,TikTok%20Slideshow)&render_status=in.(Rendered,Native%20Photo%20Route)&scheduled_post_date=gt."+encodeURIComponent(new Date(cutoff).toISOString())+"&scheduled_post_date=lte."+encodeURIComponent(inboxTo)+"&studio_scheduled_at=not.is.null&or=(error_messages->SM_Factory_Supabase_Approval_Receipt->>tiktok_forward_schedule.eq.ordinary-tiktok-v1,error_messages->SM_Factory_Supabase_Approval_Receipt->tiktok_photo_package->>version.eq.ordinary-tiktok-photo-v1)&or=(tiktok_draft_status.is.null,tiktok_draft_status.eq.,tiktok_draft_status.eq.Waiting%20for%20Schedule,tiktok_draft_status.eq.Not%20Selected,tiktok_draft_status.eq.Ready%20for%20Assets)&or=(error_messages->>Studio_Publish_Dispatch_Count.is.null,error_messages->>Studio_Publish_Dispatch_Count.eq.0,error_messages->>Studio_Publish_Dispatch_Count.eq.)&select=airtable_record_id&order=scheduled_post_date.asc,airtable_record_id.asc&limit=80";
  const typesIn=freshTypeIn();
  // Instagram Feed Posts stay Native Photo Route; the Rendered-only late scans
  // never saw a due still after the five-minute fresh window (Chicago 13304).
  const freshRender="or=(render_status.eq.Rendered,and(platform_output_type.eq.Instagram%20Feed%20Post,render_status.eq.Native%20Photo%20Route))";
  const list=onlyOutputId?[{airtable_record_id:onlyOutputId}]:await rest(ordinaryOnly?ordinaryQuery:"platform_outputs?test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&publish_method=eq.Automated&render_status=in.(Rendered,Native%20Photo%20Route)&published_at=is.null&platform_output_type=in.("+typesIn+",TikTok%20Video,TikTok%20Slideshow)&scheduled_post_date=gt."+encodeURIComponent(from)+""+"&or=(and(platform_output_type.eq.TikTok%20Video,scheduled_post_date.lte."+encodeURIComponent(inboxTo)+"),"+"and(platform_output_type.eq.TikTok%20Slideshow,error_messages->SM_Factory_Supabase_Approval_Receipt->tiktok_photo_package->>version.eq.ordinary-tiktok-photo-v1,scheduled_post_date.lte."+encodeURIComponent(inboxTo)+"),"+(nativeEnabled?"and(platform_output_type.eq.TikTok%20Slideshow,airtable_record_id.in.(recx8BrHMemXATmYc,recorT18VvqOTUFMq,rectmXzJfDC0r4dtn),scheduled_post_date.lte."+encodeURIComponent(inboxTo)+"),":"")+"and(platform_output_type.neq.TikTok%20Video,platform_output_type.neq.TikTok%20Slideshow,scheduled_post_date.lte."+encodeURIComponent(to)+"))"+"&select=airtable_record_id&order=scheduled_post_date.asc,airtable_record_id.asc&limit=20");
  if(!Array.isArray(list)||list.length>(ordinaryOnly?80:20))return {status:"unavailable",reason:"inventory_unverified"};
  // Exact recovery candidates are already canonical, re-read and fenced
  // below. A missing reservation on an ordinary first-send is booked onto
  // the next verified slot before any provider call. Historical rows are not.
  const catchupIds=ordinaryOnly||onlyOutputId?[]:historicalTikTokCatchupIds(at);
  // Keep the original fresh/historical scan first. A separately bounded
  // durable due scan only adds authenticated original approvals; it cannot
  // displace the ordinary due slots or expand any historical/TikTok route.
  let grace=[];
  if(!onlyOutputId&&!ordinaryOnly&&env.STUDIO_3159_ORDINARY_GRACE_DISABLED!=="true"){
    try{
      const older=new Date(cutoff).toISOString();
      const rows=await rest("platform_outputs?test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&publish_method=eq.Automated&"+freshRender+"&published_at=is.null&publish_hold_reason=is.null&platform_output_type=in.("+typesIn+")&scheduled_post_date=gt."+encodeURIComponent(older)+"&scheduled_post_date=lte."+encodeURIComponent(from)+"&studio_scheduled_at=not.is.null&error_messages->SM_Factory_Supabase_Approval_Receipt->>actor_provenance=eq.authenticated_factory_submission&platform_post_url=is.null&or=(error_messages->>Studio_Publish_Dispatch_Count.is.null,error_messages->>Studio_Publish_Dispatch_Count.eq.0,error_messages->>Studio_Publish_Dispatch_Count.eq.)&or=(error_messages->>Studio_Publish_Dispatch_Note.is.null,error_messages->>Studio_Publish_Dispatch_Note.eq.)&or=(error_messages->>Publish_Attempt_Count.is.null,error_messages->>Publish_Attempt_Count.eq.0,error_messages->>Publish_Attempt_Count.eq.)&select=airtable_record_id&order=scheduled_post_date.asc,airtable_record_id.asc&limit=20");
      if(Array.isArray(rows)&&rows.length<=20)grace=rows;
    }catch{console.warn("3159 ordinary grace discovery unavailable");}
  }
  // #4038 virgin Past Due: no Factory receipt / no dispatch stamps, still within
  // the 72h Home tip lookback. The 5-minute due window alone was stranding them.
  let virginPastDue=[];
  if(!onlyOutputId&&!ordinaryOnly&&env.STUDIO_4038_VIRGIN_PAST_DUE_DISABLED!=="true"){
    try{
      const older=new Date(Math.max(cutoff,at-VIRGIN_PAST_DUE_LOOKBACK_MS)).toISOString();
      // Do NOT filter dispatch stamps in SQL. Arming clears stamps to "" / 0, and
      // PostgREST jsonb ->> is.null/eq. misses empty-string keys (LA 6783/6543
      // virgin_hits=[] while rows were Ready). Gate enforces virgin stamps.
      // Newest-first: an explicit immediate arm must not sit behind 20 older
      // Past Due MAE commits (one commit/tick starved LA/Chicago five tips).
      const rows=await rest("platform_outputs?test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&publish_method=eq.Automated&"+freshRender+"&published_at=is.null&publish_hold_reason=is.null&platform_output_type=in.("+typesIn+")&scheduled_post_date=gt."+encodeURIComponent(older)+"&scheduled_post_date=lte."+encodeURIComponent(from)+"&platform_post_url=is.null&select=airtable_record_id&order=scheduled_post_date.desc,airtable_record_id.asc&limit=20");
      if(Array.isArray(rows)&&rows.length<=20)virginPastDue=rows;
    }catch{console.warn("4038 virgin past-due discovery unavailable");}
  }
  // Separate bounded late scan; normal currently-due inventory remains first.
  let committedLate=[];
  if(!onlyOutputId&&!ordinaryOnly&&env.STUDIO_3096_HISTORICAL_CATCHUP_DISABLED!=="true"){
    try{
      const start=new Date(Math.max(cutoff+1,historicalCatchupDayStart(at))).toISOString();
      if(Date.parse(start)<=Date.parse(from)){
        const rows=await rest("platform_outputs?test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&publish_method=eq.Automated&"+freshRender+"&published_at=is.null&platform_post_url=is.null&publish_hold_reason=is.null&platform_output_type=in.("+typesIn+")&studio_scheduled_at=not.is.null&scheduled_post_date=gte."+encodeURIComponent(start)+"&scheduled_post_date=lte."+encodeURIComponent(from)+"&error_messages->"+HISTORICAL_RECEIPT+"->>state=eq.committed&select=airtable_record_id&order=scheduled_post_date.asc,airtable_record_id.asc&limit=20");
        if(Array.isArray(rows)&&rows.length<=20)committedLate=rows;
      }
    }catch{console.warn("3096 committed historical catchup discovery unavailable");}
  }
  // Virgin Past Due before grace/historical — one provider call per tick must not
  // starve already-tipped Home Past Due behind ordinary grace backlog.
  // list is the live 5-minute due window — keep it ahead of older virgin backlog.
  const candidates=[...catchupIds.map(id=>({airtable_record_id:id})),...list,...virginPastDue,...committedLate,...grace];
  const seen=new Set(),ordinaryResults=[],deferrals=[];
  // Schedule commits used to return and burn the whole tick (1 MAE/minute), so
  // newly armed tips never reached fence/dispatch. Allow several aligns, then
  // still attempt one provider dispatch in the same call.
  const MAX_SCHEDULE_COMMITS=8;
  let scheduleCommits=0;
  const scheduleOutcomes=[];
  for(const item of candidates){
    if(seen.has(item.airtable_record_id))continue;
    seen.add(item.airtable_record_id);
    const id=item.airtable_record_id;
    if(!validId(id))continue;
    let outcome,phase="approval_lease",mayHaveWritten=false;
    let output=null;
    try{
      outcome=await lock(id,async()=>{
        phase="canonical_read";
        let entry=await read(id);output=entry?.row?.output_number??null;
        let f=entry?.record?.fields||{};
        const explicit=explicitPublishNowReceiptAligned(entry?.record);
        if(onlyOutputId&&!explicit)return {status:"skipped",reason:"exact_publish_now_command_required"};
        // #4038 1140: scrub local AP0 eligibility leftovers BEFORE soft-heal.
        // Soft-heal saw Publish_Error_Stage=RESCUE_SKIP and returned
        // reservation_committed every tick, so the 1139 clear never ran (2885).
        // #4038 1147: RESCUE_SKIP + container_in_progress with no remote id is a
        // stale local skip (2485) — not a live Meta container. Scrub so virgin /
        // calendar tips can fence+dispatch. Keep real remotes intact.
        const bag0=entry?.row?.error_messages&&typeof entry.row.error_messages==="object"?entry.row.error_messages:{};
        const hasRemoteContainer=Boolean(String(f.Platform_Media_ID||bag0.Platform_Media_ID||"").trim()
          ||String(f.Instagram_Reel_Container_ID||bag0.Instagram_Reel_Container_ID||"").trim()
          ||String(f.Platform_Post_ID||bag0.Platform_Post_ID||"").trim()
          ||String(f.IG_Story_Container_ID||bag0.IG_Story_Container_ID||"").trim());
        const staleContainerSkip=/RESCUE_SKIP/i.test(String(f.Publish_Error_Stage||""))
          &&/container_in_progress/i.test(String(f.Publish_Error_Message||""))
          &&!hasRemoteContainer;
        const eligibilityLeftover=/skipped:\s*(?:not_eligible_video_type|heal-miss)/i.test(String(f.Studio_Publish_Dispatch_Note||""))
          ||(/RESCUE_SKIP/i.test(String(f.Publish_Error_Stage||""))
            &&/not_eligible_video_type|heal-miss/i.test(String(f.Publish_Error_Message||"")))
          ||staleContainerSkip;
        // heal-miss stamps attempt=1; container_in_progress can sit at attempt=2
        // with no remote (2485). Still a local false-negative when CDN exists.
        if(!explicit&&eligibilityLeftover&&Number(f.Publish_Attempt_Count||0)<=2){
          try{await bucket.delete(FRESH_VIDEO_FENCE_PREFIX+id+".json");}catch{ /* best-effort */ }
          try{
            const bag={...(entry?.row?.error_messages&&typeof entry.row.error_messages==="object"?entry.row.error_messages:{})};
            bag.Studio_Publish_Dispatch_Note="";bag.Studio_Publish_Dispatch_At="";bag.Studio_Publish_Dispatch_Count=0;
            bag.Publish_Attempt_Count=0;
            bag.Publish_Error_Stage="";bag.Publish_Error_Message="";bag.Publish_Next_Retry_At="";bag.Publish_Retry_Eligible="";
            await rest("platform_outputs?airtable_record_id=eq."+encodeURIComponent(id)+"&published_at=is.null",{
              method:"PATCH",body:{
                error_messages:bag,updated_at:new Date(now()).toISOString(),
                publish_error_stage:null,publish_error_message:null,publish_next_retry_at:null,
              },headers:{Prefer:"return=minimal"},
            });
            entry=await read(id);f=entry?.record?.fields||{};
          }catch{ /* fall through; gate may still skip */ }
        }
        // #4038: healthy Past Due with soft scratch (attempt counters, cross-platform
        // IG/FB identity keys, slideshow stage) must be fixed then published now —
        // not skipped while a matching reservation leaves calendar MAE unrun.
        // Within a few hours, scrub + immediate rebook; next tick dispatches.
        if(!explicit&&!ordinaryOnly&&pastDueNeedsFixThenPublish(entry,now())){
          try{
            // Local AP0 eligibility skips leave an initial fence that would
            // forever-block after soft-heal (2885 not_eligible_video_type).
            try{await bucket.delete(FRESH_VIDEO_FENCE_PREFIX+id+".json");}catch{ /* best-effort */ }
            const holdLane=await reservation(entry);
            const booked=await commitScheduleMiss(env,entry,holdLane,{nowMs:now(),rest,atomic,timeZone:entry.profileTimeZone});
            // already_committed / writes=0 must NOT end the tick — that burned
            // every %5==2 slot after calendar MAE re-armed LA/Chicago tips.
            if(scheduleMissMoved(booked))return {status:"reservation_committed",output_record_id:id,scheduled_for:booked.scheduled_for,
              provider_calls:0,writes:booked.writes||0,kind:booked.kind||"calendar_past_due_allowlist",fix_then_publish:true};
          }catch{ /* fall through to gate / prior handling */ }
        }
        // The previous count-only rule stranded otherwise fully qualified committed
        // historical bookings. Admit ONLY the independently validated canonical
        // historical proof for non-TikTok video; exact ledger and immutable
        // operation fences below still apply before dispatch.
        let gate=freshVideoEntryGate(entry,now());
        const localEligibilitySkip=/skipped:\s*(?:not_eligible_video_type|heal-miss)/i.test(String(f.Studio_Publish_Dispatch_Note||""));
        // #4038 1138: AP0 Longform miss left note+dispatch_at with attempt=0. Soft-heal
        // often already_committed/writes=0, then prior_attempt returned forever (2885).
        // Clear local eligibility scratch and continue same tick to fence/dispatch.
        if(!explicit&&localEligibilitySkip){
          try{await bucket.delete(FRESH_VIDEO_FENCE_PREFIX+id+".json");}catch{ /* best-effort */ }
          try{
            const bag={...(entry?.row?.error_messages&&typeof entry.row.error_messages==="object"?entry.row.error_messages:{})};
            bag.Studio_Publish_Dispatch_Note="";bag.Studio_Publish_Dispatch_At="";bag.Studio_Publish_Dispatch_Count=0;
            bag.Publish_Attempt_Count=0;
            // RESCUE_SKIP / not_eligible / heal-miss left Publish_Error_* + Next_Retry_At
            // which keep assess at retry_cooldown / gate at saved_attempt_or_error_evidence
            // after the note alone is cleared (2885 after 1138/1140).
            if(/not_eligible_video_type|heal-miss|RESCUE_SKIP/i.test(String(bag.Publish_Error_Message||bag.Publish_Error_Stage||""))){
              bag.Publish_Error_Stage="";bag.Publish_Error_Message="";
              bag.Publish_Next_Retry_At="";bag.Publish_Retry_Eligible="";
            }
            const patch={error_messages:bag,updated_at:new Date(now()).toISOString()};
            if(/not_eligible_video_type|heal-miss|RESCUE_SKIP/i.test(String(entry?.row?.publish_error_message||entry?.record?.fields?.Publish_Error_Message||""))){
              patch.publish_error_stage=null;patch.publish_error_message=null;
              patch.publish_next_retry_at=null;
            }
            await rest("platform_outputs?airtable_record_id=eq."+encodeURIComponent(id)+"&published_at=is.null",{
              method:"PATCH",body:patch,headers:{Prefer:"return=minimal"},
            });
            entry=await read(id);f=entry?.record?.fields||{};
            gate=freshVideoEntryGate(entry,now());
          }catch{ /* fall through; prior path may still skip */ }
        }
        // 1138 cleared the note but left RESCUE_SKIP error columns — still retry.
        // 1147 also clears stale container_in_progress without a remote id (2485).
        const staleRescueNoRemote=/RESCUE_SKIP/i.test(String(f.Publish_Error_Stage||""))
          &&(/not_eligible_video_type|heal-miss|container_in_progress/i.test(String(f.Publish_Error_Message||"")))
          &&!(String(f.Platform_Media_ID||"").trim()||String(f.Instagram_Reel_Container_ID||"").trim()
            ||String(f.Platform_Post_ID||"").trim()||String(f.IG_Story_Container_ID||"").trim());
        if(!explicit&&!localEligibilitySkip&&staleRescueNoRemote
          &&Number(f.Publish_Attempt_Count||0)<=2){
          try{await bucket.delete(FRESH_VIDEO_FENCE_PREFIX+id+".json");}catch{ /* best-effort */ }
          try{
            const bag={...(entry?.row?.error_messages&&typeof entry.row.error_messages==="object"?entry.row.error_messages:{})};
            bag.Studio_Publish_Dispatch_Note="";bag.Studio_Publish_Dispatch_At="";bag.Studio_Publish_Dispatch_Count=0;
            bag.Publish_Error_Stage="";bag.Publish_Error_Message="";bag.Publish_Next_Retry_At="";bag.Publish_Retry_Eligible="";
            await rest("platform_outputs?airtable_record_id=eq."+encodeURIComponent(id)+"&published_at=is.null",{
              method:"PATCH",body:{
                error_messages:bag,updated_at:new Date(now()).toISOString(),
                publish_error_stage:null,publish_error_message:null,publish_next_retry_at:null,
              },headers:{Prefer:"return=minimal"},
            });
            entry=await read(id);f=entry?.record?.fields||{};
            gate=freshVideoEntryGate(entry,now());
          }catch{ /* fall through */ }
        }
        const prior=Number(f.Studio_Publish_Dispatch_Count||0)!==0||Number(f.Publish_Attempt_Count||0)!==0||
          String(f.Studio_Publish_Dispatch_Note||"").trim()||String(f.Studio_Publish_Dispatch_At||"").trim();
        const historical=gate.ok&&gate.historicalRecovery===true&&["Facebook","Instagram","YouTube"].includes(entry?.row?.platform);
        // An arm or predue note is not a provider attempt. Skipping here
        // rebooked or parked the tip before the gate could admit it.
        const armFirst=armNoteUnpublishedFirstSend(entry?.record);
        if(explicit&&prior)return {status:"skipped",reason:"explicit_command_prior_attempt_requires_reconciliation"};
        if(prior&&!historical&&!armFirst){
          try {
            const holdLane=await reservation(entry);
            const booked=await commitScheduleMiss(env,entry,holdLane,{nowMs:now(),rest,atomic,timeZone:entry.profileTimeZone});
            if(scheduleMissMoved(booked))return {status:"reservation_committed",output_record_id:id,scheduled_for:booked.scheduled_for,provider_calls:0,writes:booked.writes||0};
          } catch { /* lane read stays a recorded prior attempt */ }
          return {status:"skipped",reason:"prior_attempt_or_dispatch_note"};
        }
        if(!gate.ok){
          // Healthy calendar tip whose gate failed after a no-op heal attempt:
          // still try schedule-miss so far MAE is never the first response.
          const calendar=calendarPastDueMaeEvidence(entry,now());
          if(!explicit&&calendar?.immediate_publish===true){
            try{
              const holdLane=await reservation(entry);
              const booked=await commitScheduleMiss(env,entry,holdLane,{nowMs:now(),rest,atomic,timeZone:entry.profileTimeZone});
              if(scheduleMissMoved(booked))return {status:"reservation_committed",output_record_id:id,scheduled_for:booked.scheduled_for,
                provider_calls:0,writes:booked.writes||0,kind:booked.kind||"calendar_past_due_allowlist",fix_then_publish:true};
            }catch{ /* keep gate reason */ }
          }
          return {status:"skipped",reason:gate.reason};
        }
        if(historical&&now()-gate.due>=300000&&env.STUDIO_3096_HISTORICAL_CATCHUP_DISABLED==="true")
          return {status:"skipped",reason:"historical_catchup_disabled"};
        if(now()-gate.due>=300000&&gate.ordinaryVideo&&env.STUDIO_3159_ORDINARY_GRACE_DISABLED==="true")return {status:"skipped",reason:"ordinary_grace_disabled"};
        if(Boolean(gate.ordinaryTiktok)!==ordinaryOnly)return {status:"skipped",reason:"separate_ordinary_tiktok_lane"};
        if(gate.photoCount&&!gate.ordinaryPhoto&&!nativeEnabled)return {status:"skipped",reason:"restored_native_photo_disabled"};
        if(gate.due<=cutoff)return {status:"skipped",reason:"outage_overdue_requires_mae_reschedule"};
        const lane=entry.profileId+"|"+(ordinaryOnly?entry.row.platform_output_type:entry.row.platform);
        if(usedLanes.has(lane))return {status:"skipped",reason:"lane_budget_used"};
        const laneTick=ordinaryOnly?ordinaryTikTokTickKey(slot,entry.profileId,entry.row.platform_output_type):tick;
        if(ordinaryOnly&&await bucket.get(laneTick))return {status:"skipped",reason:"ordinary_lane_busy"};
        if(target(entry)!==gate.target||!gate.backends.every(backend))return {status:"skipped",reason:"native_python_route_unverified"};
        phase="reservation_read";
        let laneState=await reservation(entry);
        let virginAlreadyImmediate=false;
        if(!freshVideoReservationMatches(entry,laneState)){
          if(explicit)return {status:"skipped",reason:"exact_publish_now_reservation_unverified"};
          // Virgin Past Due tips already have a due stamp; ordinary missing-reservation
          // MAE would park them months out again. Use calendar/schedule-miss immediate.
          const booked=gate.virginPastDue
            ? await commitScheduleMiss(env,entry,laneState,{nowMs:now(),rest,atomic,timeZone:entry.profileTimeZone})
            : await commitOrdinaryMissingReservation(env,entry,laneState,{nowMs:now(),rest,atomic,timeZone:entry.profileTimeZone});
          // #4038: stale already_committed (iso outside rolling 90s) returned ok:false
          // and parked virgin tips at virgin_past_due_schedule_unverified forever
          // (6783/3519/2885 after 1135). Due is already tipped — fence/dispatch now.
          if(!booked?.ok){
            if(gate.virginPastDue&&gate.due<=now()){
              virginAlreadyImmediate=true;
            }else{
              return {status:"skipped",reason:gate.virginPastDue
                ?"virgin_past_due_schedule_unverified"
                :"exact_committed_reservation_unverified"};
            }
          }else{
            // #4038: virgin Past Due tips with no matching lane reservation used to
            // MAE-rebook (writes=1, due=now-90s) and return reservation_committed
            // every tick — forever tip Home Past Due without provider dispatch
            // (6783/6543/3519/2885 after 1134). Continue same tip to fence/dispatch.
            if(scheduleMissMoved(booked)&&!gate.virginPastDue){
              return {
                status:"reservation_committed",output_record_id:id,scheduled_for:booked.scheduled_for,
                provider_calls:0,writes:booked.writes||0,kind:booked.kind||null,
              };
            }
            // already_committed OR virgin schedule move: re-read and dispatch now.
            if(!(gate.virginPastDue&&(booked.already_committed===true||scheduleMissMoved(booked)))){
              return {status:"skipped",reason:"reservation_already_committed_noop"};
            }
            entry=await read(id);f=entry?.record?.fields||{};
            gate=freshVideoEntryGate(entry,now());
            if(!gate.ok)return {status:"skipped",reason:gate.reason};
            if(Boolean(gate.ordinaryTiktok)!==ordinaryOnly)return {status:"skipped",reason:"separate_ordinary_tiktok_lane"};
            if(gate.due<=cutoff)return {status:"skipped",reason:"outage_overdue_requires_mae_reschedule"};
            laneState=await reservation(entry);
            virginAlreadyImmediate=true;
          }
        }
        phase="fence_read";
        const key=FRESH_VIDEO_FENCE_PREFIX+id+".json";
        // Release fences left by local eligibility rejects so code fixes can retry
        // without owner arming (2885 after 1136 Longform AP0 miss).
        if(!explicit&&/skipped:\s*not_eligible_video_type/i.test(String(f.Studio_Publish_Dispatch_Note||""))){
          try{await bucket.delete(key);}catch{ /* best-effort */ }
        }
        // #4038 1145: virgin Past Due tips (attempt=0) can still carry a stale
        // initial fence from an older ambiguous Meta attempt that Pilot_Recovery
        // archived off Publish_Error_*. Soft-heal is skipped once assessFresh
        // admits, so the fence forever-skipped Ready to Schedule (LA 5378).
        // Keep the durable same-window fence (due < 5m) so a just-written fence
        // is not deleted before attempt stamps land.
        const staleVirginFence=gate.virginPastDue===true&&!explicit&&(
          now()-gate.due>=300000
          ||Boolean(String(f.Pilot_Recovery_Previous_Publish_Error||"").trim())
          ||Boolean(String(f.Pilot_Recovery_Previous_Publish_Stage||"").trim())
          ||f.Studio_Calendar_Past_Due_MAE_Receipt_v1?.soft_scratch_present===true);
        if(staleVirginFence){
          try{await bucket.delete(key);}catch{ /* best-effort */ }
        }
        // #4038 1150: Past Due virgin tips (due >= 5m) must not forever-skip
        // prior_fenced when R2 delete is racy — retry delete once, then proceed
        // only if the fence is gone. Same-window fences (<5m, no soft_scratch)
        // stay durable so attempt stamps can land (1145 contract).
        if(await bucket.get(key)){
          const pastDueVirgin=gate.virginPastDue===true&&!explicit&&now()-gate.due>=300000
            &&Number(f.Publish_Attempt_Count||0)===0
            &&Number(f.Studio_Publish_Dispatch_Count||0)===0;
          if(pastDueVirgin){
            try{await bucket.delete(key);}catch{ /* best-effort */ }
          }
          if(await bucket.get(key))
            return {status:"skipped",reason:"prior_fenced_dispatch_requires_provider_reconciliation"};
        }
        phase="destination_read";
        if(!await owner(entry,gate))return {status:"skipped",reason:"provider_owner_unverified"};
        phase="authority_reread";
        const latest=await read(id),latestGate=freshVideoEntryGate(latest,now());
        const latestReservationOk=freshVideoReservationMatches(latest,await reservation(latest))
          ||(virginAlreadyImmediate&&latestGate.ok&&latestGate.virginPastDue===true);
        if(!latestGate.ok||latestGate.due<=cutoff||!same(entry.row,latest.row)||entry.profileId!==latest.profileId||
          (historical&&(!latestGate.historicalRecovery||!same(entry.record.fields,latest.record.fields)))||
          (historical&&now()-latestGate.due>=300000&&env.STUDIO_3096_HISTORICAL_CATCHUP_DISABLED==="true")||
          !latestReservationOk||target(latest)!==latestGate.target||
          !latestGate.backends.every(backend))return {status:"skipped",reason:"authority_changed_before_dispatch"};
        if(latestGate.photoCount&&((!latestGate.ordinaryPhoto&&!nativeEnabled)||!await photoReady(latest,latestGate)))return {status:"skipped",reason:"exact_native_photo_bytes_or_claim_unverified"};
        const enteredAt=now();
        if(!ordinaryOnly&&Math.floor(enteredAt/300000)!==slot)return {status:"deferred",reason:"tick_changed"};
        const claimSlot=ordinaryOnly?Math.floor(enteredAt/300000):slot;
        const claimKey=ordinaryOnly?ordinaryTikTokTickKey(claimSlot,entry.profileId,entry.row.platform_output_type):laneTick;
        phase="tick_claim";mayHaveWritten=true;
        if(!await claim(bucket,claimKey,{id,stage:"fresh-video-initial",slot:claimSlot}))return {status:ordinaryOnly?"skipped":"budget_used"};
        if(ordinaryOnly)usedLanes.add(lane);
        const marker=freshVideoMarker(latest,latestGate,enteredAt,budgetIndex);
        phase="initial_fence_claim";
        if(!await claim(bucket,key,marker))return {status:"blocked",reason:"initial_fence_unverified"};
        // Never erase the marker, even if the remote response or stamp is lost.
        phase="provider_dispatch";
        const result=await dispatch(latest,marker);
        // Do not leave a permanent fence on local eligibility rejects — next
        // Worker/Runner release must be able to retry the same tip.
        if(!explicit&&String(result?.skipped||"")==="not_eligible_video_type"){
          try{await bucket.delete(key);}catch{ /* best-effort */ }
        }
        phase="dispatch_stamp";
        await stamp(latest,result);
        return {status:result?.ok===false?"dispatch_unconfirmed_no_replay":"dispatch_returned",
          ...(latestGate.ordinaryVideo&&enteredAt-latestGate.due>=300000?{ordinary_grace:true,late_ms:enteredAt-latestGate.due}:{}),
          output:latest.row.output_number,target:latestGate.target,skipped:result?.skipped||null};
      });
    }catch(error){
      const reason=phase==="approval_lease"&&error?.code==="OUTPUT_APPROVAL_LOCK_BUSY"?"approval_lease_busy":phase+"_unavailable";
      if(mayHaveWritten)return {status:"dispatch_unconfirmed_no_replay",reason,output};
      outcome={status:"skipped",reason};
    }
    if(outcome.status==="skipped"&&deferrals.length<20)deferrals.push({output,reason:outcome.reason||"candidate_unverified"});
    if(ordinaryOnly){if(outcome.status!=="skipped")ordinaryResults.push(outcome);continue;}
    if(outcome.status==="reservation_committed"){
      scheduleOutcomes.push(outcome);
      scheduleCommits+=1;
      if(scheduleCommits>=MAX_SCHEDULE_COMMITS){
        return {...outcome,schedule_commits:scheduleCommits,schedule_outcomes:scheduleOutcomes};
      }
      continue;
    }
    if(outcome.status!=="skipped")return outcome;
  }
  if(onlyOutputId&&ordinaryOnly&&ordinaryResults.length)return ordinaryResults[0];
  if(ordinaryOnly)return {status:"ordinary_tiktok_scan",inspected:list.length,results:ordinaryResults,deferrals};
  if(scheduleOutcomes.length){
    return {...scheduleOutcomes[scheduleOutcomes.length-1],schedule_commits:scheduleCommits,schedule_outcomes:scheduleOutcomes};
  }
  return {status:usedLanes.size?"budget_used":"no_eligible_fresh_video",inspected:list.length,deferrals};
}
