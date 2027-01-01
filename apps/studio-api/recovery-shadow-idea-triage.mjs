import {linkedArmedNarratedDraft} from "./automatic-narrated-draft-shell.mjs";
import {automaticNarratedCandidate} from './automatic-narrated-idea-readiness.mjs';
import {automaticSelectedIdeaAdmission} from './idea-auto-selected-admission.mjs';

// Reuse the raw fields already read during Home generation. This is a route
// prefilter only, not original catalog/rights, profile authorization, request
// absence, capacity, action eligibility or proof of asset-ready status.
export function ideaPriorityTriage(fields,now=Date.now()){
 if(!fields||typeof fields!=='object')return 'unobserved';
 if(fields.Studio_Production_Mode==='manual'||fields.Candidate_Status==='On Hold'||fields.Studio_Hold_At)return 'manual_or_held';
 if(fields.Promoted_Content_Record_ID||fields['Content Items']?.length)return 'existing_handoff_reference';
 // Linked virgin drafts are not a Production entry. Keep the exact receipt-
 // bound narrated family in Judy's ready-Ideas inventory until canonical
 // promotion; the executor independently proves request ownership and state.
 if(fields['Production Requests']?.length||fields.Production_Request?.length){
  try{
   if(automaticNarratedCandidate(fields,now)?.draftRequest)return 'narrated_selection_candidate';
   const p=fields.Studio_Selected_VO_Pending;
   if(p?.empty_draft?.schema==='studio.selected-vo-empty-draft.1'&&p.empty_draft.request_id===linkedArmedNarratedDraft(fields,p.selected_ids)&&
      p.empty_draft.arming_revision===fields.Studio_Idea_Arming_Receipt?.selection_revision)return 'selected_intent_reference';
  }catch{return 'unobserved';}
  return 'existing_handoff_reference';
 }
 if(fields.Studio_Selected_VO_Pending||fields.Studio_Selected_VO_Receipt)return 'selected_intent_reference';
 try{
  if(automaticSelectedIdeaAdmission(fields,now))return 'native_selection_candidate';
  if(automaticNarratedCandidate(fields,now))return 'narrated_selection_candidate';
 }catch{return 'unobserved';}
 return 'unsupported_or_unqualified_route';
}
