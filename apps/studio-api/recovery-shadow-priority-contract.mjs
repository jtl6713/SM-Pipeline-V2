// Closed vocabulary for private observation-only priority triage. The source
// and observer share this contract; an enum is never a mutation authorization.
export const PRIORITY_TRIAGE=Object.freeze({
 asset_ready_ideas:Object.freeze(['manual_or_held','existing_handoff_reference','selected_intent_reference','native_selection_candidate','narrated_selection_candidate','unsupported_or_unqualified_route','unobserved']),
 stuck_production:Object.freeze(['manual_owner','unverified_owner','user_review','renderer_job_recorded','queued_capacity_unverified','reconciliation_indicated','recorded_blocker','recorded_preparation','failed_precedence','unobserved']),
});
export const validPriorityTriage=(agent,value)=>Object.hasOwn(PRIORITY_TRIAGE,agent)&&PRIORITY_TRIAGE[agent].includes(value);
export function productionPriorityTriage(row){
 if(row?.mode==='manual')return 'manual_owner';
 if(row?.mode!=='automatic')return 'unverified_owner';
 const diagnostic=row.productionDiagnostic;
 if(diagnostic?.owner==='user')return 'user_review';
 switch(diagnostic?.state){
  case 'submitted':return 'renderer_job_recorded';
  case 'queued':return 'queued_capacity_unverified';
  case 'reconcile':return 'reconciliation_indicated';
  case 'blocked':return 'recorded_blocker';
  case 'preparing':return 'recorded_preparation';
  default:return 'unobserved';
 }
}
