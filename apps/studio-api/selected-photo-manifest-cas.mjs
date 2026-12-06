// Only the canonical pending-intent preparation path calls this adapter.
// No generic PATCH fallback, no approval or publication authority.
import { selectedVoPreparationEqual as equal } from "./selected-voiceover-pending.mjs";
const fail = message => Object.assign(new Error(message),{status:409});

export async function commitSelectedPhotoManifest(env,rest,{
  requestId,ideaId,profileUuid,notes,previousAssets,assets,checked,refresh,assertLease,
}) {
  const rows=await rest(env,"production_requests?airtable_record_id=eq."+encodeURIComponent(requestId)+"&select=*&limit=2");
  const row=rows?.[0];
  if (!Array.isArray(rows)||rows.length!==1||row.airtable_record_id!==requestId||
      !row.id||!row.idea_candidate_id||row.production_notes!==notes||
      !equal(row.master_assets,previousAssets)||!["Draft","Ready"].includes(row.request_status))
    throw fail("Selected-photo canonical request changed before manifest commit.");
  // Resolve the real Idea FK, not the denormalized compatibility link.
  const ideas=await rest(env,"idea_candidates?id=eq."+encodeURIComponent(row.idea_candidate_id)+
    "&select=id,airtable_record_id,content_profile_id,updated_at&limit=2");
  const idea=ideas?.[0];
  if (!Array.isArray(ideas)||ideas.length!==1||idea.id!==row.idea_candidate_id||
      idea.airtable_record_id!==ideaId||idea.content_profile_id!==profileUuid)
    throw fail("Selected-photo canonical Idea ownership changed.");
  // Check the actual authorization and lease again after the typed reads.
  const final=await refresh();
  if (final.fresh.row.updated_at!==checked.fresh.row.updated_at||
      idea.updated_at!==final.fresh.row.updated_at||!equal(final.current,checked.current)||
      !equal(final.assets,assets))
    throw fail("Selected-photo preparation authorization changed before manifest commit.");
  await assertLease();
  const saved=await rest(env,"rpc/studio_4090_selected_photo_manifest_cas",{
    method:"POST",headers:{Prefer:"return=representation"},body:{
      p_request_id:row.id,p_expected_request:row,p_idea_id:idea.id,
      p_expected_idea_updated_at:final.fresh.row.updated_at,
      p_expected_pending:final.current,p_assets:assets,
    },
  });
  if (!Array.isArray(saved)||saved.length!==1||saved[0].request_id!==row.id||
      !equal(saved[0].master_assets,assets)||!saved[0].updated_at)
    throw fail("Selected-photo atomic manifest commit was not confirmed.");
  return saved[0];
}
