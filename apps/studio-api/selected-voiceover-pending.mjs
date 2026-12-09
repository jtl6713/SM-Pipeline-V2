import { exactSelectedVoIds, selectedVoCandidate } from "./selected-voiceover-intake.mjs";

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
// Manage's explicit photo Save is an intake confirmation, not publication approval.
export async function selectedVoSaveHandoff({idea,ids,profile,authorization,route={},requiresNewMedia=false,validatePhoto,id,now}) {
  const fields=idea.fields, p=profile?.fields||{};
  const type=String(route.content_type||fields.Production_Content_Type||"").trim();
  const platforms=route.platforms?.length ? route.platforms : fields.Production_Target_Platforms;
  const vo=String(route.include_voiceover||fields.Production_Include_Voiceover||"").trim();
  const routeFields={};
  if (route.content_type) routeFields.Production_Content_Type=type;
  if (route.platforms?.length) routeFields.Production_Target_Platforms=route.platforms;
  if (route.include_voiceover) routeFields.Production_Include_Voiceover=vo;
  const required=Number(fields.Required_New_Image_Count||fields.Production_Video_Clip_Count||0);
  // Blank legacy acquisition briefs were displayed as automatic despite having
  // no typed mode or saved route. Only that explicit new-photo acquisition
  // contract gets the narrated-short default; never convert a saved format.
  const legacyDefault=!type && requiresNewMedia && fields.Studio_Production_Mode!=="manual";
  if (!selectedVoCandidate(fields) || fields.Candidate_Status!=="Generated" ||
      fields.Studio_Selected_VO_Pending || fields.Studio_Selected_VO_Receipt ||
      p.Active!==true || p.Autonomous_Produce_Enabled!==true || profile.id!==fields.Content_Profile?.[0] ||
      !authorization?.authorized || !authorization.permissions?.ideas_promote || !authorization.permissions?.production_configure ||
      (!legacyDefault && type!=="Vertical Short Video") || vo==="No" ||
      !Number.isInteger(required) || required<2 || required>10 || ids.length<required || ids.length>10)
    return routeFields;
  const standard=["Instagram","Facebook","TikTok","YouTube"];
  const explicit=Array.isArray(platforms)&&platforms.length>0;
  const inherited=(Array.isArray(p.Default_Platforms)?p.Default_Platforms:[]).filter(v=>standard.includes(v));
  const target=explicit?platforms:inherited.length?inherited:standard;
  if (target.some(v=>!standard.includes(v)) || new Set(target).size!==target.length)
    return routeFields;
  // Revalidate retained associations as well as new selections. An unknown
  // media kind cannot be silently treated as a photo.
  for (const assetId of ids) if (!(await validatePhoto(assetId,fields))) return routeFields;
  const next={...fields,...routeFields,Production_Content_Type:"Vertical Short Video",
    Production_Target_Platforms:target,Production_Include_Voiceover:"Yes"};
  const intent=buildSelectedVoIntent({idea:{...idea,fields:next},authorization,ids,profileId:profile.id,id,now});
  return {...routeFields,Production_Content_Type:next.Production_Content_Type,
    Production_Target_Platforms:target,Production_Include_Voiceover:"Yes",[SELECTED_VO_PENDING]:intent};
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
export async function writeSelectedVoIntent(env, rest, row, next, {releasePhotoWait = false, productionRoute = null} = {}) {
  if (!row.updated_at || !row.payload) throw fail("Idea revision is unavailable; reopen Manage.");
  if (releasePhotoWait && (!["Waiting","Ready"].includes(row.payload.Studio_Photo_Wait_Status) ||
      row.payload[SELECTED_VO_PENDING] || next.status!=="queued" || next.selection_revision!==next.id))
    throw fail("Photo wait changed; reopen Manage.");
  // Record the exact effective route in the same CAS as the first durable queue intent.
  // Retry/checkpoint writers do not own or replace the configuration.
  if (productionRoute && (next.status!=="queued" || row.payload[SELECTED_VO_PENDING]?.status==="queued" ||
      productionRoute.content_type!=="Vertical Short Video" || !Array.isArray(productionRoute.platforms) ||
      !productionRoute.platforms.length || new Set(productionRoute.platforms).size!==productionRoute.platforms.length ||
      productionRoute.platforms.some(p=>typeof p!=="string" || !p.trim())))
    throw fail("Selected-photo production route is not verified.");
  const payload={...row.payload,[SELECTED_VO_PENDING]:next,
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
const PREPARATION_FAILURES = new Set(["visual_screen_unavailable","overlay_review","asset_policy_rejected","watermark_service_failed","prepared_asset_changed","checkpoint_unconfirmed","preparation_incomplete"]);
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
export function selectedVoPreparationError(code, assetId, status=409) {
  if (!PREPARATION_FAILURES.has(code)) code="preparation_incomplete";
  return Object.assign(new Error("Selected-photo preparation: "+code),{status,selectedVoFailure:{code,asset_id:ID.test(String(assetId||""))?assetId:null}});
}
function verifiedPreparationFailure(intent, failure) {
  if (!PREPARATION_FAILURES.has(failure?.code)) return null;
  const asset_id=Array.isArray(intent?.selected_ids)&&intent.selected_ids.includes(failure.asset_id)?failure.asset_id:null;
  return {code:failure.code,asset_id,position:asset_id?intent.selected_ids.indexOf(asset_id)+1:null};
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
// One bounded, due candidate per minute. Never let a cooling-down row at the
// head prevent unrelated due work. The shared Runner lease remains the only
// heavy-work admission authority.
export async function runSelectedVoPending(env, {rest, shape, authorize, execute, now=Date.now}) {
  const nowMs=now(), dueAt=new Date(nowMs).toISOString();
  const dueFilter="&or=(payload->Studio_Selected_VO_Pending->>next_attempt_at.is.null,payload->Studio_Selected_VO_Pending->>next_attempt_at.lte."+encodeURIComponent(dueAt)+")";
  const rows = await rest(env,"idea_candidates?payload->Studio_Selected_VO_Pending->>status=eq.queued"+dueFilter+"&select="+PENDING_SELECT+"&order=updated_at.asc&limit=1");
  if (!Array.isArray(rows)) throw Error("selected_vo_pending_inventory_unavailable");
  if (!rows.length) return {examined:0};
  const row=rows[0], p=row.payload?.[SELECTED_VO_PENDING];
  // Defensive due check even if a storage adapter returns a stale result.
  if (p?.next_attempt_at && !Number.isFinite(Date.parse(p.next_attempt_at))) return {examined:1,status:"unverified",reason:"invalid_retry_receipt"};
  if (p?.next_attempt_at && Date.parse(p.next_attempt_at)>nowMs) return {examined:0,status:"cooldown"};
  const finish=async (reason,blocked,attempts=p?.attempts||0,admissionDetail=null,nextAttempt=null,failure=null)=>{
    const fresh=await rest(env,scope(row)+"&select="+PENDING_SELECT+"&limit=2");
    if (!Array.isArray(fresh)||fresh.length!==1) return {examined:1,status:"unverified"};
    const current=fresh[0].payload?.[SELECTED_VO_PENDING];
    // Stale cron completion must not replace a new authorization or a newer
    // retry outcome, but a checkpoint added by the same attempt survives.
    if (!current || current.id!==p?.id || current.status!=="queued" || current.queued_at!==p?.queued_at ||
        current.attempts!==p?.attempts || current.last_attempt_at!==p?.last_attempt_at || current.next_attempt_at!==p?.next_attempt_at)
      return {examined:1,status:"changed"};
    const preparation_failure=verifiedPreparationFailure(current,failure)||current.preparation_failure;
    await writeSelectedVoIntent(env,rest,fresh[0],{...current,status:blocked?"blocked":"queued",reason,attempts,admission_detail:admissionDetail,last_attempt_at:new Date(now()).toISOString(),next_attempt_at:nextAttempt,...(preparation_failure?{preparation_failure}:{})});
    return {examined:1,status:blocked?"blocked":"queued",reason,next_attempt_at:nextAttempt};
  };
  const retry=options=>{
    const decision=selectedVoRetryDecision(p,{...options,nowMs:now()});
    return finish(decision.reason,decision.blocked,decision.attempts,decision.admissionDetail,decision.nextAttempt,options.failure);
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
    const response=await execute(p,authorization);
    const result=await response.json();
    if (response.status===202 && result?.pending_admission===true) {
      const reason=result.admission_reason;
      if (reason==="capacity_or_circuit"||reason==="production_paused"||reason==="recovery_probe_unconfirmed")
        return finish(reason==="production_paused"?"production_paused":"awaiting_capacity",false,p.attempts||0,reason);
      if (REVIEW_ADMISSION.has(reason))
        return finish("admission_configuration_requires_review",true,p.attempts||0,reason);
      return retry({admissionReason:reason||"unknown"});
    }
    if (response.status===202 && result?.automatic_selected_media===true && result?.queued===true)
      return {examined:1,status:"accepted"};
    return retry({status:response.status});
  } catch(error) {
    return retry({status:Number(error?.status||0),leaseLost:error?.message==="shared_workload_lease_lost",failure:error?.selectedVoFailure});
  }
}
