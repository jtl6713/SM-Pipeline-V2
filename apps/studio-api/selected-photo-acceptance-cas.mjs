// The existing versioned intake has one Ready/acceptance writer.
// The service-role transaction is installed and verified before this caller
// is deployed; never fall back to two independent state writes.
import {selectedVoPreparationEqual as equal} from "./selected-voiceover-pending.mjs";
const fail=message=>Object.assign(new Error(message),{status:409});
// Versioned drafts contain an immutable serialized timeline and exact
// line-oriented selection receipts. Never pass them through the legacy
// photo-wait prose whitespace normalizer.
export function selectedPhotoReadyNotes(draftNotes) {
 const original=String(draftNotes||"");
 const lines=original.split(/\r?\n/);
 const additions=[];
 for(const directive of ["ez-photo-wait=off","idea-vo-timeline=1"])
  if(!lines.some(line=>line.trim()===directive))additions.push(directive);
 const ready=original+(additions.length?"\n"+additions.join("\n"):"");
 return lines.some(line=>line.trim()==="origin=prepare-to-review")?ready:"origin=prepare-to-review\n"+ready;
}

export async function commitSelectedPhotoAcceptance(env,rest,{
 requestId,ideaId,profileUuid,notes,assets,script,readyNotes,refreshAcceptance,assertLease,
}){
 const rows=await rest(env,"production_requests?airtable_record_id=eq."+encodeURIComponent(requestId)+"&select=*&limit=2");
 const row=rows?.[0];
 if(!Array.isArray(rows)||rows.length!==1||row.airtable_record_id!==requestId||
    !row.id||!row.idea_candidate_id||row.production_notes!==notes||
    !equal(row.master_assets,assets)||row.master_asset_status!=="Ready"||
    !["Draft","Ready"].includes(row.request_status)||row.publish_status?.Requested_Script!==script)
   throw fail("Selected-photo canonical request changed before acceptance.");
 const ideas=await rest(env,"idea_candidates?id=eq."+encodeURIComponent(row.idea_candidate_id)+
    "&select=id,airtable_record_id,content_profile_id,updated_at,payload&limit=2");
 const idea=ideas?.[0];
 if(!Array.isArray(ideas)||ideas.length!==1||idea.id!==row.idea_candidate_id||
    idea.airtable_record_id!==ideaId||idea.content_profile_id!==profileUuid)
   throw fail("Selected-photo canonical Idea ownership changed.");
 const final=await refreshAcceptance();
 if(final.latest.row.updated_at!==idea.updated_at||!equal(final.latest.row.payload,idea.payload))
   throw fail("Selected-photo acceptance authority changed.");
 await assertLease();
 const saved=await rest(env,"rpc/studio_4090_selected_photo_acceptance_cas",{
   method:"POST",headers:{Prefer:"return=representation"},body:{
     p_request_id:row.id,p_expected_request:row,p_idea_id:idea.id,
     p_expected_idea_updated_at:idea.updated_at,p_expected_idea_payload:idea.payload,
     p_expected_pending:final.intent,p_ready_notes:readyNotes,p_config_notes:final.configNotes,
   },
 });
 const confirmed=saved?.[0]?.idea_row,receipt=confirmed?.payload?.Studio_Selected_VO_Receipt;
 if(!Array.isArray(saved)||saved.length!==1||saved[0].request_id!==row.id||
    confirmed?.id!==idea.id||confirmed.status!=="Approved"||
    confirmed.payload.Studio_Selected_VO_Pending!==null||
    receipt?.schema!=="studio.selected-vo.1"||receipt.request_id!==requestId||
    receipt.selection_revision!==final.intent.selection_revision||receipt.actor_id!==final.intent.actor_id||
    !equal(receipt.selected_ids,final.intent.selected_ids))
   throw fail("Selected-photo atomic Ready/acceptance commit was not confirmed.");
 return confirmed;
}
