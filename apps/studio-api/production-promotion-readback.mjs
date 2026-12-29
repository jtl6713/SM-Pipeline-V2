/**
 * Issue #2593: read committed Supabase FKs before declaring I3/I4 promotion.
 * A fanout receipt ("already" or a counted POST) is not proof that Platform
 * Output rows and typed ownership links survived the database write.
 * This module never writes, approves, schedules, or publishes anything.
 */
import {
  studioSupabaseConfigured,
  studioPhase6WriteSource,
  supabaseRest,
} from "./supabase-pipeline-reads.mjs";

const validRecord = (id) => /^rec[A-Za-z0-9]{14}$/.test(String(id || ""));
const sig = (platform, type) => `${String(platform || "").trim()}::${String(type || "").trim()}`;


/** #4522 exact owner-authorized format correction. Never ignore a generic
 * Skipped row: only the retired, never-attempted City Island video receipt
 * may be excluded, and only for the same canonical request and parent. */
export function isRetiredCityIslandOutput(request, content, row) {
  const receipt = request?.publish_status?.City_Island_4522_Recovery;
  const proof = row?.error_messages?.Studio_4522_Retirement;
  return request?.id === "773aae0c-89eb-443d-b738-19f63a05b3e3"
    && content?.id === "8becb054-6751-40be-ac01-79015a134706"
    && content.production_request_id === request.id
    && receipt?.schema === "studio.city-island-format-recovery.1"
    && receipt?.retired_output_id === "d9a296c4-38c9-424b-adeb-430d094005c1"
    && receipt?.request_id === request.id && receipt?.content_id === content.id
    && row?.id === receipt.retired_output_id
    && row.airtable_record_id === "recuY71cqPtUJKH4W"
    && row.output_number === 11908
    && row.content_item_id === content.id
    && row.content_profile_id === content.content_profile_id
    && row.platform === "Instagram" && row.studio_output_type === "Reel"
    && proof?.schema === receipt.schema && proof?.request_id === request.id
    && proof?.content_id === content.id && proof?.retired_output_id === row.id
    && row.output_status === "Skipped" && row.do_not_publish === true
    && row.publish_status === "Not Ready" && row.review_status === "Pending Review"
    && row.auto_publish_enabled === false && row.publish_retry_eligible === false
    && !row.scheduled_post_date && !row.studio_scheduled_at && !row.youtube_scheduled_publish_at
    && !row.published_at && !row.platform_post_url && !row.platform_publish_response
    && !row.remotion_job_id && !row.render_status && !row.final_file_url && !row.publish_asset_url;
}

export function verifyPromotionReadback({ request, content, plans, outputs, expected }) {
  if (!request?.id || !content?.id) return { ok: false, reason: "parent_or_request_missing" };
  if (content.production_request_id && content.production_request_id !== request.id)
    return { ok: false, reason: "parent_owner_mismatch" };
  if (request.promoted_content_item_id && request.promoted_content_item_id !== content.id)
    return { ok: false, reason: "promoted_parent_mismatch" };
  if (!Number.isInteger(expected) || expected < 1 || expected > 100)
    return { ok: false, reason: "invalid_expected_count" };
  if (!Array.isArray(plans) || plans.length !== expected)
    return { ok: false, reason: "enabled_plan_count_mismatch" };
  if (!Array.isArray(outputs)) return { ok: false, reason: "committed_output_count_mismatch" };
  outputs = outputs.filter(row => !isRetiredCityIslandOutput(request, content, row));
  if (outputs.length !== expected)
    return { ok: false, reason: "committed_output_count_mismatch" };

  const byId = new Map(outputs.map(row => [row?.id, row]));
  const linkedIds = new Set();
  if (byId.size !== outputs.length || byId.has(null) || byId.has(undefined))
    return { ok: false, reason: "duplicate_or_invalid_output_identity" };
  for (const plan of plans) {
    if (plan?.enabled !== true || plan.production_request_id !== request.id)
      return { ok: false, reason: "plan_request_owner_mismatch" };
    if (plan.content_item_id !== content.id || !plan.platform_output_id)
      return { ok: false, reason: "committed_plan_fk_missing" };
    const output = byId.get(plan.platform_output_id);
    if (!output || linkedIds.has(plan.platform_output_id))
      return { ok: false, reason: "missing_or_duplicate_output_link" };
    if (output.content_item_id !== content.id ||
        output.platform !== plan.platform ||
        sig(output.platform, output.studio_output_type) !== sig(plan.platform, plan.output_type) ||
        (content.content_profile_id && output.content_profile_id !== content.content_profile_id))
      return { ok: false, reason: "platform_type_or_profile_mismatch" };
    linkedIds.add(plan.platform_output_id);
  }
  if (linkedIds.size !== outputs.length)
    return { ok: false, reason: "unowned_extra_output" };
  return { ok: true, enabled: expected, committed: outputs.length, linked: linkedIds.size };
}

export async function readCommittedPromotionFanout(env, requestRecordId, contentRecordId, expected) {
  if (!validRecord(requestRecordId) || !validRecord(contentRecordId))
    return { ok: false, reason: "invalid_legacy_owner_identity" };
  if (!studioSupabaseConfigured(env) || studioPhase6WriteSource(env) !== "supabase")
    return { ok: false, reason: "canonical_source_unavailable" };
  const [requests, contents] = await Promise.all([
    supabaseRest(env, `production_requests?airtable_record_id=eq.${encodeURIComponent(requestRecordId)}&select=id,airtable_record_id,promoted_content_item_id,publish_status,idea_candidate_id,idea_candidates(id,airtable_record_id,content_profile_id)&limit=2`),
    supabaseRest(env, `content_items?airtable_record_id=eq.${encodeURIComponent(contentRecordId)}&select=id,airtable_record_id,production_request_id,content_profile_id,content_profiles(airtable_record_id)&limit=2`),
  ]);
  if (!Array.isArray(requests) || requests.length !== 1 ||
      !Array.isArray(contents) || contents.length !== 1)
    return { ok: false, reason: "canonical_request_or_parent_not_unique" };
  const request = requests[0], content = contents[0];
  if (content.production_request_id && content.production_request_id !== request.id)
    return { ok: false, reason: "parent_owner_mismatch" };
  const cap = Math.max(1, Math.min(100, Number(expected) || 1)) + 1;
  const retiredCap = request.id === "773aae0c-89eb-443d-b738-19f63a05b3e3" && request.publish_status?.City_Island_4522_Recovery ? cap + 1 : cap;
  const [plans, outputs] = await Promise.all([
    supabaseRest(env, `production_request_outputs?production_request_id=eq.${encodeURIComponent(request.id)}&enabled=eq.true&select=id,enabled,production_request_id,content_item_id,platform_output_id,platform,output_type&limit=${cap}`),
    supabaseRest(env, `platform_outputs?content_item_id=eq.${encodeURIComponent(content.id)}&select=id,airtable_record_id,output_number,content_item_id,content_profile_id,platform,studio_output_type,output_status,do_not_publish,publish_status,review_status,auto_publish_enabled,publish_retry_eligible,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,published_at,platform_post_url,platform_publish_response,remotion_job_id,render_status,final_file_url,publish_asset_url,error_messages&limit=${retiredCap}`),
  ]);
  const verified = verifyPromotionReadback({ request, content, plans, outputs, expected });
  if(!verified.ok)return verified;
  const exactOwner=content.production_request_id===request.id;
  const idea=request.idea_candidates, profile=content.content_profiles;
  // Only the typed request -> Idea -> profile and reciprocal parent may
  // supply missing compatibility projection to SLA telemetry. No new read.
  const handoffOwner=exactOwner&&request.airtable_record_id===requestRecordId&&content.airtable_record_id===contentRecordId&&
    request.idea_candidate_id&&idea?.id===request.idea_candidate_id&&content.content_profile_id&&
    idea.content_profile_id===content.content_profile_id&&validRecord(idea.airtable_record_id)&&validRecord(profile?.airtable_record_id)
    ? {request_id:requestRecordId,idea_id:idea.airtable_record_id,profile_id:profile.airtable_record_id,content_id:contentRecordId}:null;
  return {...verified,exact_owner:exactOwner,...(handoffOwner?{handoff_owner:handoffOwner}:{})};
}
