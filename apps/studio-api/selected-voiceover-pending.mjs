import { timedScriptFromNotes, ideaTimedScriptReady, exactVoiceoverText } from "./idea-timed-script.mjs";
import { exactSelectedVoIds, selectedVoCandidate, selectedVoMarkerMatches, selectedVoRevisionMatches, selectedVoSceneIdsMatch } from "./selected-voiceover-intake.mjs";

const ID = /^rec[A-Za-z0-9]{14}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const SELECTED_VO_PENDING = "Studio_Selected_VO_Pending";
export const PENDING_SELECT = "airtable_record_id,content_profile_id,candidate_title,idea_summary,status,payload,created_at,updated_at,production_mode,production_source";
const fail = message => Object.assign(new Error(message), {status:409});
const actor = a => String(a?.user?.record_id || "");
const org = a => String(a?.organization?.record_id || "");
const email = a => String(a?.email || "").trim().toLowerCase();
const scope = row => "idea_candidates?airtable_record_id=eq." + encodeURIComponent(row.airtable_record_id) + "&content_profile_id=eq." + encodeURIComponent(row.content_profile_id);
export function selectedVoIntentMatches(p, authorization, ids, ideaId, profileId) {
  return p?.schema === "studio.selected-vo.pending.1" && p.status === "queued" && UUID.test(String(p.id || "")) &&
    (p.selection_revision === undefined || p.selection_revision === p.id) &&
    ID.test(actor(authorization)) && ID.test(org(authorization)) && p.actor_id === actor(authorization) && p.organization_id === org(authorization) &&
    p.actor_email === email(authorization) && p.idea_id === ideaId && p.profile_id === profileId &&
    Array.isArray(p.selected_ids) && p.selected_ids.length === ids.length && p.selected_ids.every((id,i)=>id===ids[i]);
}
export function buildSelectedVoIntent({idea, authorization, ids, profileId, id, now, orderedSelection = true}) {
  if (!selectedVoCandidate(idea.fields) || !ID.test(idea.id) || !ID.test(profileId) || !UUID.test(id) ||
      !authorization.authorized || !authorization.permissions?.ideas_promote || !authorization.permissions?.production_configure ||
      !ID.test(actor(authorization)) || !ID.test(org(authorization)) || !email(authorization))
    throw fail("Selected-photo request is not authorized for this Idea.");
  const exact = exactSelectedVoIds(idea.fields, ids);
  return {schema:"studio.selected-vo.pending.1",id,status:"queued",idea_id:idea.id,profile_id:profileId,
    actor_id:actor(authorization),organization_id:org(authorization),actor_email:email(authorization),
    selected_ids:exact, ...(orderedSelection ? {selection_revision:id} : {}), queued_at:now,attempts:0,reason:"awaiting_capacity"};
}
// Receipts are subordinate to the existing pending intent, never a queue or
// a partial Production manifest. Compare JSON semantically (jsonb key order).
function canonicalJson(value) {
  if (Array.isArray(value)) return value.map(canonicalJson);
  if (value && typeof value === "object")
    return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonicalJson(value[key])]));
  return value;
}
export function selectedVoPreparationEqual(a,b) {
  return JSON.stringify(canonicalJson(a))===JSON.stringify(canonicalJson(b));
}
export function selectedVoPreparationReceipts(intent, requestId) {
  if (!intent?.selection_revision || intent.selection_revision!==intent.id || !ID.test(requestId))
    throw fail("Selected-photo preparation revision is not verified.");
  const p=intent.preparation;
  if (p===undefined) return [];
  if (p?.schema!=="studio.selected-vo.preparation.1" || p.revision!==intent.selection_revision ||
      p.request_id!==requestId || !Array.isArray(p.assets) || p.assets.length>intent.selected_ids.length ||
      p.assets.some((a,i)=>a?.media_asset_record_id!==intent.selected_ids[i] || a.order!==i+1 ||
        !a.id || !a.google_drive_file_id || a.media_kind!=="photo" || a.authoritative_storage!=="google_drive"))
    throw fail("Selected-photo preparation receipt does not match the draft and ordered selection.");
  return p.assets;
}
export function appendSelectedVoPreparation(intent,requestId,asset) {
  const assets=selectedVoPreparationReceipts(intent,requestId);
  if (asset?.media_asset_record_id!==intent.selected_ids[assets.length] || asset.order!==assets.length+1 ||
      !asset.id || !asset.google_drive_file_id || asset.media_kind!=="photo" || asset.authoritative_storage!=="google_drive")
    throw fail("Selected-photo preparation receipt is out of order or unverified.");
  return {...intent, preparation:{schema:"studio.selected-vo.preparation.1",revision:intent.selection_revision,
    request_id:requestId,assets:[...assets,asset]}};
}
export function selectedVoPreparedAssetMatches(asset, identity) {
  return Boolean(asset && identity && asset.media_asset_record_id===identity.media_asset_record_id &&
    asset.order===identity.order && asset.google_drive_file_id===identity.google_drive_file_id &&
    (asset.source_google_drive_file_id||null)===(identity.source_google_drive_file_id||null) &&
    asset.mime_type===identity.mime_type && (asset.size_bytes||null)===(identity.size_bytes||null) &&
    (asset.description||null)===(identity.description||null));
}
export async function writeSelectedVoIntent(env, rest, row, next, {releasePhotoWait = false, productionRoute = null, automaticSource = null} = {}) {
  if (!row.updated_at || !row.payload) throw fail("Idea revision is unavailable; reopen Manage.");
  const prior=row.payload[SELECTED_VO_PENDING];
  // Only the same blocked revision may be resumed across a re-armed wait (#5272).
  if (releasePhotoWait && (!["Waiting","Ready"].includes(row.payload.Studio_Photo_Wait_Status) ||
      (prior && !(prior.status==="blocked" && prior.id===next.id && prior.selection_revision===next.id)) ||
      next.status!=="queued" || next.selection_revision!==next.id))
    throw fail("Photo wait changed; reopen Manage.");
  // Record the exact effective route in the same CAS as the first durable queue intent.
  // Retry/checkpoint writers do not own or replace the configuration.
  if (productionRoute && (next.status!=="queued" || row.payload[SELECTED_VO_PENDING]?.status==="queued" ||
      productionRoute.content_type!=="Vertical Short Video" || !Array.isArray(productionRoute.platforms) ||
      !productionRoute.platforms.length || new Set(productionRoute.platforms).size!==productionRoute.platforms.length ||
      productionRoute.platforms.some(p=>typeof p!=="string" || !p.trim())))
    throw fail("Selected-photo production route is not verified.");
  if(automaticSource && (prior||next.status!=="queued"||next.empty_draft?.schema!=="studio.selected-vo-empty-draft.1"||
      next.empty_draft.arming_revision!==row.payload.Studio_Idea_Arming_Receipt?.selection_revision||
      automaticSource.schema!=="studio.automatic-selected-vo-source.1"||automaticSource.intent_id!==next.id||
      automaticSource.source_revision!==row.updated_at||!selectedVoPreparationEqual(automaticSource.selected_ids,next.selected_ids)||
      !selectedVoPreparationEqual(automaticSource.collected_ids,next.selected_ids)||automaticSource.excluded_ids?.length!==0))
    throw fail("Automatic selected-photo draft source is not verified.");
  const payload={...row.payload,[SELECTED_VO_PENDING]:next,
    ...(automaticSource?{Studio_Automatic_Selected_VO_Source:automaticSource}:{}),
    ...(productionRoute ? {Production_Content_Type:productionRoute.content_type,Production_Target_Platforms:productionRoute.platforms} : {}),
    ...(releasePhotoWait ? {Studio_Photo_Wait_Status:"Not Needed"} : {})};
  const saved = await rest(env, scope(row) + "&updated_at=eq." + encodeURIComponent(row.updated_at) + "&select=" + PENDING_SELECT, {
    method:"PATCH",body:{payload,updated_at:new Date().toISOString()},headers:{Prefer:"return=representation"},
  });
  const actual=saved?.[0]?.payload?.[SELECTED_VO_PENDING];
  if (!Array.isArray(saved) || saved.length!==1 || saved[0].airtable_record_id!==row.airtable_record_id ||
      saved[0].content_profile_id!==row.content_profile_id || saved[0].status!==row.status ||
      saved[0].production_mode!==row.production_mode || saved[0].production_source!==row.production_source ||
      (releasePhotoWait && saved[0].payload.Studio_Photo_Wait_Status!=="Not Needed") ||
      (productionRoute && (saved[0].payload.Production_Content_Type!==productionRoute.content_type ||
        !selectedVoPreparationEqual(saved[0].payload.Production_Target_Platforms,productionRoute.platforms))) ||
      !actual || ["schema","id","status","idea_id","profile_id","actor_id","organization_id","actor_email","reason","attempts","selection_revision","queued_at","next_attempt_at","last_attempt_at","admission_detail"].some(key=>actual[key]!==next[key]) ||
      (next.recovery_probe && (actual.recovery_probe?.schema!==next.recovery_probe.schema || actual.recovery_probe?.intent_id!==next.recovery_probe.intent_id || actual.recovery_probe?.token!==next.recovery_probe.token)) ||
      !selectedVoPreparationEqual(actual.automatic_recovery,next.automatic_recovery) ||
      actual.last_service_status!==next.last_service_status ||
      !selectedVoPreparationEqual(actual.empty_draft,next.empty_draft) ||
      (automaticSource&&!selectedVoPreparationEqual(saved[0].payload.Studio_Automatic_Selected_VO_Source,automaticSource)) ||
      !selectedVoPreparationEqual(actual.preparation,next.preparation) ||
      !selectedVoPreparationEqual(actual.preparation_failure,next.preparation_failure) ||
      !Array.isArray(actual.selected_ids) || actual.selected_ids.length!==next.selected_ids.length ||
      actual.selected_ids.some((id,i)=>id!==next.selected_ids[i]))
    throw fail("Idea changed while saving the selected-photo request; reopen Manage.");
  return saved[0];
}
// The pending intent remains the sole pre-acceptance owner. Cooldowns live
// in the same receipt, not a second queue. Known temporary dependencies get
// six attempts; unknown failures retain the existing bounded three attempts.
const TRANSIENT_ADMISSION = new Set(["broker_timeout","broker_transport_unavailable","broker_http_unavailable","broker_unavailable"]);
const TRANSIENT_STATUS = new Set([408,425,429,502,503,504]);

/**
 * Owner-reviewed original stills can bypass only the *repeat* AI overlay
 * screening at watermark-preparation time. The source was already admitted
 * into the catalog, and the exact same ordered selection, Drive masters,
 * original job revision and authenticated actor must match a durable release.
 * This does not mean a watermark was applied or authorize publication.
 */
export function selectedVoOwnerReviewedSource(intent, {assetId, order, driveId, catalogEligible, catalogOverlayHold} = {}) {
  const release=intent?.operator_overlay_release;
  const ids=intent?.selected_ids, drives=release?.source_drive_ids;
  const index=Number(order)-1;
  if (intent?.status!=="queued" || release?.schema!=="studio.selected-vo-operator-overlay-release.1"
    || release?.actor_id!==intent.actor_id || release?.selection_revision!==intent.selection_revision
    || release?.idea_id!==intent.idea_id || release?.profile_id!==intent.profile_id
    || !Number.isFinite(Date.parse(String(release.approved_at||"")))
    || !Array.isArray(ids) || !Array.isArray(release.selected_ids) || !Array.isArray(drives)
    || ids.length<2 || ids.length>10 || drives.length!==ids.length
    || release.selected_ids.length!==ids.length
    || ids.some((id,i)=>id!==release.selected_ids[i])
    || !Number.isInteger(index) || index<0 || index>=ids.length
    || ids[index]!==assetId || !driveId || drives[index]!==driveId
    || catalogEligible!==true || catalogOverlayHold===true) return false;
  return true;
}

const PREPARATION_FAILURES = new Set(["visual_screen_unavailable","overlay_review","asset_policy_rejected","watermark_service_failed","prepared_asset_changed","checkpoint_unconfirmed","preparation_incomplete","asset_missing","asset_profile_mismatch","asset_rights_unverified","asset_new_media_required","request_ownership_conflict","request_review_unverified"]);
// Runner currently sends inconclusive screening as 422, just like an actual
// detected overlay. Retry only fixed known service/response failure evidence;
// an ambiguous visual observation or detected overlay still requires review.
export function selectedVoWatermarkFailure(error) {
  const status=Number(error?.status||0), message=String(error?.message||"");
  if (status===422 && /Asset held for third-party overlay review \(review\):\s*QA-ASSET-THIRD-PARTY-OVERLAY: REVIEW \[none\]; (?:Visual screening unavailable or inconclusive|Invalid visual-screen response|Invalid visual-screen decision|Invalid visual-screen indicator|Contradictory or unexplained clean screen|Missing evidence for blocked screen); frames_checked=\d+\.?/i.test(message))
    return {code:"visual_screen_unavailable",status:503};
  if (status===422 && /Asset held for third-party overlay review/i.test(message)) return {code:"overlay_review",status:409};
  return {code:"watermark_service_failed",status:status>=400&&status<=599?status:503};
}
const reviewAssetName = value => typeof value==="string" ? value.replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,120) : "";
export function selectedVoPreparationError(code, assetId, status=409, assetName="") {
  if (!PREPARATION_FAILURES.has(code)) code="preparation_incomplete";
  const id=ID.test(String(assetId||""))?assetId:null;
  const name=id?reviewAssetName(assetName):"";
  return Object.assign(new Error("Selected-photo preparation: "+code+(name?" ("+name+")":"")),{status,selectedVoFailure:{code,asset_id:id,...(name?{asset_name:name}:{})}});
}
function verifiedPreparationFailure(intent, failure) {
  if (!PREPARATION_FAILURES.has(failure?.code)) return null;
  const asset_id=Array.isArray(intent?.selected_ids)&&intent.selected_ids.includes(failure.asset_id)?failure.asset_id:null;
  const name=asset_id?reviewAssetName(failure.asset_name):"";
  return {code:failure.code,asset_id,position:asset_id?intent.selected_ids.indexOf(asset_id)+1:null,...(name?{asset_name:name}:{})};
}
const REVIEW_ADMISSION = new Set(["invalid_lease_identity","shared_admission_not_configured","broker_redirect_rejected","broker_auth_denied","broker_request_rejected","broker_receipt_invalid"]);
export function selectedVoRetryDecision(intent,{status=0,admissionReason=null,leaseLost=false,nowMs=Date.now()}={}) {
  const revisionBound=Boolean(intent?.selection_revision);
  const attempts=Number(intent?.attempts||0)+1;
  const known=TRANSIENT_ADMISSION.has(admissionReason)||TRANSIENT_STATUS.has(status)||leaseLost;
  const terminalReview=status>=400&&status<500&&!(revisionBound&&known);
  const limit=revisionBound&&known?6:3;
  const blocked=terminalReview||attempts>=limit;
  const reason=terminalReview?"review_required":
    revisionBound&&blocked?"service_recovery_exhausted":admissionReason?"admission_unavailable":"service_retry";
  const nextAttempt=revisionBound&&!blocked?new Date(nowMs+Math.min(30,2**Math.min(5,attempts-1))*60000).toISOString():null;
  return {reason,blocked,attempts,admissionDetail:TRANSIENT_ADMISSION.has(admissionReason)?admissionReason:null,nextAttempt};
}
// #4615: a single additional recovery epoch for explicitly identified transient
// service faults. The same intent, actor, order and revision remain authoritative.
// Unknown failures and creative/policy review remain blocked.
// Only a full, ordered checkpoint may resume the same empty draft. No partial
// prep, changed script, second request, or new script writer is permitted.
function preparedRequest(intent) {
  const id=intent?.preparation?.request_id;
  if (!id || intent.preparation_failure || intent.admission_detail || intent.last_service_status!==503 ||
      !Array.isArray(intent.selected_ids) || intent.selected_ids.length<2 || intent.selected_ids.length>10) return null;
  try {
    const receipts=selectedVoPreparationReceipts(intent,id);
    return receipts.length===intent.selected_ids.length &&
      new Set(receipts.map(a=>a.google_drive_file_id)).size===receipts.length ? id : null;
  } catch { return null; }
}

export function verifiedPreparedDraft(intent,idea,requests) {
  const requestId=preparedRequest(intent), ids=intent?.selected_ids;
  const fields=idea?.fields, draft=requests?.[0]?.fields, notes=draft?.Production_Notes;
  if (!requestId || (intent.automatic_recovery && intent.automatic_recovery.prepared_request_id!==requestId) || !Array.isArray(requests) || requests.length!==1 || requests[0]?.id!==requestId ||
      !fields || !draft || idea.id!==intent.idea_id || fields.Candidate_Status!=="Generated" ||
      fields.Studio_Production_Mode!=="automatic" || fields.Studio_Production_Source!=="idea" ||
      !selectedVoCandidate(fields) || fields.Studio_Selected_VO_Receipt ||
      !selectedVoPreparationEqual(fields["Production Requests"],[requestId]) || fields.Production_Request?.length ||
      !selectedVoPreparationEqual(draft.Idea_Candidate,[idea.id]) ||
      !selectedVoPreparationEqual(fields.Content_Profile,[intent.profile_id]) ||
      !Array.isArray(draft.Content_Profile) ||
      (draft.Content_Profile.length && !selectedVoPreparationEqual(draft.Content_Profile,[intent.profile_id])) ||
      draft.Master_Content_Type!=="Vertical Short Video" || draft.Submitted_At ||
      draft.Active!==true || draft.Test_Run_ID || draft.Request_Status!=="Draft" ||
      draft.Promoted_Content_Item?.length || draft.Studio_Output_Plan_Status!=="Needs Plan" ||
      draft.Studio_Master_Asset_Status!=="None" || draft.Studio_Master_Assets_JSON!=="[]" ||
      !["","{}"].includes(draft.Studio_Production_Job_JSON) ||
      draft.Script_Mode!=="Force exact" || draft.Voiceover_Mode!=="Yes" ||
      !selectedVoMarkerMatches(notes,ids) || !selectedVoRevisionMatches(notes,intent.id))return false;
  const timeline=timedScriptFromNotes(notes);
  return ideaTimedScriptReady(timeline) && selectedVoSceneIdsMatch(timeline,ids,true) &&
    exactVoiceoverText(timeline)===draft.Requested_Script;
}

export function exhaustedSelectedVoRecovery(intent, nowMs=Date.now()) {
  if(intent?.status!=="blocked" || intent.reason!=="service_recovery_exhausted" ||
      intent.selection_revision!==intent.id || !UUID.test(String(intent.id||"")) ||
      intent.automatic_recovery || intent.attempts!==6 || (intent.preparation && !preparedRequest(intent)) || intent.recovery_probe ||
      intent.operator_overlay_release || !Number.isFinite(Date.parse(intent.last_attempt_at||"")) ||
      nowMs-Date.parse(intent.last_attempt_at)<30*60000) return null;
  const failure=intent.preparation_failure;
  if(failure && !["visual_screen_unavailable","watermark_service_failed"].includes(failure.code))return null;
  const prepared=preparedRequest(intent);
  const confirmedTransient=prepared || TRANSIENT_ADMISSION.has(intent.admission_detail) ||
    (TRANSIENT_STATUS.has(intent.last_service_status) && ["visual_screen_unavailable","watermark_service_failed"].includes(failure?.code));
  if(!confirmedTransient)return null;
  const at=new Date(nowMs).toISOString();
  return {...intent,status:"queued",reason:"service_retry",attempts:prepared?intent.attempts:0,next_attempt_at:at,
    automatic_recovery:{schema:"studio.selected-vo-recovery.1",...(prepared?{prepared_request_id:prepared}:{}),intent_id:intent.id,rearmed_at:at,prior_attempts:intent.attempts,
      prior_last_attempt_at:intent.last_attempt_at,prior_admission_detail:intent.admission_detail||null,prior_service_status:intent.last_service_status||null}};
}
export async function recoverExhaustedSelectedVo(env,{rest,shape,authorize,verify,now=Date.now}) {
  if(typeof verify!=="function")return {examined:0};
  const rows=await rest(env,"idea_candidates?status=eq.Generated&payload->Studio_Selected_VO_Pending->>status=eq.blocked&payload->Studio_Selected_VO_Pending->>reason=eq.service_recovery_exhausted&payload->Studio_Selected_VO_Pending->>automatic_recovery=is.null&select="+PENDING_SELECT+"&order=updated_at.asc&limit=20");
  if(!Array.isArray(rows))throw Error("selected_vo_recovery_inventory_unavailable");
  for(const row of rows){
    const prior=row.payload?.[SELECTED_VO_PENDING],next=exhaustedSelectedVoRecovery(prior,now());
    if(!next)continue;
    try{
      const idea=shape(row),fields=idea.fields;
      const prepared=next.automatic_recovery.prepared_request_id;
      if(!selectedVoCandidate(fields)||fields.Studio_Selected_VO_Receipt||fields.Production_Request?.length||
          (prepared?!selectedVoPreparationEqual(fields["Production Requests"],[prepared]):fields["Production Requests"]?.length))continue;
      const ids=exactSelectedVoIds(fields,prior.selected_ids),links=fields.Content_Profile;
      if(!Array.isArray(links)||links.length!==1||links[0]!==prior.profile_id)continue;
      const auth=await authorize(prior.actor_email);
      if(!auth?.authorized||!auth.permissions?.ideas_promote||!auth.permissions?.production_configure||
          !selectedVoIntentMatches(next,auth,ids,idea.id,links[0])||!await verify(row,idea,auth,ids,prepared?prior:null))continue;
      // The existing CAS is the only queue writer; the next minute uses the
      // existing governor and admission route. No request or render is created here.
      await writeSelectedVoIntent(env,rest,row,next);
      return {examined:1,status:"rearmed",reason:"service_retry"};
    }catch(error){console.warn("SELECTED_VO_EXHAUSTED_RECOVERY_4615",row.airtable_record_id,Number(error?.status||0));}
  }
  return {examined:0};
}
// One bounded, due candidate per attempt. Never let a cooling-down row at the
// head prevent unrelated due work. The shared Runner lease remains the only
// heavy-work admission authority.
export async function runSelectedVoPending(env, {rest, shape, authorize, execute, verifyRecovery, onAccepted, now=Date.now,
    excludeIdeaId=null,exactIntent=null}) {
  const nowMs=now(), dueAt=new Date(nowMs).toISOString();
  const dueFilter="&or=(payload->Studio_Selected_VO_Pending->>next_attempt_at.is.null,payload->Studio_Selected_VO_Pending->>next_attempt_at.lte."+encodeURIComponent(dueAt)+")";
  if(excludeIdeaId!==null&&!ID.test(excludeIdeaId))throw Error("selected_vo_follow_on_identity_invalid");
  if(exactIntent&&(!ID.test(exactIntent.idea_id||"")||!ID.test(exactIntent.profile_id||"")||
      !UUID.test(exactIntent.id||"")||excludeIdeaId))return {examined:0,status:"unverified"};
  const exact=exactIntent?"&airtable_record_id=eq."+encodeURIComponent(exactIntent.idea_id)+"&payload->Studio_Selected_VO_Pending->>id=eq."+encodeURIComponent(exactIntent.id):"";
  const exclusion=excludeIdeaId?"&airtable_record_id=neq."+encodeURIComponent(excludeIdeaId):"";
  const rows = await rest(env,"idea_candidates?payload->Studio_Selected_VO_Pending->>status=eq.queued"+dueFilter+exclusion+exact+"&select="+PENDING_SELECT+"&order=updated_at.asc&limit=1");
  if (!Array.isArray(rows)||rows.length>1) throw Error("selected_vo_pending_inventory_unavailable");
  // The ordinary minute owns exhausted-recovery discovery. A follow-on never
  // adds that read and never re-enters the accepted Idea, even on stale data.
  if (!rows.length) return (excludeIdeaId||exactIntent)?{examined:0,status:"idle"}:recoverExhaustedSelectedVo(env,{rest,shape,authorize,verify:verifyRecovery,now});
  const row=rows[0], p=row.payload?.[SELECTED_VO_PENDING];
  if(exactIntent&&(row.airtable_record_id!==exactIntent.idea_id||p?.id!==exactIntent.id||p.profile_id!==exactIntent.profile_id||p.status!=="queued"))
    return {examined:0,status:"unverified"};
  if(excludeIdeaId&&row.airtable_record_id===excludeIdeaId)return {examined:0,status:"unverified"};
  // Defensive due check even if a storage adapter returns a stale result.
  if (p?.next_attempt_at && !Number.isFinite(Date.parse(p.next_attempt_at))) return {examined:1,status:"unverified",reason:"invalid_retry_receipt"};
  if (p?.next_attempt_at && Date.parse(p.next_attempt_at)>nowMs) return {examined:0,status:"cooldown"};
  const finish=async (reason,blocked,attempts=p?.attempts||0,admissionDetail=null,nextAttempt=null,failure=null,serviceStatus=null)=>{
    if(exactIntent)return {examined:1,status:"deferred",reason};
    const fresh=await rest(env,scope(row)+"&select="+PENDING_SELECT+"&limit=2");
    if (!Array.isArray(fresh)||fresh.length!==1) return {examined:1,status:"unverified"};
    const current=fresh[0].payload?.[SELECTED_VO_PENDING];
    // Stale cron completion must not replace a new authorization or a newer
    // retry outcome, but a checkpoint added by the same attempt survives.
    if (!current || current.id!==p?.id || current.status!=="queued" || current.queued_at!==p?.queued_at ||
        current.attempts!==p?.attempts || current.last_attempt_at!==p?.last_attempt_at || current.next_attempt_at!==p?.next_attempt_at)
      return {examined:1,status:"changed"};
    const preparation_failure=verifiedPreparationFailure(current,failure)||current.preparation_failure;
    await writeSelectedVoIntent(env,rest,fresh[0],{...current,status:blocked?"blocked":"queued",reason,attempts,admission_detail:admissionDetail,last_attempt_at:new Date(now()).toISOString(),next_attempt_at:nextAttempt,last_service_status:TRANSIENT_STATUS.has(serviceStatus)?serviceStatus:null,...(preparation_failure?{preparation_failure}:{})});
    return {examined:1,status:blocked?"blocked":"queued",reason,next_attempt_at:nextAttempt};
  };
  const retry=options=>{
    const decision=selectedVoRetryDecision(p,{...options,nowMs:now()});
    return finish(decision.reason,decision.blocked,decision.attempts,decision.admissionDetail,decision.nextAttempt,options.failure,options.status);
  };
  try {
    const idea=shape(row);
    if (!p || !ID.test(String(p.idea_id||"")) || !ID.test(String(p.actor_id||"")) ||
        typeof p.actor_email!=="string" || !p.actor_email || p.idea_id!==idea.id || !selectedVoCandidate(idea.fields))
      return finish("idea_changed",true);
    const ids=exactSelectedVoIds(idea.fields,p.selected_ids);
    const profile=idea.fields.Content_Profile;
    if (!Array.isArray(profile)||profile.length!==1||profile[0]!==p.profile_id)
      return finish("idea_changed",true);
    const authorization=await authorize(p.actor_email);
    if (!authorization?.authorized || !authorization.permissions?.production_configure || !authorization.permissions?.ideas_promote ||
        !selectedVoIntentMatches(p,authorization,ids,idea.id,profile[0]))
      return finish("authorization_changed",true);
    const execution=await execute(p,authorization);
    const response=execution?.response??execution;
    const result=await response.json();
    if (response.status===202 && result?.pending_admission===true) {
      const reason=result.admission_reason;
      if (reason==="capacity_or_circuit"||reason==="production_paused"||reason==="recovery_probe_unconfirmed")
        return finish(reason==="production_paused"?"production_paused":"awaiting_capacity",false,p.attempts||0,reason);
      if (REVIEW_ADMISSION.has(reason))
        return finish("admission_configuration_requires_review",true,p.attempts||0,reason);
      return retry({admissionReason:reason||"unknown"});
    }
    if (response.status===202 && result?.automatic_selected_media===true && result?.queued===true) {
      // execute has settled (including its intake lease release). The durable
      // Ready queue remains the fallback; a failed wake must never retry intake.
      let continuationSafe=false;
      if(typeof onAccepted==="function" && (!exactIntent||execution?.releaseConfirmed===true) && ID.test(String(result.production_request_id||"")) &&
          UUID.test(String(p.selection_revision||""))) {
        try {
          const wake=await onAccepted({idea_id:idea.id,request_id:result.production_request_id,
            selection_revision:p.selection_revision},authorization);
          // A second distinct attempt only follows an independently confirmed
          // intake release AND a settled ordinary downstream wake. No new
          // work after an uncertain release, failed wake or capacity denial.
          continuationSafe=execution?.releaseConfirmed===true&&wake?.continuationSafe===true;
        } catch { console.warn("SELECTED_VO_IMMEDIATE_HANDOFF deferred"); }
      }
      return {examined:1,status:"accepted",...(continuationSafe?{continuation_idea_id:idea.id}:{})};
    }
    return retry({status:response.status,...(response.status>=400&&response.status<500?{failure:{code:"request_review_unverified"}}:{})});
  } catch(error) {
    return retry({status:Number(error?.status||0),leaseLost:error?.message==="shared_workload_lease_lost",failure:error?.selectedVoFailure||((Number(error?.status)>=400&&Number(error?.status)<500)?{code:"request_review_unverified"}:null)});
  }
}


// #4874: consume an otherwise unused second sequential turn in the same
// scheduled minute only after genuine accepted settlement and confirmed
// release. No parallel heavy worker, speculative prefetch, or retry loop.
export async function runSelectedVoPendingTurn(env,deps,{healthy=()=>true,scheduledAt,now=Date.now}={}){
  if(!healthy())return {examined:0,status:"unavailable"};
  const first=await runSelectedVoPending(env,deps);
  const {continuation_idea_id:id,...summary}=first;
  if(!ID.test(String(id||""))||first.status!=="accepted"||!healthy()||
      !Number.isFinite(scheduledAt)||now()<scheduledAt||now()-scheduledAt>=45000)return summary;
  const next=await runSelectedVoPending(env,{...deps,excludeIdeaId:id});
  const {continuation_idea_id:ignored,...followOn}=next;
  return {...summary,examined:summary.examined+followOn.examined,follow_on:followOn,
    accepted:1+Number(followOn.status==="accepted")};
}
