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
export async function writeSelectedVoIntent(env, rest, row, next) {
  if (!row.updated_at || !row.payload) throw fail("Idea revision is unavailable; reopen Manage.");
  const saved = await rest(env, scope(row) + "&updated_at=eq." + encodeURIComponent(row.updated_at) + "&select=" + PENDING_SELECT, {
    method:"PATCH",body:{payload:{...row.payload,[SELECTED_VO_PENDING]:next},updated_at:new Date().toISOString()},headers:{Prefer:"return=representation"},
  });
  const actual=saved?.[0]?.payload?.[SELECTED_VO_PENDING];
  if (!Array.isArray(saved) || saved.length!==1 || saved[0].airtable_record_id!==row.airtable_record_id ||
      saved[0].content_profile_id!==row.content_profile_id || saved[0].status!==row.status ||
      saved[0].production_mode!==row.production_mode || saved[0].production_source!==row.production_source ||
      !actual || ["schema","id","status","idea_id","profile_id","actor_id","organization_id","actor_email","reason","attempts","selection_revision","queued_at"].some(key=>actual[key]!==next[key]) ||
      (next.recovery_probe && (actual.recovery_probe?.schema!==next.recovery_probe.schema || actual.recovery_probe?.intent_id!==next.recovery_probe.intent_id || actual.recovery_probe?.token!==next.recovery_probe.token)) ||
      !selectedVoPreparationEqual(actual.preparation,next.preparation) ||
      !Array.isArray(actual.selected_ids) || actual.selected_ids.length!==next.selected_ids.length ||
      actual.selected_ids.some((id,i)=>id!==next.selected_ids[i]))
    throw fail("Idea changed while saving the selected-photo request; reopen Manage.");
  return saved[0];
}
// One bounded candidate per minute. The existing shared Runner lease remains
// the only heavy-work admission authority. Only a server-persisted intent and
// a freshly resolved matching actor can enter the existing timed-script route.
export async function runSelectedVoPending(env, {rest, shape, authorize, execute}) {
  const rows = await rest(env,"idea_candidates?payload->Studio_Selected_VO_Pending->>status=eq.queued&select="+PENDING_SELECT+"&order=updated_at.asc&limit=1");
  if (!Array.isArray(rows)) throw Error("selected_vo_pending_inventory_unavailable");
  if (!rows.length) return {examined:0};
  const row=rows[0], p=row.payload?.[SELECTED_VO_PENDING];
  const finish=async (reason,blocked,attempts=p?.attempts||0,admissionDetail=null)=>{
    const fresh=await rest(env,scope(row)+"&select="+PENDING_SELECT+"&limit=2");
    if (!Array.isArray(fresh)||fresh.length!==1) return {examined:1,status:"unverified"};
    const current=fresh[0].payload?.[SELECTED_VO_PENDING];
    // A deliberate reauthorization can reuse the same revision UUID. An old
    // cron attempt must not overwrite the new authorization attempt receipt.
    if (!current || current.id!==p?.id || current.status!=="queued" || current.queued_at!==p?.queued_at) return {examined:1,status:"changed"};
    await writeSelectedVoIntent(env,rest,fresh[0],{...current,status:blocked?"blocked":"queued",reason,attempts,admission_detail:admissionDetail,last_attempt_at:new Date().toISOString()});
    return {examined:1,status:blocked?"blocked":"queued",reason};
  };
  try {
    const idea=shape(row);
    if (!p || !ID.test(String(p.idea_id||"")) || !ID.test(String(p.actor_id||"")) ||
        typeof p.actor_email!=="string" || !p.actor_email || p.idea_id!==idea.id || !selectedVoCandidate(idea.fields))
      return await finish("idea_changed",true);
    const ids=exactSelectedVoIds(idea.fields,p.selected_ids);
    const profile=idea.fields.Content_Profile;
    if (!Array.isArray(profile)||profile.length!==1||profile[0]!==p.profile_id)
      return await finish("idea_changed",true);
    const authorization=await authorize(p.actor_email);
    if (!authorization?.authorized || !authorization.permissions?.production_configure || !authorization.permissions?.ideas_promote ||
        !selectedVoIntentMatches(p,authorization,ids,idea.id,profile[0]))
      return await finish("authorization_changed",true);
    const response=await execute(p,authorization);
    const result=await response.json();
    if (response.status===202 && result?.pending_admission===true) {
      const reason=result.admission_reason;
      if (reason==="capacity_or_circuit"||reason==="production_paused"||reason==="recovery_probe_unconfirmed")
        return await finish(reason==="production_paused"?"production_paused":"awaiting_capacity",false,p.attempts||0,reason);
      if (["invalid_lease_identity","shared_admission_not_configured","broker_redirect_rejected","broker_auth_denied","broker_request_rejected","broker_receipt_invalid"].includes(reason))
        return await finish("admission_configuration_requires_review",true,p.attempts||0,reason);
      const attempts=Number(p.attempts||0)+1;
      return await finish("admission_unavailable",attempts>=3,attempts,["broker_timeout","broker_transport_unavailable","broker_http_unavailable","broker_unavailable"].includes(reason)?reason:null);
    }
    if (response.status===202 && result?.automatic_selected_media===true && result?.queued===true)
      return {examined:1,status:"accepted"};
    throw Object.assign(Error("selected_vo_handoff_unconfirmed"),{status:response.status});
  } catch(error) {
    const status=Number(error?.status||0), attempts=Number(p?.attempts||0)+1;
    // Ordinary conflicts (changed selection, rights, hold, existing ownership)
    // require review. Unconfirmed service errors retry a bounded three times.
    return await finish(status>=400&&status<500?"review_required":"service_retry",status>=400&&status<500||attempts>=3,attempts);
  }
}
