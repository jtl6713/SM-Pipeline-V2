import {productionIncidentSignal} from "./customer-production-recovery.mjs";
/**
 * Quality Agent: end-to-end Production -> Factory handoff (issue #2846).
 *
 * One durable content-level signature, not one stale status per platform.
 * This module is READ-ONLY. It reports exact evidence and names existing,
 * independently guarded recovery adapters; it does not invoke a producer,
 * release a hold, invent an image approval, schedule or publish.
 */
import {compactFanoutObservation,fingerprintFanoutObservations} from "./quality-independent-resolution.mjs";
import {isFactoryUnreviewedStatus} from "./review-package-readiness.mjs";
export const FACTORY_HANDOFF_SIGNATURE = "QA-PRODUCTION-FACTORY-E2E-2846";
export const FACTORY_HANDOFF_SCHEMA = "studio.quality.factory-handoff.1";

export const FACTORY_HANDOFF_RUNBOOK = Object.freeze([
  Object.freeze({stage:"plan",check:"Validate unique enabled destinations, request, content, owner/profile and immutable plan revision",on_failure:"repair_output_plan_or_ownership",auto_action:false}),
  Object.freeze({stage:"fanout",check:"Match each planned platform + Studio_Output_Type to exactly one canonical Platform Output",on_failure:"resume_fenced_i3_i4_only_after_exact_preflight",auto_action:"existing_zero_output_recovery_only"}),
  Object.freeze({stage:"produce",check:"Reconcile active job/lease, stalled/failed render, voiceover and variant dependencies; read back each output",on_failure:"route_existing_bounded_worker_repair",auto_action:"only_independently_proven_retries"}),
  Object.freeze({stage:"media",check:"Validate format-specific CDN media, caption, cover, selected photo manifest and exact linked gallery slides; check location, rights and watermark",on_failure:"rebuild_correct_media_and_reinspect",auto_action:"no_unverified_image_or_rights_substitution"}),
  Object.freeze({stage:"holds",check:"Respect revision, copyright, creative and provider safety holds; diagnose before considering release",on_failure:"request_authorized_hold_resolution",auto_action:false}),
  Object.freeze({stage:"factory",check:"Verify each eligible output in actual Needs Eyes server cards with canonical publish_status; reconcile stale terminal submission history and client visibility",on_failure:"repair_card_projection_or_queue_filter_then_live_verify",auto_action:"read_only_diagnostic"}),
  Object.freeze({stage:"approval",check:"Require authenticated human final-slide decisions and separate Factory approval submission with durable receipt",on_failure:"await_human_review",auto_action:false}),
  Object.freeze({stage:"terminal",check:"All planned outputs exist; every eligible sibling has complete verified media and is visible/selectable in Factory. STOP before human approval, scheduling or publishing.",on_failure:"retain_open_incident",auto_action:false}),
]);

const str = value => String(value ?? "").trim();
const nonempty = value => Boolean(str(value));
const key = (platform,type) => str(platform).toLowerCase()+"::"+str(type).toLowerCase();
const publicCdn = value => str(value).startsWith("https://media.chicagoshining.com/");
const list = value => Array.isArray(value) ? value : [];
const validNumber = value => Number.isSafeInteger(Number(value)) && Number(value) > 0;
const statusName = value => str(value).toLowerCase();
const terminalOutput = row => /^(approved for publishing|scheduled|published|skipped|cancelled|rejected)$/i.test(str(row.output_status))
  || /^(scheduled|publishing|published)$/i.test(str(row.publish_status))
  || row.published_at || row.platform_post_url;
// An approval receipt is not a successful provider publication. Keep the
// original approval and provider evidence; route failure to reconciliation,
// never to production fanout or an automatic provider retry.
const approvedPublishFailure = row =>
  /^(failed|error)$/i.test(str(row.publish_status))
  && (str(row.output_status)==="Approved for Publishing"
    || str(row.review_status)==="Approved"
    || Boolean(row.published_at || row.platform_post_url));
const unresolved = row => !terminalOutput(row) || approvedPublishFailure(row);
function incident({stage,kind,reason,output,remediation,automatic=false,more={}}) {
  return {
    kind,signature:FACTORY_HANDOFF_SIGNATURE,stage,reason,
    output_id:output?.output_number ?? null,record_id:output?.airtable_record_id ?? null,
    action:remediation, automatic_action_authorized:automatic === true,
    ...more,
  };
}
// Shared compact signature used by the ordinary sampler and exact canary.
// This is detection only; the repair adapter must independently validate media,
// ownership, locks, receipts and provider evidence.
export function matchesStaleTikTokReviewSignature(row) {
  return Boolean(row && !row.test_run_id
      &&row.output_status==="Ready for Review"&&row.review_status==="Review Sent"
      &&row.publish_status==="Not Ready"&&row.platform==="TikTok"&&row.studio_output_type==="Multi-Photo"
      &&row.render_status==="Native Photo Route"&&row.tiktok_draft_status==="Waiting for Schedule"
      &&row.auto_publish_enabled===false&&row.do_not_publish===false
      &&!row.scheduled_post_date&&!row.studio_scheduled_at&&!row.youtube_scheduled_publish_at
      &&!row.published_at&&!row.platform_post_url);
}
function nativePhoto(row) {
  return str(row.render_status)==="Native Photo Route"
    || /carousel|photo set|multi-photo|multi-image|single image/i.test(
      str(row.platform_output_type)+" "+str(row.studio_output_type));
}
// #3088: forward-only check. Do not reopen approved or historical media.
const NARRATION_FORWARD_FROM = Date.parse("2026-11-30T00:06:51Z");
const uuid = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str(value));
const rec = value => /^rec[A-Za-z0-9]{14}$/.test(str(value));
const sha256 = value => /^[0-9a-f]{64}$/.test(str(value));
function jsonObject(value) {
  try { if(typeof value==="string") value=JSON.parse(value); } catch { return null; }
  return value && typeof value==="object" && !Array.isArray(value) ? value : null;
}
export function newStoryNarrationCandidate(row) {
  return Date.parse(row?.created_at)>=NARRATION_FORWARD_FROM
    && !terminalOutput(row) && !row.test_run_id && row.review_status!=="Approved"
    && !row.production_approved_at && !row.studio_scheduled_at
    && (!row.scheduled_post_date || Number.isFinite(Date.parse(row.scheduled_post_date)))
    && !row.youtube_scheduled_publish_at
    && str(row.studio_output_type).toLowerCase()==="story"
    && str(row.output_filename).startsWith("studio-")
    && ["yes","true","1"].includes(str(row.studio_effective_voiceover_mode).toLowerCase())
    && row.render_status==="Rendered" && row.output_status==="Ready for Review";
}
export function newStoryNarrationIssue(row,parent,profile,claim) {
  if(!newStoryNarrationCandidate(row)) return null;
  const fields=jsonObject(row.error_messages);
  const receipt=jsonObject(fields?.Studio_Story_Voiceover_Receipt_JSON);
  const expected=str(profile?.platform_setup?.Default_Narration_Voice_ID);
  if(!parent || parent.id!==row.content_item_id || !rec(parent.airtable_record_id)
      || parent.content_profile_id!==row.content_profile_id
      || profile?.id!==row.content_profile_id || !expected)
    return "new_story_narration_authority_unverified";
  if(!receipt || receipt.provenance_version!==1 || receipt.state!=="verified"
      || !uuid(receipt.claim_token) || !sha256(receipt.sha256) || !sha256(receipt.fingerprint)
      || !sha256(receipt.script_sha256) || !receipt.text
      || !Number.isInteger(receipt.timeline_frames) || receipt.timeline_frames<120 || receipt.timeline_frames>450
      || receipt.url!=="https://media.chicagoshining.com/studio/previews/story-voiceover/"+parent.airtable_record_id+"/"+receipt.fingerprint+".mp3"
      || receipt.url!==fields?.Voiceover_URL)
    return "new_story_narration_receipt_unverified";
  if(receipt.voice_id!==expected || receipt.profile_id!==profile.id
      || receipt.provider_receipt?.requested_voice_id!==expected)
    return "new_story_narration_voice_mismatch";
  const provider=receipt.provider_receipt;
  if(provider?.provider!=="elevenlabs" || !sha256(provider.audio_sha256)
      || !(provider.request_id||provider.history_item_id)
      || !claim || claim.claim_token!==receipt.claim_token || claim.state!=="verified"
      || claim.content_record_id!==parent.airtable_record_id || claim.profile_id!==profile.id
      || claim.voice_id!==expected || claim.fingerprint!==receipt.fingerprint
      || claim.script_sha256!==receipt.script_sha256 || claim.timeline_frames!==receipt.timeline_frames
      || claim.normalized_sha256!==receipt.sha256
      || claim.provider_receipt?.provider!==provider.provider
      || claim.provider_receipt?.requested_voice_id!==provider.requested_voice_id
      || claim.provider_receipt?.audio_sha256!==provider.audio_sha256
      || (claim.provider_receipt?.request_id??null)!==(provider.request_id??null)
      || (claim.provider_receipt?.history_item_id??null)!==(provider.history_item_id??null))
    return "new_story_narration_claim_unverified";
  return null; // Source provenance only, not decoded final media evidence.
}
// Independently cross-check the persisted R5 byte-level result against the
// exact output and narration timeline. No status label is proof of success.
export function newStoryRenderReceiptIssue(row) {
  const bag=jsonObject(row?.error_messages);
  const narration=jsonObject(bag?.Studio_Story_Voiceover_Receipt_JSON);
  const p=jsonObject(bag?.Studio_Media_Contract_Receipt_JSON);
  const c=p?.contract, e=p?.encoded, r2=p?.r2_preview_proof;
  const driveId=str(bag?.Final_File_ID);
  if(!p || p.version!==1 || !sha256(p.sha256)
      || !Number.isSafeInteger(p.size_bytes) || p.size_bytes<=0
      || !nonempty(row.remotion_job_id) || p.job_id!==row.remotion_job_id
      || !publicCdn(row.studio_preview_url) || p.preview_url!==row.studio_preview_url
      || !driveId || p.drive_file_id!==driveId
      || !str(row.final_file_url).includes("/"+driveId+"/")
      || r2?.key!==bag?.Studio_Preview_R2_Key
      || r2?.schema!=="studio.r2-render-preview.1"
      || r2.sha256!==p.sha256 || r2.size_bytes!==p.size_bytes
      || !str(r2.key).startsWith("studio/previews/"+row.airtable_record_id+"/")
      || row.studio_preview_url!=="https://media.chicagoshining.com/"+r2.key
      || c?.story!==true || c.required_audio?.voiceover!==true
      || !sha256(c.input_source_hashes?.voiceover)
      || !Number.isInteger(c.frames) || c.frames!==Number(row.render_total_frames)
      || c.frames!==narration?.timeline_frames || c.frames<120 || c.frames>450
      || c.fps!==30 || c.seconds!==c.frames/c.fps
      || c.width!==1080 || c.height!==1920
      || e?.width!==c.width || e?.height!==c.height
      || !Number.isFinite(e?.duration_seconds) || Math.abs(e.duration_seconds-c.seconds)>0.04
      || (e.encoded_frames!=null && e.encoded_frames!==c.frames)
      || e.audio_streams!==1 || !Number.isFinite(e.peak_db) || e.peak_db<=-35
      || !Number.isFinite(e.mean_db) || e.mean_db<=-50)
    return "new_story_render_receipt_unverified";
  return null;
}

export async function verifyStoryPreviewBytes(row, readPreview) {
  if(newStoryRenderReceiptIssue(row)) return "new_story_render_receipt_unverified";
  const proof=jsonObject(jsonObject(row.error_messages).Studio_Media_Contract_Receipt_JSON);
  // At most one bounded object per scheduled sample; oversized/missing
  // objects need deeper QA and never count as byte-verified.
  if(typeof readPreview!=="function" || proof.size_bytes>32*1024*1024)
    return "new_story_preview_verification_required";
  try {
    const narration=jsonObject(jsonObject(row.error_messages).Studio_Story_Voiceover_Receipt_JSON);
    const expectedPath=/^https:\/\/media\.chicagoshining\.com\/studio\/previews\/story-voiceover\/(rec[A-Za-z0-9]{14})\/([a-f0-9]{64})\.mp3$/.exec(str(narration?.url));
    if(!expectedPath || expectedPath[2]!==narration.fingerprint || !sha256(narration.sha256))
      return "new_story_render_voiceover_input_unverified";
    const source="http://127.0.0.1:3350/internal/story-audio/"+expectedPath[1]+"/"+narration.fingerprint+"/"+narration.sha256+".mp3";
    const sourceHash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(source))),
      b=>b.toString(16).padStart(2,"0")).join("");
    if(sourceHash!==proof.contract.input_source_hashes.voiceover)
      return "new_story_render_voiceover_input_unverified";
    const bytes=await readPreview(proof.r2_preview_proof.key,proof.size_bytes);
    if(!(bytes instanceof ArrayBuffer) || bytes.byteLength!==proof.size_bytes)
      return "new_story_preview_bytes_unverified";
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),
      b=>b.toString(16).padStart(2,"0")).join("");
    return digest===proof.sha256?null:"new_story_preview_bytes_unverified";
  } catch { return "new_story_preview_bytes_unverified"; }
}
// Independent QA: explicit profile-branded geographic hashtag vocabulary.
// Do not infer market from the caption, and do not mutate reviewed copy.
const STORY_MARKET_TAGS = {
  "chicago": ["chicago","chicagoshining","choosechicago","chicagotravel","chicagogram","explorechicago","visitchicago","chicagolife"],
  "los angeles": ["la","losangeles","lashining","explorela","discoverla","visitlosangeles","losangelestravel","latravel","hollywood"],
  "new york city": ["nyc","newyork","newyorkcity","nyshining","nycshining","newyorkshining","visitnyc","explorenyc","nyctravel"],
  "miami": ["miami","miamishining","visitmiami","exploremiami","miamitravel","southbeach"],
};
export function storyMarketIssue(row,profile) {
  const market=str(profile?.market_name).toLowerCase();
  if(!profile || profile.id!==row.content_profile_id || !Object.hasOwn(STORY_MARKET_TAGS,market))
    return "story_market_authority_unverified";
  const tags=(str(row.output_caption).match(/#[A-Za-z0-9_]+/g)||[]).map(t=>t.slice(1).toLowerCase());
  return Object.entries(STORY_MARKET_TAGS).some(([city,markers])=>city!==market && tags.some(t=>markers.includes(t)))
    ? "story_foreign_market_hashtag" : null;
}
export function staleStoryQueueIssue(row,checkedAt) {
  if(!row || row.output_status!=="In Production" ||
      !(/^story$/i.test(str(row.studio_output_type)) || /^(Instagram|Facebook) Story$/i.test(str(row.platform_output_type)))) return null;
  const elapsed=Date.parse(checkedAt)-Date.parse(row.updated_at);
  if(!Number.isFinite(elapsed) || elapsed<30*60*1000 || row.final_file_url) return null;
  if(/^(Ready for Render|Waiting in Render Queue)$/i.test(str(row.render_status)) && !row.remotion_job_id)
    return "story_admission_stalled_requires_reconciliation";
  if(/^Rendering$/i.test(str(row.render_status)) && row.remotion_job_id)
    return "story_owned_render_stale_requires_status_reconciliation";
  return null;
}
async function scanNewStoryNarration(read,outputs,readPreview,checkedAt) {
  const candidates=outputs.filter(newStoryNarrationCandidate);
  if(!candidates.length) return {findings:{},preview_check:{status:"no_candidate"}};
  const ids=[...new Set(candidates.map(x=>x.airtable_record_id))];
  const parents=[...new Set(candidates.map(x=>x.content_item_id))];
  const profiles=[...new Set(candidates.map(x=>x.content_profile_id))];
  const unavailable=()=>({findings:Object.fromEntries(candidates.map(x=>[str(x.airtable_record_id),"new_story_narration_authority_unverified"])),preview_check:{status:"unavailable"}});
  if(ids.length>192 || !ids.every(rec) || !parents.every(uuid) || !profiles.every(uuid)) return unavailable();
  try {
    const [details,owners,config]=await Promise.all([
      read("platform_outputs?airtable_record_id=in.("+ids.join(",")+")&select=airtable_record_id,content_item_id,content_profile_id,created_at,output_status,review_status,publish_status,render_status,output_filename,studio_output_type,studio_effective_voiceover_mode,production_approved_at,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,published_at,platform_post_url,test_run_id,error_messages:studio_home_overview_error_messages,remotion_job_id,render_total_frames,studio_preview_url,final_file_url,output_caption&limit="+(ids.length+1)),
      read("content_items?id=in.("+parents.join(",")+")&select=id,airtable_record_id,content_profile_id&limit="+(parents.length+1)),
      read("content_profiles?id=in.("+profiles.join(",")+")&select=id,platform_setup,market_name&limit="+(profiles.length+1)),
    ]);
    if(!Array.isArray(details)||details.length!==ids.length
       || !Array.isArray(owners)||owners.length!==parents.length
       || !Array.isArray(config)||config.length!==profiles.length) return unavailable();
    const tokens=[...new Set(details.map(x=>jsonObject(jsonObject(x.error_messages)?.Studio_Story_Voiceover_Receipt_JSON)?.claim_token).filter(uuid))];
    const claims=tokens.length?await read("studio_story_narration_claims?claim_token=in.("+tokens.join(",")+")&select=claim_token,content_record_id,profile_id,voice_id,fingerprint,script_sha256,timeline_frames,state,normalized_sha256,provider_receipt&limit="+(tokens.length+1)):[];
    if(!Array.isArray(claims)||claims.length>tokens.length) return unavailable();
    const exact=(rows,key,id)=>{const found=rows.filter(x=>x[key]===id);return found.length===1?found[0]:null;};
    const result=Object.fromEntries(candidates.map(row=>{
      const detail=exact(details,"airtable_record_id",row.airtable_record_id);
      if(!detail || detail.content_item_id!==row.content_item_id || detail.content_profile_id!==row.content_profile_id
          || !newStoryNarrationCandidate(detail)) return [row.airtable_record_id,"new_story_narration_authority_unverified"];
      const token=jsonObject(jsonObject(detail.error_messages)?.Studio_Story_Voiceover_Receipt_JSON)?.claim_token;
      return [row.airtable_record_id,newStoryNarrationIssue(detail,exact(owners,"id",row.content_item_id),
        exact(config,"id",row.content_profile_id),exact(claims,"claim_token",token))
        || storyMarketIssue(detail,exact(config,"id",row.content_profile_id)) || newStoryRenderReceiptIssue(detail)];
    }));
    const eligible=details.filter(row=>Object.hasOwn(result,row.airtable_record_id) && !result[row.airtable_record_id])
      .sort((a,b)=>a.airtable_record_id.localeCompare(b.airtable_record_id));
    const tick=Math.floor(Date.parse(checkedAt)/300000);
    const chosen=eligible.length?eligible[(Number.isFinite(tick)?tick:0)%eligible.length]:null;
    let preview_check={status:chosen?"not_sampled":"no_verified_receipt_candidate"};
    if(chosen && typeof readPreview==="function") {
      const issue=await verifyStoryPreviewBytes(chosen,readPreview);
      if(issue) result[chosen.airtable_record_id]=issue;
      preview_check={status:issue?"unverified":"verified",output_record_id:chosen.airtable_record_id,
        ...(issue?{reason:issue}:{proof:"independent_r2_sha256_matches_encoded_media_receipt"})};
    }
    return {findings:result,preview_check};
  } catch { return unavailable(); }
}

function activeJob(request) {
  return /^(queued|running|rendering|processing|producing|promoting|waiting|admitted|claimed|themes|audio|images|ingest|queue_crops|crops|stamp|render)$/i
    .test(str(request?.production_job?.step || request?.production_job?.status));
}

// Record age is only an inactivity signal, not a verified lease or a render
// runtime limit. Never launch a replacement job from this diagnostic.
export function missingRenderStageIssue(row,request,checkedAt,{staleMinutes=15}={}){
  if(str(row.output_status)!=="In Production" || str(row.render_status) ||
     row.test_run_id || row.do_not_publish===true || row.review_hold_active ||
     row.safety_hold_active || terminalOutput(row) || str(row.review_status)==="Approved")return null;
  const observed=Date.parse(checkedAt);
  const progress=Date.parse(row.updated_at||row.created_at||"");
  const parentProgress=activeJob(request)?Date.parse(request?.production_job?.updated_at||""):NaN;
  const threshold=Math.max(1,Number(staleMinutes)||15)*60000;
  if(!Number.isFinite(observed)||!Number.isFinite(progress)||observed-progress<threshold)return null;
  if(activeJob(request)&&(!Number.isFinite(parentProgress)||observed-parentProgress<threshold))return null;
  return row.remotion_job_id?"missing_render_stage_owned_job_requires_reconciliation":"missing_render_stage_requires_reconciliation";
}
function planItems(request) {
  const raw=request?.output_plan;
  let parsed=raw;
  if (typeof raw==="string") {
    try {parsed=JSON.parse(raw);}catch{return null;}
  }
  if (!parsed || !Array.isArray(parsed.items)) return null;
  return parsed.items.filter(item=>item && item.enabled!==false).map(item=>({
    platform:str(item.platform),type:str(item.output_type || item.studio_output_type),
  }));
}
const unique = items => new Set(items.map(x=>key(x.platform,x.type))).size===items.length;

/**
 * Inspects an exact content. "Missing proof" is never inferred as "verified".
 * gallerySlides and factoryCards may be omitted; the result then explicitly
 * lacks gallery/Factory proof instead of reporting a false all-clear.
 *
 * The terminal state is Ready for *human* Factory approval. It is never an
 * automatic production approval/publish/schedule permission.
 */
export function assessProductionFactoryHandoff({
  request,outputs,gallerySlides=null,factoryCards=null,requestDestinations=null,
  activeSubmissionIds=[],verifiedMediaEvidence=null,
  narrationFindings=null,checkedAt=new Date().toISOString(),
}={}) {
  const at=checkedAt;
  const report={
    schema:FACTORY_HANDOFF_SCHEMA,signature:FACTORY_HANDOFF_SIGNATURE,
    request_id:str(request?.airtable_record_id)||null,
    content_item_id:str(request?.promoted_content_item_id)||null,
    checked_at:at,status:"unavailable",stage:"plan",
    expected_count:null,actual_count:null,linked_count:null,ready_count:0,findings:[],
    terminal:"await_human_factory_approval",stop_before_factory_approval:true,
    publishing_authorized:false,schedule_actions:0,publish_actions:0,
  };
  if (!request || !Array.isArray(outputs)) {
    report.findings.push(incident({stage:"plan",kind:"production_factory_handoff",reason:"canonical_request_or_output_inventory_unavailable",remediation:"Retry bounded canonical read; never infer zero outputs"}));
    return report;
  }
  if (request.test_run_id || request.production_job?.test_run_id) {
    report.status="excluded_test";return report;
  }
  const plan=planItems(request);
  if (!plan || !plan.length || plan.some(x=>!x.platform||!x.type)||!unique(plan)||plan.length>24) {
    report.status="blocked";report.stage="plan";
    report.findings.push(incident({stage:"plan",kind:"production_factory_handoff",reason:"invalid_or_duplicate_output_plan",remediation:"Repair exact plan/ownership with user before any output creation"}));
    return report;
  }
  report.expected_count=plan.length;
  // Earliest false-success signature: Production says Promoted / completed
  // but has no canonical linked Content owner at all. Never treat this as
  // 0 outputs successfully validated, and never create output records from
  // an unowned request. An active Submitted job remains in-progress.
  if (!str(request.promoted_content_item_id)) {
    report.actual_count=0;report.stage="fanout";
    const step=statusName(request.production_job?.step||request.production_job?.status);
    const unfinished= str(request.request_status)==="Submitted"
      && !["done","failed","escalated","error","complete"].includes(step);
    const job=request.production_job||{};
    const progress=Date.parse(job.updated_at||"");
    const observed=Date.parse(at);
    const staleLibrary=unfinished && step==="stamp"
      && job.schema_version==="studio.production-job.1" && job.route==="uploaded:photo_sequence"
      && job.detail==="Waiting for complete committed platform destination handoff"
      && /^origin=autonomous cited_trend=library(?:\r?\n|$)/.test(str(request.production_notes))
      && Number.isFinite(progress) && Number.isFinite(observed) && observed-progress>=30*60*1000;
    if(staleLibrary){
      // A missing promoted backlink is not proof that no outputs exist.
      // Independent QA identifies stalled handoff; only Becky may recover it.
      report.actual_count=null;report.status="repair_required";
      report.findings.push(incident({stage:"fanout",kind:"production_factory_handoff",
        reason:"automatic_library_destination_handoff_stale",
        remediation:"Verify exact typed Idea/request/content ownership and reverse destination receipts, then use guarded Becky fanout recovery; preserve existing output identities and holds. Verify media and Factory separately.",
        more:{retry_authorized:false,preserve_existing_outputs:true,preserve_existing_holds:true}}));
      return report;
    }
    report.status=unfinished?"in_progress":"repair_required";
    report.findings.push(incident({
      stage:"fanout",kind:"production_factory_handoff",
      reason:"production_content_promotion_not_reconciled",
      remediation:"Reconcile original Idea / Production Request ownership, completed job and content link; only a fenced I3/I4 fanout may create missing outputs after exact readback",
    }));
    return report;
  }
  const canonical=list(outputs).filter(x=>!x.test_run_id);
  report.actual_count=canonical.length;
  if (canonical.length>24) {
    report.status="blocked";
    report.findings.push(incident({stage:"fanout",kind:"production_factory_handoff",reason:"output_inventory_exceeds_bounded_plan",remediation:"Reconcile duplicates and source ownership; do not automatically create outputs"}));
    return report;
  }
  // The live production_requests table has NO content_profile_id column.
  // Its source profile must be obtained by a separate exact parent/idea
  // identity verification before any mutating repair. Detect cross-profile
  // leakage among the existing child outputs without inventing that column.
  const observedProfiles=new Set(canonical.map(x=>str(x.content_profile_id)).filter(Boolean));
  if (canonical.some(x=>request.promoted_content_item_id && str(x.content_item_id)!==str(request.promoted_content_item_id))
      || canonical.some(x=>request.content_profile_id && str(x.content_profile_id)!==str(request.content_profile_id))
      || observedProfiles.size>1) {
    report.status="blocked";report.stage="fanout";
    report.findings.push(incident({stage:"fanout",kind:"production_factory_handoff",reason:"wrong_content_or_profile_ownership",remediation:"Quarantine cross-profile media/outputs and reconcile exact links before production"}));
    return report;
  }
  const byKey=new Map();
  for (const row of canonical) {
    const name=key(row.platform,row.studio_output_type);
    if (!byKey.has(name)) byKey.set(name,[]);
    byKey.get(name).push(row);
  }
  const intended=new Set(plan.map(x=>key(x.platform,x.type)));
  for (const [identity,rows] of byKey) {
    if (!intended.has(identity)||rows.length!==1) {
      report.findings.push(incident({stage:"fanout",kind:"production_factory_handoff",reason:"unexpected_or_duplicate_platform_output",output:rows[0],remediation:"Reconcile exact plan, duplicate output and any provider identity before retry",more:{count:rows.length}}));
    }
  }
  const missing=plan.filter(x=>!(byKey.get(key(x.platform,x.type))||[]).length);
  for(const item of missing) {
    report.findings.push(incident({stage:"fanout",kind:"production_factory_handoff",reason:"planned_output_missing",remediation:"Hold at Production. If exact I3/I4 fanout is only partially committed, resume the original request under its guarded owner and canonical readback; never create a replacement request or use the zero-only healer on a partial set.",more:{platform:item.platform,output_type:item.type,existing_worker:"original I3/I4 partial-fanout continuation (zero-only healer is NOT eligible)"}}));
  }
  // #3094: independent PRO links, not just existing PO types. Miami #11903
  // existed as a PO with a reciprocal owner reference while the authoritative
  // PRO.platform_output_id was null. A PO-only census would falsely clear it.
  if(request.output_plan?.schema_version==="item4.output-plan.1") {
    if(!uuid(request.id) || !Array.isArray(requestDestinations)) {
      report.findings.push(incident({stage:"fanout",kind:"production_factory_handoff",
        reason:"committed_destination_inventory_unavailable",
        remediation:"Retry canonical PRO inventory; never infer complete fanout from PO count alone"}));
    } else {
      const enabled=requestDestinations.filter(p=>p?.enabled===true);
      report.linked_count=enabled.filter(p=>Boolean(p.platform_output_id)).length;
      const seen=new Set();
      if(enabled.length!==plan.length || enabled.some(p=>{
        const token=key(p.platform,p.output_type);
        if(seen.has(token)||p.production_request_id!==request.id)return true;
        seen.add(token);return false;
      })) report.findings.push(incident({stage:"fanout",kind:"production_factory_handoff",
        reason:"enabled_request_output_plan_mismatch",
        remediation:"Reconcile the exact enabled PRO set against every planned destination"}));
      for(const item of plan) {
        const pro=enabled.filter(p=>key(p.platform,p.output_type)===key(item.platform,item.type));
        if(pro.length!==1)continue;
        const p=pro[0], matched=canonical.find(o=>o.id===p.platform_output_id);
        if(matched&&matched.platform===p.platform&&matched.studio_output_type===p.output_type
           &&matched.content_item_id===request.promoted_content_item_id
           &&p.content_item_id===request.promoted_content_item_id)continue;
        const orphan=(byKey.get(key(item.platform,item.type))||[])[0];
        if(!orphan)continue; // missing-PO finding is already recorded for this destination
        report.findings.push(incident({stage:"fanout",kind:"production_factory_handoff",
          reason:"planned_output_unlinked_or_misowned",output:orphan,
          remediation:"Reconcile exact existing PO inverse identity with its PRO FK; never duplicate an orphaned PO",
          more:{platform:item.platform,output_type:item.type,
            production_request_output_record_id:p.airtable_record_id,
            linked_output_id:p.platform_output_id||null}}));
      }
    }
  }
  if (report.findings.length) {
    report.stage="fanout";
    // A parked stamp is not active fanout indefinitely. Preserve the
    // unresolved 30-minute stamp reconciliation contract.
    const stampProgress=Date.parse(request.production_job?.updated_at||"");
    const observedAt=Date.parse(at);
    const staleStamp=str(request.production_job?.step)==="stamp" &&
      Number.isFinite(stampProgress) && Number.isFinite(observedAt) &&
      observedAt-stampProgress>=30*60000;
    report.status=activeJob(request) && !staleStamp ? "in_progress" : "repair_required";
    return report;
  }
  // #4632: parent activity must not mask completed siblings. Keep the
  // existing fanout/ownership fences above, but classify each destination.
  // An unfinished sibling is normal during active production; a completed
  // artifact with missing review metadata still needs immediate attention.
  const producerActive=activeJob(request);
  let pendingProduction=0;
  report.pending_production_count=0;
  const cards=Array.isArray(factoryCards) ? new Map(factoryCards.map(x=>[str(x.id||x.airtable_record_id),x])) : null;
  const active=new Set(activeSubmissionIds.map(str));
  let missingProof=false, alreadyPastFactory=0;
  for (const dest of plan) {
    const row=byKey.get(key(dest.platform,dest.type))[0];
    if(approvedPublishFailure(row)) {
      report.findings.push(incident({stage:"publish",kind:"production_factory_handoff",
        reason:"approved_publication_failed_requires_reconciliation",output:row,
        remediation:"Reconcile exact provider attempt, existing publication evidence, rights and current media revision via the guarded publishing recovery path; preserve original approval and any hold; no blind retry or new production fanout"}));
      continue;
    }
    // #3159: an old date or approval is evidence, not a valid render or
    // permission to replay. Diagnose these conflicts before the generic
    // terminal/production checks, without modifying any canonical field.
    const story = str(row.studio_output_type)==="Story" ||
      /^(Instagram|Facebook) Story$/i.test(str(row.platform_output_type));
    const noProviderEvidence = !row.published_at && !row.platform_post_url;
    const priorApproval = str(row.review_status)==="Approved" ||
      str(row.output_status)==="Approved for Publishing" || Boolean(row.production_approved_at);
    const legacyDate = Boolean(row.scheduled_post_date);
    const studioDate = Boolean(row.studio_scheduled_at || row.youtube_scheduled_publish_at);
    if(story && noProviderEvidence &&
       /^(blocked|failed|error)$/i.test(str(row.render_status)) &&
       (priorApproval || legacyDate || studioDate || /^(ready to publish|scheduled|ready to schedule)$/i.test(str(row.publish_status)))) {
      report.findings.push(incident({stage:"produce",kind:"production_factory_handoff",
        reason:"blocked_story_lifecycle_conflict_requires_reconciliation",output:row,
        remediation:"Reconcile exact original narration attempt, production approval and legacy versus canonical scheduling evidence before any recovery admission; preserve original approval and dates, no blind reset, synthesis or provider retry",
        more:{approval_evidence_present:priorApproval,legacy_schedule_present:legacyDate,
          canonical_schedule_present:studioDate,preserve_existing_approval:true,preserve_existing_schedule:true}}));
      continue;
    }
    if(noProviderEvidence && str(row.output_status)==="Ready for Review" &&
       str(row.review_status)==="Approved" && str(row.render_status)==="Rendered" &&
       row.auto_publish_enabled===true && legacyDate && studioDate) {
      report.findings.push(incident({stage:"factory",kind:"production_factory_handoff",
        reason:"approved_rendered_sibling_lifecycle_drift",output:row,
        remediation:"Recover exact original approved artifact and lifecycle history; preserve approval and schedule evidence, verify artifact identity, never re-render or reapprove a sibling automatically",
        more:{preserve_existing_approval:true,preserve_existing_schedule:true,preserve_existing_artifact:true}}));
      continue;
    }
    const staleIssue=staleStoryQueueIssue(row,at);
    if(staleIssue) {
      report.findings.push(incident({stage:"produce",kind:"production_factory_handoff",reason:staleIssue,output:row,
        remediation:staleIssue==="story_owned_render_stale_requires_status_reconciliation"
          ?"Reconcile the exact existing renderer job and its final artifact via R5; never relaunch an owned job"
          :"Reconcile canonical source, admission claim and governor state via Becky; never clear an ambiguous claim or reset a paid attempt",
        more:{retry_authorized:false}}));
      continue;
    }
    if(terminalOutput(row)) {
      alreadyPastFactory++;
      continue; // do not rewind approved/published siblings
    }
    const narrationIssue=narrationFindings?.[str(row.airtable_record_id)];
    if(newStoryNarrationCandidate(row) && narrationIssue) {
      report.findings.push(incident({stage:"media",kind:"production_factory_handoff",reason:narrationIssue,output:row,
        remediation:"Verify current canonical profile, durable narration claim and exact source; route to existing guarded producer/Quality Agent reconciliation, never automatically retry an ambiguous paid attempt or change approval/publication state"}));
      continue;
    }
    const problem=statusName(row.output_status)==="failed" || /^(failed|blocked|error)$/i.test(str(row.render_status))
      || /^(failed|error)$/i.test(str(row.publish_status));
    if(problem){
      report.findings.push(incident({stage:"produce",kind:"production_factory_handoff",reason:"generation_or_render_failed",output:row,remediation:"Diagnose exact typed job/asset/voiceover error; use existing bounded producer/render recovery and verify public result, never restart a provider publish"}));
      continue;
    }
    const missingStage=missingRenderStageIssue(row,request,at);
    if(missingStage){
      report.findings.push(incident({stage:"produce",kind:"production_factory_handoff",reason:missingStage,output:row,
        remediation:"Reconcile canonical source, producer lease, render identity and last meaningful stage event. Resume only the missing stage through the existing producer; never relaunch an owned job.",
        more:{last_record_change:row.updated_at||row.created_at||null,render_job_present:Boolean(row.remotion_job_id),retry_authorized:false}}));
      continue;
    }
    const artifactReady= nativePhoto(row)
      ? str(row.output_status)==="Ready for Review" && publicCdn(row.studio_preview_url)
      : str(row.render_status)==="Rendered" && nonempty(row.final_file_url);
    if(producerActive && !artifactReady){
      pendingProduction++;
      report.pending_production_count=pendingProduction;
      continue;
    }
    if(!nonempty(row.output_caption)){
      report.findings.push(incident({stage:"media",kind:"production_factory_handoff",reason:"missing_output_caption",output:row,remediation:"Generate and source-verify correct city/profile caption before human review"}));
      continue;
    }
    if(nativePhoto(row)){
      const expected=Number(row.selected_clip_count)||0;
      if(!validNumber(expected)||!publicCdn(row.studio_preview_url)||!publicCdn(row.thumbnail_url)){
        report.findings.push(incident({stage:"media",kind:"production_factory_handoff",reason:"native_selected_assets_or_public_preview_missing",output:row,remediation:"Rebuild correct source images, watermark, dimensions and public CDN preview/cover; do not substitute a cover for slides"}));
        continue;
      }
      const slides=gallerySlides && Object.prototype.hasOwnProperty.call(gallerySlides,str(row.output_number))
        ? gallerySlides[str(row.output_number)] : null;
      // C9 carousel_slides are mandatory for Instagram carousels and Facebook
      // photo sets, but TikTok Multi-Photo is a different native manifest.
      // Never invent C9 rows for TikTok to make an unrelated gallery pass.
      const requireC9Gallery=["Instagram","Facebook"].includes(str(row.platform))
        && expected>1;
      if (requireC9Gallery) {
        if(slides==null){missingProof=true;}
        else if(!Array.isArray(slides)||slides.length<expected||slides.some(x=>x.deleted_from_carousel
          ||!publicCdn(x.final_image_url??x.fields?.["Final Image URL"])
          ||x.media_status==="Error"||x.fields?.Asset_4x5_Public_Status==="Error")) {
          report.findings.push(incident({stage:"media",kind:"production_factory_handoff",reason:"canonical_gallery_missing_or_unready",output:row,remediation:"Create/repair exact owned ordered native slides; verify CDN bytes, selected manifest, aspect ratio, topic/location/rights/branding; keep publishing held during repair"}));
          continue;
        }
      } else if (str(row.platform)==="TikTok" && (!Array.isArray(slides)||slides.length===0)) {
        // The compact scan has no typed TikTok image array. Ask the exact
        // TikTok review preflight to verify it rather than falsely fail C9.
        missingProof=true;
      } else if (slides==null) missingProof=true;
      // Image final approval is a separate *human* decision. Never change
      // Approved For Final or Shared Asset Approved as an automated repair.
    } else if (!nonempty(row.final_file_url)||!publicCdn(row.thumbnail_url)) {
      report.findings.push(incident({stage:"media",kind:"production_factory_handoff",reason:"video_final_or_public_cover_missing",output:row,remediation:"Resume guarded render, verify audio, MP4 bytes/cover/captions and source location; no automatic review or publishing"}));
      continue;
    }
    if(row.do_not_publish===true || row.review_hold_active || row.safety_hold_active){
      report.findings.push(incident({stage:"holds",kind:"production_factory_handoff",reason:"unresolved_publish_or_creative_safety_hold",output:row,remediation:"Verify precise hold owner/reason and corrected package; require explicit authorized release, never clear automatically"}));
      continue;
    }
    if(str(row.output_status)!=="Ready for Review"||!isFactoryUnreviewedStatus(row.review_status)||str(row.publish_status)!=="Not Ready"){
      report.findings.push(incident({stage:"factory",kind:"production_factory_handoff",reason:"review_handoff_status_mismatch",output:row,remediation:"Run existing pre-Factory review-readiness gate and CAS/readback; do not set approval, schedule or publish fields"}));
      continue;
    }
    // #2915: candidate only. The bounded executor must reload exact proof,
    // provider evidence, ownership and current media before changing anything.
    if(matchesStaleTikTokReviewSignature(row)) {
      report.findings.push(incident({stage:"factory",kind:"production_factory_handoff",
        reason:"stale_tiktok_waiting_schedule_blocks_review",output:row,
        remediation:"Run guarded verified-native repair: exact owned current media and provider absence, CAS clear only stale TikTok draft flag, read back; verify Factory visibility and stop at human approval",
        more:{repair_signature:"QA-TIKTOK-STALE-SCHEDULE-RFR-v1",adapter:"recoverOneVerifiedNativeReview"}}));
      continue;
    }
    if (cards) {
      const card=cards.get(str(row.airtable_record_id));
      if(!card){
        report.findings.push(incident({stage:"factory",kind:"production_factory_handoff",reason:"canonical_ready_output_missing_from_needs_eyes",output:row,remediation:"Trace server Factory classification then UI profile/search/pagination and historical failed-approval fences; repair the filter/projection, not the canonical output status"}));
        continue;
      }
      if(card.publish_status!=="Not Ready"||card.review_package_ready===false){
        report.findings.push(incident({stage:"factory",kind:"production_factory_handoff",reason:"factory_card_publication_or_readiness_projection_mismatch",output:row,remediation:"Preserve canonical Publish_Status on factoryCardFromRow and review_package_ready; rerun exact-ID Factory GET and browser historical-receipt recovery"}));
        continue;
      }
      if(active.has(str(row.airtable_record_id))){
        report.findings.push(incident({stage:"factory",kind:"production_factory_handoff",reason:"active_approval_submission_requires_reconciliation",output:row,remediation:"Check the exact durable Factory batch/claim before a new attempt; do not clear an active submission"}));
        continue;
      }
    } else missingProof=true;
    // Existence of an https image URL or a C9 row does not independently
    // prove public bytes, creative location, permitted source, 4:5/9:16
    // dimensions, branding, or video sound. Keep deep QA UNKNOWN until an
    // authenticated image/video validator returns exact output evidence.
    const proof=verifiedMediaEvidence && typeof verifiedMediaEvidence==="object"
      ? verifiedMediaEvidence[str(row.output_number)] : null;
    const required=["cdn_bytes_verified","topic_location_verified",
      "rights_verified","branding_verified","aspect_ratio_verified"];
    if(!nativePhoto(row))required.push("audio_verified");
    if(!proof || !required.every(k=>proof[k]===true)) missingProof=true;
    report.ready_count++;
  }
  // An exhausted producer with unresolved outputs remains a real incident,
  // even when the active Production tile excludes failed renders. A completed
  // or already-approved package is not reopened solely by an old parent label.
  if (/^(blocked|failed|error|escalated)$/i.test(str(request.production_job?.step))
      && report.ready_count+alreadyPastFactory<plan.length
      && canonical.some(row=>!terminalOutput(row))) {
    report.findings.push(incident({stage:"produce",kind:"production_factory_handoff",
      reason:"unresolved_producer_terminal_failure",remediation:"Keep this failure in the Quality Agent queue; reconcile exact renderer and durable narration/source receipts, then prove actual Factory handoff before closing",
      more:{repair_signature:"QA-PRODUCTION-ESCALATION-VISIBILITY-v1",producer_step:str(request.production_job.step),automatic_retry_authorized:false}}));
  }
  if(report.findings.length){
    const order=["produce","media","holds","factory","publish"];
    report.findings.sort((a,b)=>order.indexOf(a.stage)-order.indexOf(b.stage));
    report.stage=report.findings[0].stage;report.status="repair_required";
  } else if (pendingProduction>0) {
    report.stage="produce";report.status="in_progress";
  } else if (missingProof) {
    report.stage="verification";report.status="verification_required";
  } else if (alreadyPastFactory===plan.length) {
    report.stage="complete";report.status="past_factory_review";
    report.terminal="no_quality_reapproval_needed";
    report.stop_before_factory_approval=true;
  } else {
    report.stage="approval";report.status="awaiting_human_factory_approval";
  }
  return report;
}

/**
 * Small read-only projection audit fed by actual Factory rows. No extra DB
 * calls. Catches "ready on server, missing in card" before a browser refresh.
 */
export function auditFactoryCardProjection(sourceRows,needsEyesCards){
  const cards=new Map(list(needsEyesCards).map(x=>[str(x.id),x]));
  return list(sourceRows).filter(x=>x?.kind==="output"
      && x.output_status==="Ready for Review"&&isFactoryUnreviewedStatus(x.review_status)
      && x.publish_status==="Not Ready"&&x.do_not_publish===false
      && x.review_package_ready===true
      && !x.review_hold_active&&!x.safety_hold_active
      && !x.scheduled_at&&!x.published_at&&!x.platform_post_url)
    .flatMap(x=>{
      const card=cards.get(str(x.id));
      if(!card)return [incident({stage:"factory",kind:"production_factory_handoff",reason:"factory_ready_output_not_in_needs_eyes",output:{airtable_record_id:x.id,output_number:x.output_id},remediation:"Inspect Factory lane admission, R2 pins, profile and pagination; never modify canonical status to simulate review eligibility"})];
      if(card.publish_status!=="Not Ready")return [incident({stage:"factory",kind:"production_factory_handoff",reason:"factory_card_publish_status_dropped",output:{airtable_record_id:x.id,output_number:x.output_id},remediation:"Pass through canonical publish_status in factoryCardFromRow; verify browser old-batch reconciliation"})];
      return [];
    });
}

/**
 * Bounded, read-only Supabase Quality Agent sampler. Two indexed, narrow
 * production-family reads; it never enumerates the full platform_outputs
 * catalog or pulls big JSONB media manifests. Exact linked-slide/CDN proofs
 * are a separate deep preflight; absence of that evidence is NOT a pass.
 *
 * 'read' is the existing authenticated server-side Supabase REST adapter.
 * This sampler never runs from an untrusted public browser.
 */
function observedProductionIncidents(requests,outputs,checkedAt){
  const now=Date.parse(checkedAt),at=v=>{const n=Date.parse(v);return Number.isSafeInteger(n)&&n>0&&n<=now?n:null;};
  return requests.flatMap(r=>{
    const j=r.production_job,h=r.handoff;
    if(!["Promoted","Submitted"].includes(r.request_status)||r.request_test||!j||j.paused===true||j.heal?.recovery_class==="owner_hold")return [];
    const current=outputs.filter(o=>o.content_item_id===r.promoted_content_item_id&&!o.test_run_id);
    const pending=current.filter(o=>["In Production","Ready for Render","Rendering"].includes(o.output_status));
    const terminal=["blocked","failed","error","escalated"].includes(j.step);
    // Only a typed matching canonical entry receipt supplies the actual SLA
    // clock. Output creation is separate age evidence, never an SLA pass.
    const entered=h?.schema==="studio.idea-production-entry.1"&&h.source==="canonical_promoted_complete_fanout"&&h.request_id===r.airtable_record_id?at(h.entered_production_at):null;
    if(!terminal&&(!entered||now-entered<30*60000||!pending.length))return [];
    if(!pending.length&&current.length)return [];
    const known=current.map(o=>o.output_number).filter(n=>Number.isSafeInteger(n)&&n>0);
    const times=pending.map(o=>at(o.created_at)).filter(x=>x!==null);
    const reason=/voiceover.*(?:claim|attempt).*reconciliation|uncertain|receipt/i.test(String(j.error||""))?"side_effect_reconciliation_required":
      /location|rights|license|media|source/i.test(String(j.error||""))?"media_or_rights_verification_required":terminal?"producer_blocked":"factory_target_exceeded";
    const signal=productionIncidentSignal({requestId:r.airtable_record_id,job:j,reason,enteredAt:entered,oldestOutputAt:times.length?Math.min(...times):null,
      outputNumbers:known.length<=20?known:[],now,source:"quality_scan"});
    return signal?[signal]:[];
  });
}
export async function scanRecentProductionFactoryHandoffs({
  read,readPreview,limit=4,checkedAt=new Date().toISOString(),scope="recent",retainedTargets=[],onTechnicalCandidates=null,onFanoutObservations=null,onProductionIncidents=null,
}={}) {
  if(typeof read!=="function") throw Error("authoritative Supabase read required");
  const n=Math.max(1,Math.min(8,Number(limit)||4));
  const failureScope=scope==="unresolved_oldest"||scope==="unresolved_newest";
  const recoveredScope=scope==="recovered_oldest"||scope==="recovered_newest";
  const fanoutScope=scope==="fanout_recovered_oldest"||scope==="fanout_recovered_newest";
  const retainedScope=scope==="retained_cases";
  if(scope!=="recent"&&!failureScope&&!recoveredScope&&!fanoutScope&&!retainedScope)throw Error("unknown handoff scan scope");
  if(retainedScope&&(!Array.isArray(retainedTargets)||!retainedTargets.length||retainedTargets.length>n||new Set(retainedTargets).size!==retainedTargets.length||!retainedTargets.every(id=>/^rec[A-Za-z0-9]{14}$/.test(id))))throw Error("invalid exact retained Quality targets");
  const scopeName=retainedScope?"exact_retained_quality_cases":fanoutScope?"completed_automatic_library_fanout_recoveries":recoveredScope?"completed_becky_recoveries":failureScope?"unresolved_production_requests":"latest_ready_production_requests";
  const requests=await read(retainedScope?("production_requests?airtable_record_id=in.("+retainedTargets.join(",")+")&select=id,airtable_record_id,promoted_content_item_id,request_status,production_notes,output_plan,production_job,updated_at,handoff:publish_status->Studio_Production_Handoff_Receipt,request_test:publish_status->>Test_Run_ID&limit="+n):("production_requests?request_status="+(fanoutScope?"eq.Promoted":"in.(Promoted,Submitted)")
    // Every stalled I3/I4 photo-sequence handoff is a Quality candidate, not only library cited-trend jobs.
    // Miami 2026-12-12: the ordinary origin=autonomous request had 6 enabled destinations but only 3 links.
    +(failureScope?"&or=(production_job->>step.in.(blocked,failed,error,escalated),and(production_job->>step.eq.stamp,production_job->>route.eq.uploaded%3Aphoto_sequence,production_job->>updated_at.lt."+encodeURIComponent(new Date(Date.parse(checkedAt)-30*60*1000).toISOString())+"))":recoveredScope?"&production_job->>step=eq.done&production_job->heal->>resolved_at=not.is.null&output_plan_status=eq.Ready":fanoutScope?"&production_job->>step=eq.done&output_plan_status=eq.Ready&promoted_content_item_id=not.is.null&publish_status->>Studio_Approval_Recovery_Last_Attempt_At=not.is.null&publish_status->>Studio_Approval_Recovery_Error=is.null&production_notes=like."+encodeURIComponent("origin=autonomous cited_trend=library*"):"&output_plan_status=eq.Ready")
    +"&select=id,airtable_record_id,promoted_content_item_id,"
    +"request_status,production_notes,output_plan,production_job,updated_at,handoff:publish_status->Studio_Production_Handoff_Receipt,request_test:publish_status->>Test_Run_ID"
    +"&order="+(fanoutScope?"publish_status->>Studio_Approval_Recovery_Last_Attempt_At":recoveredScope?"production_job->heal->>resolved_at":"updated_at")+"."+(scope.endsWith("_oldest")?"asc":"desc")+",id.asc&limit="+n));
  if(!Array.isArray(requests)||requests.length>n||retainedScope&&(requests.some(r=>!retainedTargets.includes(r.airtable_record_id))||new Set(requests.map(r=>r.airtable_record_id)).size!==requests.length))throw Error("handoff request inventory unavailable");
  // Exact historical targets may have been intentionally cancelled or returned
  // to draft. Do not treat them as active production or fetch their children.
  const activeRequests=retainedScope?requests.filter(r=>["Promoted","Submitted"].includes(r.request_status)):requests;
  const inspect=(request,details)=>retainedScope&&!activeRequests.includes(request)?{
    request_id:request.airtable_record_id,content_item_id:request.promoted_content_item_id??null,
    status:"verification_required",stage:"holds",expected_count:null,actual_count:null,linked_count:null,ready_count:0,
    findings:[incident({stage:"holds",kind:"production_factory_handoff",reason:"retained_request_not_currently_in_production",remediation:"Keep deliberate draft/cancelled or other non-production state; Judy must verify owner-authorized disposition without resuming."})],
    terminal:"requires_owner_disposition",publishing_authorized:false,
  }:assessProductionFactoryHandoff({request,...details});
  const ids=[...new Set(activeRequests.map(r=>str(r.promoted_content_item_id)).filter(x=>
    /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(x)))];
  if(!ids.length) {
    if(typeof onProductionIncidents==="function")onProductionIncidents(observedProductionIncidents(activeRequests,[],checkedAt));
    const reports=requests.map(request=>inspect(request,{
      outputs:[],gallerySlides:null,factoryCards:null,checkedAt,
    }));
    return {
      schema:FACTORY_HANDOFF_SCHEMA,signature:FACTORY_HANDOFF_SIGNATURE,
      status:"ok",checked_at:checkedAt,scanned:reports.length,
      findings:reports.flatMap(r=>r.findings.map(item=>({...item,
        request_id:r.request_id,content_item_id:r.content_item_id}))),
      incomplete_count:reports.filter(r=>r.status==="repair_required"||r.status==="blocked").length,
      verification_required_count:reports.filter(r=>r.status==="verification_required").length,
      reports:reports.map(r=>({request_id:r.request_id,content_item_id:r.content_item_id,
        status:r.status,stage:r.stage,expected_count:r.expected_count,
        actual_count:r.actual_count,linked_count:r.linked_count,ready_count:r.ready_count,pending_production_count:r.pending_production_count??0,
        terminal:r.terminal,publishing_authorized:false})),
      scope:scopeName, 
      note:"No linked content owner in sampled requests; verify promotion before any fanout repair",
    };
  }
  const outputLimit=8*24+1;
  const outputs=await read("platform_outputs?content_item_id=in.("+ids.join(",")+")"
    +"&select=id,airtable_record_id,output_number,content_item_id,content_profile_id,"
    +"platform,studio_output_type,platform_output_type,output_status,"
    +"render_status,review_status,publish_status,do_not_publish,auto_publish_enabled,tiktok_draft_status,"
    +"output_caption,studio_preview_url,thumbnail_url,final_file_url,updated_at,remotion_job_id,"
    +"selected_clip_count,scheduled_post_date,studio_scheduled_at,created_at,output_filename,studio_effective_voiceover_mode,"
    +"published_at,platform_post_url,test_run_id,youtube_scheduled_publish_at,production_approved_at"
    +"&order=output_number.desc.nullslast&limit="+outputLimit);
  if(!Array.isArray(outputs)) throw Error("handoff output inventory unavailable");
  if(outputs.length>=outputLimit)
    throw Error("handoff output inventory truncated; status unknown, not all-clear");
  // Native FK inventory: never clear production based only on output
  // existence. This includes orphaned outputs with a missing PRO link.
  const typedRequests=activeRequests.filter(r=>r.output_plan?.schema_version==="item4.output-plan.1");
  const proRequestIds=[...new Set(typedRequests.map(r=>r.id).filter(uuid))];
  const proLimit=8*24+1;
  let requestDestinations=[];
  if(proRequestIds.length) {
    requestDestinations=await read("production_request_outputs?production_request_id=in.("+proRequestIds.join(",")+")"
      +"&select=id,airtable_record_id,production_request_id,content_item_id,platform_output_id,platform,output_type,enabled"
      +"&limit="+proLimit);
    if(!Array.isArray(requestDestinations)||requestDestinations.length>=proLimit)
      throw Error("PRO inventory unavailable/truncated; no fanout all-clear");
  }
  if(typeof onProductionIncidents==="function")onProductionIncidents(observedProductionIncidents(activeRequests,outputs,checkedAt));
  const narration=await scanNewStoryNarration(read,outputs,readPreview,checkedAt);
  const narrationFindings=narration.findings;
  const reports=requests.map(request=>inspect(request,{
    narrationFindings,checkedAt,
    requestDestinations:request.output_plan?.schema_version==="item4.output-plan.1"&&uuid(request.id)
      ?requestDestinations.filter(p=>p.production_request_id===request.id):null,
    outputs:outputs.filter(x=>str(x.content_item_id)===str(request.promoted_content_item_id)),
    gallerySlides:null,factoryCards:null,
  }));
  // Independent Quality correlation only; no additional canonical read or
  // public log payload. Keep exact typed plan/PO/PRO identities internal.
  if(typeof onFanoutObservations==="function")onFanoutObservations(await fingerprintFanoutObservations(requests.map((request,i)=>
    !activeRequests.includes(request)?null:compactFanoutObservation(request,outputs.filter(x=>str(x.content_item_id)===str(request.promoted_content_item_id)),
      requestDestinations.filter(p=>p.production_request_id===request.id),reports[i])).filter(Boolean)));
  // Internal opt-in correlation from the existing bounded canonical rows only.
  // Do not put output UUIDs / job identities in the public report or logs.
  if(typeof onTechnicalCandidates==="function")onTechnicalCandidates(outputs.flatMap(output=>{
    const owner=requests.find(request=>request.promoted_content_item_id===output.content_item_id);
    return owner&&uuid(output.id)&&typeof output.remotion_job_id==="string"?
      [{requestId:owner.airtable_record_id,contentId:output.content_item_id,outputId:output.id,recordId:output.airtable_record_id,jobId:output.remotion_job_id}]:[];
  }));
  const findings=reports.flatMap(report=>report.findings.map(row=>({
    ...row,content_item_id:report.content_item_id,request_id:report.request_id,
  })));
  return {
    schema:FACTORY_HANDOFF_SCHEMA,signature:FACTORY_HANDOFF_SIGNATURE,
    status:"ok",checked_at:checkedAt,scanned:reports.length,
    incomplete_count:reports.filter(r=>r.status==="repair_required"||r.status==="blocked").length,
    verification_required_count:reports.filter(r=>r.status==="verification_required").length,
    findings:findings.slice(0,80),
    story_preview_verification:narration.preview_check,
    reports:reports.map(r=>({
      request_id:r.request_id,content_item_id:r.content_item_id,
      status:r.status,stage:r.stage,expected_count:r.expected_count,
      actual_count:r.actual_count,linked_count:r.linked_count,ready_count:r.ready_count,pending_production_count:r.pending_production_count??0,
      terminal:r.terminal,publishing_authorized:false,
    })),
    scope:scopeName,
    note:"Native slide/CDN byte and Factory browser visibility require exact second-stage verification; they are not treated as clear from a compact scan",
  };
}


// #2873: distinguish an already staged legacy draft gallery from a missing
// gallery. The old #2294 receipts are candidate-media records, NOT proof of
// bytes, rights, branding, creative suitability, or human approval.
export const LEGACY_NATIVE_DRAFT_SIGNATURE = "QA-NATIVE-GALLERY-LEGACY-DRAFT-INCOMPLETE-v1";
const recordId = /^rec[A-Za-z0-9]{14}$/;
const nativeCdn = /^https:\/\/media\.chicagoshining\.com\/studio\/previews\/[A-Za-z0-9_./-]+\.(?:jpe?g|png|webp)$/i;
const linkEquals = (link,value) => Array.isArray(link) && link.length===1 && link[0]===value;
const clipUrl = clip => str(clip?.url || clip?.src);

export function assessLegacyNativeDraft(row, slides, request) {
  const unavailable = reason => ({matched:false,reason,automatic_action_authorized:false});
  const n=Number(row?.selected_clip_count), bag=row?.error_messages||{};
  const selected=row?.selected_assets, source=selected?.selected_clips, render=row?.render_clip_list;
  const expectedType=row?.platform==="Facebook"?"Facebook Photo Set":
    row?.platform==="Instagram"?"Instagram Carousel":null;
  if(!expectedType||row.platform_output_type!==expectedType||!recordId.test(str(row.airtable_record_id))
     ||!recordId.test(str(request?.airtable_record_id))||request.request_status!=="Promoted"
     ||request.production_job?.step!=="done"||request.variant_status!=="Ready"
     ||request.variant_manifest?.complete!==true||row.content_item_id!==request.promoted_content_item_id
     ||selected?.authority!=="studio_owner_uploaded_exact_source"
     ||selected?.production_request_record_id!==request.airtable_record_id
     ||selected?.aspect_ratio!=="4:5"||!["", "4:5"].includes(str(row.aspect_ratio))
     ||row.output_status!=="Ready for Review"||row.render_status!=="Native Photo Route"
     ||!["","Pending","Pending Review","Review Sent"].includes(str(row.review_status))
     ||!["","Not Ready"].includes(str(row.publish_status))
     ||row.do_not_publish!==false||row.auto_publish_enabled!==false
     ||["test_run_id","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at",
         "published_at","platform_post_url","platform_publish_response","platform_publish_response_text",
         "publish_asset_url"].some(k=>Boolean(row[k]))
     ||["Studio_Render_Review_Hold_Active","Factory_Review_Handoff_Safety_Hold_At",
         "SM_2618_Creative_QA_Hold","SM_Factory_Supabase_Approval_Receipt",
         "Publish_Locked_At","Publish_Started_At","Platform_Post_ID","Platform_Media_ID",
         "IG_Carousel_Parent_Container_ID","Publish_Attempt_Count","Studio_Publish_Attempt_Count",
         "Studio_Publish_Dispatch_Count","Studio_Publish_Dispatch_At"].some(k=>Boolean(bag[k])))
    return unavailable("legacy_draft_exact_identity_or_safety_unverified");
  const old=bag.SM_Native_Gallery_Preflight_Hold_2294;
  if(old?.issue_number!==2294||old?.verification_status!=="not_yet_verified"
     ||old?.publishing_authorized!==false)
    return unavailable("no_unverified_legacy_receipt");
  if(!Number.isSafeInteger(n)||n<2||n>10||!Array.isArray(source)||source.length!==n
     ||!Array.isArray(render)||render.length!==n||!Array.isArray(slides)||slides.length!==n)
    return unavailable("legacy_draft_count_mismatch");
  const imageIds=new Set(), mediaIds=new Set(), slideIds=new Set();
  for(let i=0;i<n;i++) {
    const c=source[i], r=render[i], s=slides[i], f=s?.fields||{};
    const receipt=f.SM_Native_Gallery_Draft_Repair_2294;
    const url=clipUrl(c), media=str(c?.media_asset_record_id), drive=str(c?.google_drive_file_id);
    if(s?.deleted_from_carousel!==false||!str(s.airtable_record_id)||slideIds.has(s.airtable_record_id)
       ||Number(s.current_order)!==i+1||Number(f["Slide Number"])!==i+1
       ||!linkEquals(f["Platform Output"],row.airtable_record_id)
       ||!linkEquals(f.PO_Output_ID,row.output_number)
       ||Number(c?.order)!==i+1||Number(r?.order)!==i+1
       ||c?.aspect_ratio!=="4:5"||!nativeCdn.test(url)||clipUrl(r)!==url
       ||f["Final Image URL"]!==url||f.Asset_4x5_Public_URL!==url
       ||!recordId.test(media)||!drive||f.Asset_Family_Key!==media||f["Google Drive File ID"]!==drive
       ||f["Approved For Final"]!==false||f.Shared_Asset_Approved!==false
       ||f["Review Status"]==="Final Approved"||f.Asset_4x5_Public_Status!=="Ready"
       ||receipt?.output_number!==row.output_number||receipt?.slide_order!==i+1
       ||receipt?.source_asset!==media||receipt?.variant_drive_file_id!==drive
       ||receipt?.publishing_authorized!==false||receipt?.final_creative_approved!==false
       ||imageIds.has(url)||mediaIds.has(media))
      return unavailable("legacy_draft_order_provenance_or_approval_changed");
    slideIds.add(s.airtable_record_id);imageIds.add(url);mediaIds.add(media);
  }
  return {matched:true,signature:LEGACY_NATIVE_DRAFT_SIGNATURE,
    output_id:row.output_number,record_id:row.airtable_record_id,existing_draft_slides:n,
    missing_caption:!nonempty(row.output_caption),missing_typed_aspect_ratio:!nonempty(row.aspect_ratio),
    review_handoff_missing:row.review_status!=="Review Sent",
    legacy_media_proof_unverified:true,automatic_action_authorized:false,
    next_action:"verify_existing_draft_media_and_reconcile_exact_revision",
    preserve_existing_slides:true,requires_human_approval:true,publishing_authorized:false};
}

// Protected/server-only exact diagnostic, independent of recent-scan order.
// The caller supplies authenticated read access. No database or media writes.
export async function scanExactLegacyNativeDraft({read,requestId}={}) {
  if(typeof read!=="function"||!recordId.test(str(requestId)))throw Error("exact native draft request required");
  const requests=await read("production_requests?airtable_record_id=eq."+requestId
    +"&select=airtable_record_id,promoted_content_item_id,request_status,variant_status,variant_manifest,production_job,output_plan&limit=2");
  if(!Array.isArray(requests)||requests.length!==1||requests[0].airtable_record_id!==requestId)
    throw Error("exact native draft request inventory unavailable");
  const request=requests[0],contentId=str(request.promoted_content_item_id);
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(contentId))throw Error("exact content owner unavailable");
  const rows=await read("platform_outputs?content_item_id=eq."+contentId
    +"&select=airtable_record_id,output_number,content_item_id,content_profile_id,platform,studio_output_type,platform_output_type,"
    +"output_status,render_status,review_status,publish_status,do_not_publish,auto_publish_enabled,test_run_id,"
    +"scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,published_at,platform_post_url,"
    +"platform_publish_response,platform_publish_response_text,publish_asset_url,aspect_ratio,output_caption,"
    +"selected_clip_count,selected_assets,render_clip_list,error_messages,studio_preview_url,thumbnail_url&limit=25");
  if(!Array.isArray(rows)||rows.length>=25||rows.some(row=>row.content_item_id!==contentId))
    throw Error("exact output inventory unavailable");
  const plan=planItems(request);
  if(!plan||!unique(plan)||plan.length!==rows.length
     ||new Set(rows.map(row=>key(row.platform,row.studio_output_type))).size!==rows.length
     ||rows.some(row=>!plan.some(item=>key(item.platform,item.type)===key(row.platform,row.studio_output_type)))
     ||new Set(rows.map(row=>str(row.content_profile_id))).size!==1
     ||rows.some(row=>!str(row.content_profile_id)))
    throw Error("exact output plan or profile mismatch");
  const results=[];
  for(const row of rows) {
    if(!["Facebook","Instagram"].includes(row.platform)||!validNumber(row.output_number)) continue;
    const slides=await read("carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs."
      +encodeURIComponent(JSON.stringify([row.output_number]))
      +"&select=airtable_record_id,current_order,deleted_from_carousel,fields&order=current_order.asc&limit=12");
    if(!Array.isArray(slides))throw Error("exact slide inventory unavailable");
    results.push(assessLegacyNativeDraft(row,slides,request));
  }
  return {request_id:requestId,content_item_id:contentId,results,
    approval_actions:0,schedule_actions:0,publish_actions:0};
}

