// Separate, bounded metadata lane. A queue hint selects work, but never
// grants canonical authorization or substitutes for a committed fanout.
import {validHandoffClock,restoredIdeaReceiptDiscoveryClock,selectedVoReceiptDiscoveryClock,genericHandoffRequestMatches} from "./idea-production-handoff-sla.mjs";
import {ideaManagePhotoPauseActive} from "./idea-photo-wait.mjs";
// Queue data is only a hint. Independently check the fresh authoritative
// Idea and request before permitting a metadata-only canonical transaction.
// Only exact machine-selected narrated or owner-authorized restored photo
// video families may enter before crops. Restoration needs its own authenticated
// Runner capability; older Runners keep the complete-variant gate.
export function pendingVariantAdmissionEnabled(env,runnerSupported=false) {
  return runnerSupported===true && String(env?.STUDIO_PENDING_VARIANT_ADMISSION_ENABLED??"true").toLowerCase()==="true";
}
export function pendingVariantAdmissionScope(job,idea,request,plan,masters,{restoredSupported=false}={}){
  const i=idea?.fields||{}, r=request?.fields||{}, c=job?.handoff_clock;
  const expected=["Facebook/Reel/9:16","Facebook/Story/9:16","Instagram/Reel/9:16","Instagram/Story/9:16","TikTok/Video Draft/9:16","YouTube/Short/9:16"].sort();
  const rows=Array.isArray(plan?.items)?plan.items:[];
  const actual=rows.map(x=>[x.platform,x.output_type,x.aspect_ratio].join("/")).sort();
  // Selected-VO clocks deliberately do not embed media IDs. Bind the exact
  // fresh canonical receipt and its independently reproduced clock instead.
  // Queue hints alone cannot authorize a different source revision.
  const selected=c?.source==="selected_vo_acceptance"
    ? i.Studio_Selected_VO_Receipt?.selected_ids : c?.selected_ids;
  // Legacy requests have no separate profile FK. The current authorized
  // Idea receipt supplies that profile only for an exactly bound request;
  // the caller and Runner independently verify the typed sole-owner FK.
  // Never replace a nonempty or malformed request profile.
  const hollowProfile=r.Content_Profile==null||(Array.isArray(r.Content_Profile)&&!r.Content_Profile.length);
  const restoredRequest=hollowProfile?{...request,fields:{...r,Content_Profile:[c?.profile_id]}}:request;
  const emptyJob=()=>{
    const value=r.Studio_Production_Job_JSON;
    if(value==null||value==="")return true;
    try{const parsed=typeof value==="string"?JSON.parse(value):value;
      return parsed!==null&&typeof parsed==="object"&&!Array.isArray(parsed)&&!Object.keys(parsed).length;
    }catch{return false;}
  };
  const restored=c?.source==="temporary_manual_release" && restoredSupported===true &&
    JSON.stringify(restoredIdeaReceiptDiscoveryClock(idea))===JSON.stringify(c) &&
    genericHandoffRequestMatches(c,restoredRequest,Array.isArray(masters)?masters.map(a=>a?.media_asset_record_id):[]) &&
    r.Active===true && !r.Test_Run_ID && ["Draft","Ready"].includes(r.Request_Status) &&
    !(r.Promoted_Content_Item||[]).length && !r.Studio_Production_Handoff_Receipt &&
    emptyJob() && r.Master_Content_Type==="Vertical Short Video" &&
    r.Studio_Master_Asset_Status==="Ready" && r.Studio_Output_Plan_Status==="Ready" &&
    /(?:^|\s)origin=prepare-to-review(?:\s|$)/.test(String(r.Production_Notes||"")) &&
    !ideaManagePhotoPauseActive(i.Production_Config_Notes) &&
    new Set((Array.isArray(masters)?masters:[]).map(a=>String(a?.google_drive_file_id||"").trim())).size===selected?.length;
  const machineSelected=c?.source==="selected_vo_acceptance" &&
    c.automatic_library_arming?.status==="verified" &&
    validHandoffClock(c,job) && request?.id===c.request_id &&
    JSON.stringify(selectedVoReceiptDiscoveryClock(idea))===JSON.stringify(c) &&
    r.Active===true && !r.Test_Run_ID && ["Draft","Ready"].includes(r.Request_Status) &&
    Array.isArray(r.Idea_Candidate)&&r.Idea_Candidate.length===1&&r.Idea_Candidate[0]===idea.id &&
    !(r.Promoted_Content_Item||[]).length && !r.Studio_Production_Handoff_Receipt &&
    emptyJob() && r.Master_Content_Type==="Vertical Short Video" &&
    r.Studio_Master_Asset_Status==="Ready" && r.Studio_Output_Plan_Status==="Ready" &&
    /(?:^|\s)origin=(?:autonomous|prepare-to-review)(?:\s|$)/.test(String(r.Production_Notes||"")) &&
    !ideaManagePhotoPauseActive(i.Production_Config_Notes) &&
    new Set((Array.isArray(masters)?masters:[]).map(a=>String(a?.google_drive_file_id||"").trim())).size===selected?.length;
  return (restored||machineSelected) &&
    i.Candidate_Status==="Approved" && ["None","Preparing","Not Started",""].includes(String(r.Studio_Variant_Status||"")) &&
    actual.length===6 && actual.every((x,n)=>x===expected[n]) &&
    Array.isArray(selected)&&selected.length>=2&&selected.length<=(restored?12:10)&&new Set(selected).size===selected.length &&
    Array.isArray(masters)&&masters.length===selected.length&&masters.every((a,n)=>
      a.media_asset_record_id===selected[n]&&String(a.google_drive_file_id||"").trim()&&
      /^image\//i.test(String(a.mime_type||""))) &&
    !/factory[-_ ]revision|origin=(?:finished-video|az-finished-video|vibe-cut|story-first|scripted-short)/i.test(String(r.Production_Notes||""));
}
// A newly created actual output has identity and directives, but no render or
// publishing capability. Keep explicit operator holds if present; do not add one.
export function pendingVariantOutputSeed(seed){
  const out={...seed,Output_Status:"In Production",Render_Status:null,
    Review_Status:"Pending Review",Publish_Status:"Not Ready",Auto_Publish_Enabled:false,
    Asset_Need_Status:"Not Needed",Asset_Selection_Status:null,Selected_Assets_JSON:null,Render_Clip_List_JSON:null,
    Composition_ID:null,Render_Total_Frames:0,Selected_Clip_Count:0,
    Final_File_URL:null,Final_File_ID:null,Output_URL:null,Publish_Asset_URL:null,
    Remotion_Job_ID:null,Remotion_Status_URL:null,Remotion_Props_JSON:null};
  for(const key of ["Scheduled_Post_Date","Studio_Scheduled_At","YouTube_Scheduled_Publish_At"])delete out[key];
  return out;
}
export function preparedCanonicalAdmission(job,idea,request,clock,{variantsReady,pendingVariantScope=false,sourceMatches,revisionOpen,jobStarted,automaticOrigin}){
  const i=idea?.fields||{},r=request?.fields||{};
  return candidate(job) && idea.id===job.idea_id && request?.id===canonicalRequestId(job) &&
    JSON.stringify(clock)===JSON.stringify(job.handoff_clock) &&
    i.Studio_Production_Mode==="automatic" && i.Studio_Production_Source==="idea" &&
    ["Generated","Approved"].includes(i.Candidate_Status) && !i.Studio_Hold_At && !i.Test_Run_ID &&
    !i.Promoted_Content_Record_ID && !(i["Content Items"]||[]).length &&
    Array.isArray(i.Content_Profile)&&i.Content_Profile.length===1&&i.Content_Profile[0]===job.profile_id &&
    r.Active===true && !r.Test_Run_ID && ["Draft","Ready"].includes(r.Request_Status) &&
    Array.isArray(r.Idea_Candidate)&&r.Idea_Candidate.length===1&&r.Idea_Candidate[0]===idea.id &&
    !(r.Promoted_Content_Item||[]).length && !r.Studio_Production_Handoff_Receipt &&
    r.Studio_Master_Asset_Status==="Ready" && r.Studio_Output_Plan_Status==="Ready" &&
    (pendingVariantScope===true || (r.Studio_Variant_Status==="Ready" && variantsReady===true)) && String(i.Idea_Summary||"").trim().length>0 &&
    sourceMatches===true && revisionOpen===false && jobStarted===false && automaticOrigin===true;
}
const ID=/^rec[A-Za-z0-9]{14}$/;
export const CANONICAL_ADMISSION_BATCH_LIMIT=10;
export const CANONICAL_ADMISSION_CONCURRENCY=3;
export function canonicalRequestId(job){return job?.production_request_id||job?.handoff_clock?.request_id||null;}
export function candidate(job,now=Date.now()){
  const c=job?.handoff_clock;
  return !!job && ["queued","retry_wait"].includes(job.status) && !job.owner
    && job.canonical_preparation_required!==true && job.lease_expires_ms===0 && Number.isSafeInteger(job.next_attempt_ms)
    && job.next_attempt_ms<=now && ["discovered","rediscovered","waiting_variants","production_backpressure"].includes(job.stage)
    && ID.test(canonicalRequestId(job)||"") && (!c?.request_id||c.request_id===canonicalRequestId(job))
    && validHandoffClock(c,job) && Date.parse(c.eligible_at)<=now
    && ((c.source==="photo_wait_ready" && c.approval_required===false) ||
      (c.source==="selected_vo_acceptance" && c.automatic_library_arming?.status==="verified") ||
      // The ordinary initial claim prepares an unplanned restored Draft. Once
      // that claim has yielded to the variant drain, exact metadata admission
      // may compete independently of renderer capacity. Fresh checks still
      // require the exact master, plan and no operator holds. Pending variants
      // are permitted only when the scoped authenticated capability is present.
      (c.source==="temporary_manual_release" && ["waiting_variants","production_backpressure"].includes(job.stage)));
}
export function selectCanonicalAdmissionBatch(jobs,now=Date.now()){
  const seenIdeas=new Set(),seenRequests=new Set();
  return (Array.isArray(jobs)?jobs:[]).filter(job=>candidate(job,now))
    .sort((a,b)=>Date.parse(a.handoff_clock.eligible_at)-Date.parse(b.handoff_clock.eligible_at)||a.idea_id.localeCompare(b.idea_id))
    .filter(job=>{
      if(seenIdeas.has(job.idea_id)||seenRequests.has(canonicalRequestId(job)))return false;
      seenIdeas.add(job.idea_id);seenRequests.add(canonicalRequestId(job));return true;
    }).slice(0,CANONICAL_ADMISSION_BATCH_LIMIT);
}
export async function canonicalAdmissionLease(env,action,ideaId,token,{transport=fetch,onCapabilities=()=>{}}={}){
  if(!["claim","renew","release"].includes(action)||!ID.test(ideaId||"")||
     !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(token||""))return false;
  const base=String(env?.PIPELINE_RUNNER_URL||"").replace(/\/+$/,"");
  const key=String(env?.PIPELINE_RUNNER_SHARED_SECRET||"");
  if(!/^https:\/\//.test(base)||!key)return false;
  try{
    const r=await transport(base+"/internal/workload/canonical-admission-lease",{
      method:"POST",redirect:"manual",headers:{"Content-Type":"application/json","X-Pipeline-Secret":key},
      body:JSON.stringify({action,idea_id:ideaId,token}),signal:AbortSignal.timeout(7000)});
    const body=await r.json();
    const granted=r.ok&&body?.ok===true&&body.admitted===true&&body.lane==="canonical_metadata_only";
    if(granted)onCapabilities(body.pending_variant_admission==="studio.pending-variant-admission.1",
      body.restored_pending_variant_admission==="studio.restored-pending-variant-admission.1");
    return granted;
  }catch{return false;}
}
// Deliberately separate from processReadyProductionClaim: its normal call
// graph can prepare variants, attach assets, produce and invoke paid media.
// The caller MUST provide a canonical-preflight-and-fanout-only operation.
// A failed/ambiguous operation must leave the exact durable claim for readback;
// never fall through to a heavy operation or replay it from this batch.
export async function runCanonicalAdmissionBatch(jobs,{claim,work,release,now=Date.now(),uuid=()=>crypto.randomUUID(),concurrency=CANONICAL_ADMISSION_CONCURRENCY,wallNow=()=>Date.now(),maxStartMs=45000,onUnstartedRelease=async()=>false}){
  const selected=selectCanonicalAdmissionBatch(jobs,now);
  if(!Number.isSafeInteger(concurrency)||concurrency<1||concurrency>CANONICAL_ADMISSION_CONCURRENCY)throw Error("canonical_admission_concurrency");
  let cursor=0,stop=false;const results=[];const started=wallNow();
  const lane=async()=>{
    while(!stop&&cursor<selected.length&&wallNow()-started<maxStartMs){
      const job=selected[cursor++],token=uuid();
      let owned=false,outcome=null;
      try{
        owned=await claim(job,token)===true;
        if(!owned){results.push({idea_id:job.idea_id,status:"deferred"});continue;}
        outcome=await work(job,token);
        results.push({idea_id:job.idea_id,status:outcome?.verified===true?"committed":"unverified",...(outcome?.verified===true&&outcome.proof?{proof:outcome.proof}:{})});
        if(outcome?.ambiguous===true)stop=true;
      }catch{
        results.push({idea_id:job.idea_id,status:"unverified"});stop=true;
      }finally{
        if(owned){try{
          if(await release(job,token)!==true)stop=true;
          else if(outcome?.unstarted===true && outcome?.ambiguous!==true && outcome?.verified!==true){
            // Only after confirmed broker release. The callback performs an
            // exact R2 CAS; failure cannot authorize an ordinary replay.
            if(await onUnstartedRelease(job,outcome)!==true)stop=true;
            else {const result=results.find(r=>r.idea_id===job.idea_id);if(result)result.status="returned_to_preparation";}
          }
        }catch{stop=true;}}
      }
    }
  };
  await Promise.all(Array.from({length:Math.min(concurrency,selected.length)},lane));
  return {selected:selected.length,results,stopped:stop};
}

// Only explicit authenticated pre-handler rejection codes from the canonical
// Runner endpoint attest no I3 mutation. Generic 409/503/transport failures
// never authorize reopening a Submitted request.
export function canonicalAdmissionNotStarted(payload,status,token){
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(token||""))return false;
  const codes={canonical_admission_unavailable:503,canonical_admission_shape_invalid:422,
    canonical_admission_lease_unverified:409,canonical_admission_preflight_failed:409};
  return typeof payload?.error==="string"&&Object.hasOwn(codes,payload.error)&&codes[payload.error]===status;
}
