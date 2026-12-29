/**
 * Read-only progress projection for Factory's R2 Activity GUI.
 *
 * R2's child ledger can lag a successfully committed Supabase approval. A
 * verified receipt from the SAME original request may be painted in the UI,
 * without rewriting R2 or repeating approval/scheduling/publishing.
 */
import { supabaseRest, studioSupabaseConfigured } from "./supabase-pipeline-reads.mjs";

const OUTPUT_ID = /^rec[A-Za-z0-9]{14}$/;
const APPROVED_STATUS = new Set(["Approved for Publishing", "Scheduled", "Published"]);

export function factoryVerifiedApprovalIds(group, records) {
  const items = Array.isArray(group?.items) ? group.items : [];
  if (group?.group !== true || !group.request_id || !items.length || items.length > 20 ||
      new Set(items.map(item => item.id)).size !== items.length ||
      items.some(item => !OUTPUT_ID.test(String(item.id || "")))) {
    throw Error("Invalid Factory group progress identities");
  }
  if (!(records instanceof Map) || records.size !== items.length) {
    throw Error("Exact Factory receipt read incomplete");
  }
  const ids = [];
  for (const item of items) {
    const entry = records.get(item.id);
    const row = entry?.row;
    const receipt = row?.error_messages?.SM_Factory_Supabase_Approval_Receipt;
    if (entry?.profileId !== item.profile_id ||
        row?.airtable_record_id !== item.id ||
        Number(row?.output_number) !== Number(item.output_id) ||
        row?.review_status !== "Approved" ||
        !APPROVED_STATUS.has(String(row?.output_status || "")) ||
        receipt?.authority !== "supabase" ||
        receipt?.request_id !== group.request_id ||
        receipt?.profile_record_id !== item.profile_id ||
        receipt?.output_record_id !== item.id ||
        Number(receipt?.output_number) !== Number(item.output_id) ||
        !Number.isFinite(Date.parse(String(receipt?.approved_at || "")))) continue;
    ids.push(item.id);
  }
  return ids;
}


// A new authenticated approval can resolve an earlier failed attempt. Do NOT
// count it as an approval by the earlier request or rewrite any R2 history.
export function factoryLaterApprovalFailures(group, records) {
  const results = [];
  for (const item of group.items || []) {
    if (item.status !== "failed") continue;
    const entry = records.get(item.id), row = entry?.row;
    const receipt = row?.error_messages?.SM_Factory_Supabase_Approval_Receipt;
    const failureAt = Date.parse(String(item.last_progress_at || ""));
    const approvedAt = Date.parse(String(receipt?.approved_at || ""));
    const scheduledAt = Date.parse(String(receipt?.scheduled_for || ""));
    if (!Number.isFinite(failureAt) || !Number.isFinite(approvedAt) || approvedAt <= failureAt ||
        !Number.isFinite(scheduledAt) || receipt?.scheduled !== true ||
        !receipt?.request_id || receipt.request_id === group.request_id ||
        receipt.authority !== "supabase" ||
        receipt.actor_provenance !== "authenticated_factory_submission" ||
        !OUTPUT_ID.test(String(receipt.approval_actor_record_id || "")) ||
        entry?.profileId !== item.profile_id || receipt.profile_record_id !== item.profile_id ||
        row?.airtable_record_id !== item.id || receipt.output_record_id !== item.id ||
        Number(row.output_number) !== Number(item.output_id) ||
        Number(receipt.output_number) !== Number(item.output_id) ||
        row.review_status !== "Approved" || !APPROVED_STATUS.has(row.output_status) ||
        row.do_not_publish !== false ||
        Date.parse(row.scheduled_post_date || "") !== scheduledAt ||
        Date.parse(row.studio_scheduled_at || "") !== scheduledAt) continue;
    results.push({id:item.id, output_id:item.output_id, profile_id:item.profile_id,
      approved_at:receipt.approved_at, scheduled_for:receipt.scheduled_for,
      request_id:receipt.request_id});
  }
  return results;
}

// GET-only view. Original failure remains in historical_failure; this output
// is already satisfied by a separate request and is never counted twice.
export function factoryProjectLaterApprovedFailures(group, proof) {
  if (!group || proof?.status !== "verified") return group ? {...group,progress_verification:proof} : group;
  const later = new Map((proof.later_approval_failures || []).map(r=>[r.id,r]));
  const resolved = new Set();
  const items = (group.items || []).map(item=>{
    const r=later.get(item.id);
    if (item.status !== "failed" || !r || item.profile_id !== r.profile_id ||
        Number(item.output_id) !== Number(r.output_id) ||
        !(Date.parse(r.approved_at)>Date.parse(item.last_progress_at || ""))) return item;
    resolved.add(item.id);
    return {...item,status:"already_satisfied",phase:"completed",canonical_confirmed:true,
      historical_failure:{error:item.error,failed_at:item.last_progress_at,original_request_id:group.request_id},
      previous_failure_error:item.error,
      error:"Earlier attempt failed; a later authenticated approval and schedule are verified. Scheduled for "+r.scheduled_for+". Earlier failure: "+(item.error || "Not recorded."),
      later_approval_receipt:r};
  });
  if (!resolved.size) return {...group,progress_verification:proof};
  const count=(row,subset)=> {
    const n=subset.filter(i=>resolved.has(i.id)).length;
    if (!n) return row;
    const failed=Math.max(0,Number(row.failed_count||0)-n);
    return {...row,historical_failed_count:Number(row.failed_count||0),
      failed_count:failed,skipped_count:Number(row.skipped_count||0)+n,
      ...(failed===0?{can_retry:false}:{})};
  };
  return {...count(group,items),items,children:(group.children||[]).map(child=>
    count(child,items.filter(i=>i.profile_id===child.profile_id))),
    progress_verification:proof};
}

// History checks the receipt for the original request, not current production
// readiness. This projection is read-only and cannot authorize a new approval.
export async function factoryObservedApprovalProgress(env, group, read = supabaseRest) {
  if (!group?.group || !Array.isArray(group.items)) return null;
  try {
    const ids = group.items.map(item => String(item?.id || ""));
    if (!group.request_id || !ids.length || ids.length > 20 ||
        new Set(ids).size !== ids.length || ids.some(id => !OUTPUT_ID.test(id)))
      throw Error("Invalid Factory group progress identities");
    const rows = await read(env,
      "platform_outputs?airtable_record_id=in.(" + ids.join(",") + ")" +
      "&select=airtable_record_id,output_number,output_status,review_status,scheduled_post_date,studio_scheduled_at,do_not_publish,approval_receipt:error_messages->SM_Factory_Supabase_Approval_Receipt&limit=21");
    if (!Array.isArray(rows) || rows.length !== ids.length ||
        new Set(rows.map(row => row.airtable_record_id)).size !== ids.length ||
        rows.some(row => !ids.includes(row.airtable_record_id)))
      throw Error("Exact Factory receipt read incomplete");
    const records = new Map(rows.map(row => [row.airtable_record_id, {
      // The original receipt binds original profile, request and output. Do
      // not consult today's production family to verify yesterday's approval.
      profileId: row.approval_receipt?.profile_record_id,
      row: { ...row, error_messages: { SM_Factory_Supabase_Approval_Receipt: row.approval_receipt } },
    }]));
    return {
      status: "verified",
      source: "exact_original_request_supabase_receipts",
      verified_at: new Date().toISOString(),
      approved_item_ids: factoryVerifiedApprovalIds(group, records),
      later_approval_failures: factoryLaterApprovalFailures(group, records),
    };
  } catch (error) {
    const message = String(error?.message || error);
    const reason = /invalid factory group/i.test(message) ? "invalid_batch_identity"
      : /receipt read incomplete/i.test(message) ? "incomplete_receipt_rows"
      : /circuit/i.test(message) ? "database_circuit_open"
      : /timeout|aborted/i.test(message) ? "database_timeout" : "receipt_read_failed";
    console.warn("Factory Activity canonical progress unavailable",
      String(group.request_id || "").slice(0, 48), reason, message.slice(0, 120));
    return { status: "unavailable", source: "r2_ledger_only", reason };
  }
}


// A lost acknowledgement or unavailable R2 parent must not hide already
// committed, exact original-request approvals. This is a read-only projection,
// not a replacement R2 ledger or an authorization to create/retry a batch.
export function factoryReceiptOnlyCompletedGroup(requestId, expectedIds, actorId, rows) {
  if (!/^[A-Za-z0-9_-]{12,128}$/.test(requestId) ||
      !OUTPUT_ID.test(String(actorId || "")) ||
      !Array.isArray(expectedIds) || !expectedIds.length || expectedIds.length > 20 ||
      new Set(expectedIds).size !== expectedIds.length ||
      expectedIds.some(id=>!OUTPUT_ID.test(id)) ||
      !Array.isArray(rows) || rows.length !== expectedIds.length) return null;
  const expected = new Set(expectedIds);
  const items = [];
  for (const row of rows) {
    const id = row.airtable_record_id;
    const receipt = row.approval_receipt;
    if (!expected.delete(id) || receipt?.authority !== "supabase" ||
        receipt.request_id !== requestId || receipt.output_record_id !== id ||
        receipt.approval_actor_record_id !== actorId ||
        receipt.actor_provenance !== "authenticated_factory_submission" ||
        !OUTPUT_ID.test(String(receipt.profile_record_id || "")) ||
        !Number.isSafeInteger(Number(row.output_number)) || Number(row.output_number) <= 0 ||
        Number(receipt.output_number) !== Number(row.output_number) ||
        !Number.isFinite(Date.parse(receipt.approved_at || "")) ||
        row.review_status !== "Approved" || !APPROVED_STATUS.has(row.output_status)) return null;
    // Approval receipt is the fact being projected; the separate publishing
    // lifecycle is not inferred or altered by this completed approval row.
    items.push({id, output_id:Number(row.output_number), profile_id:receipt.profile_record_id,
      title:row.output_title, platform:row.platform, format:row.studio_output_type,
      status:"approved", phase:"completed", canonical_confirmed:true,
      last_progress_at:receipt.approved_at});
  }
  if (expected.size) return null;
  const profile_ids = [...new Set(items.map(item=>item.profile_id))];
  const children = profile_ids.map(profile_id=>{
    const n=items.filter(item=>item.profile_id===profile_id).length;
    return {profile_id,status:"completed",total:n,approved_count:n,pending_count:0,failed_count:0,skipped_count:0,done_count:n};
  });
  return {group:true,request_id:requestId,job_id:"fg_"+requestId,profile_ids,
    status:"completed",total:items.length,approved_count:items.length,done_count:items.length,
    pending_count:0,failed_count:0,skipped_count:0,items,children,quality_signals:[],
    canonical_receipt_only:true,progress_verification:{status:"verified",
      source:"exact_original_request_supabase_receipts_without_r2_claim",
      approved_item_ids:items.map(item=>item.id)}};
}


export async function factoryCanonicalCompletedReceiptRead(env,requestId,rawIds,actorId,resolveProfile) {
  const ids=String(rawIds||"").split(",").filter(Boolean);
  if (!ids.length || ids.length>20 || new Set(ids).size!==ids.length ||
      ids.some(id=>!OUTPUT_ID.test(id)) || !OUTPUT_ID.test(String(actorId||"")) ||
      !studioSupabaseConfigured(env)) return null;
  try {
    const rows=await supabaseRest(env,
      "platform_outputs?error_messages->SM_Factory_Supabase_Approval_Receipt->>request_id=eq."+encodeURIComponent(requestId)+
      "&select=airtable_record_id,output_number,output_status,review_status,platform,studio_output_type,output_title,approval_receipt:error_messages->SM_Factory_Supabase_Approval_Receipt&limit=21");
    const completed=factoryReceiptOnlyCompletedGroup(requestId,ids,actorId,rows);
    if (!completed) return null;
    for (const profileId of completed.profile_ids) {
      const allowed=await resolveProfile(profileId);
      if (allowed?.id!==profileId) return null;
    }
    return {ok:true,scope:"all",exact_request_id:requestId,batches:[completed]};
  } catch(error) {
    console.warn("Factory canonical approval progress unavailable",String(error?.name||"Error"));
    return null;
  }
}
