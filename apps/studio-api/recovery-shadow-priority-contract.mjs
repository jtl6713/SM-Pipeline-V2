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

export function validFamilyInventory(value,profiles,now){
 const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
 return value?.coverage==='submitted_unpromoted_pressure_inventory'&&Number.isSafeInteger(value.observedAt)&&value.observedAt<=now&&now-value.observedAt<600000&&typeof value.complete==='boolean'&&Array.isArray(value.rows)&&value.rows.length<=64&&new Set(value.rows.map(r=>r.requestId)).size===value.rows.length&&value.rows.every(r=>uuid(r.requestId)&&profiles.includes(r.profileId)&&Number.isSafeInteger(r.reservedDestinations)&&r.reservedDestinations>0&&r.reservedDestinations<=500&&typeof r.verifiedPlan==='boolean');
}

export const IDEA_QUALIFICATION_OUTCOMES=Object.freeze({
 narrated:Object.freeze(['catalog_route_qualified','not_eligible','identity_unverified','route_unavailable','existing_request','request_scope_unavailable','insufficient_qualified_assets','route_changed','unavailable']),
 native:Object.freeze(['catalog_route_qualified','profile_auto_produce_disabled','waiting_assets']),
});
export function validIdeaQualificationRow(r,now){
 const id=v=>typeof v==='string'&&/^rec[A-Za-z0-9]{14}$/.test(v);
 return id(r?.ideaId)&&id(r.profileId)&&typeof r.revision==='string'&&r.revision.length<=64&&Number.isFinite(Date.parse(r.revision))&&Number.isSafeInteger(r.observedAt)&&r.observedAt>0&&r.observedAt<=now&&Object.hasOwn(IDEA_QUALIFICATION_OUTCOMES,r.route)&&IDEA_QUALIFICATION_OUTCOMES[r.route].includes(r.outcome);
}
export function validIdeaQualificationInventory(value,profiles,now){
 return value?.coverage==='observed_existing_route_qualification_partial'&&Array.isArray(value.observedRoutes)&&value.observedRoutes.length>0&&value.observedRoutes.length<=2&&new Set(value.observedRoutes).size===value.observedRoutes.length&&value.observedRoutes.every(r=>Object.hasOwn(IDEA_QUALIFICATION_OUTCOMES,r))&&Array.isArray(value.rows)&&value.rows.length<=128&&new Set(value.rows.map(r=>r.route+':'+r.ideaId)).size===value.rows.length&&value.rows.every(r=>validIdeaQualificationRow(r,now)&&profiles.includes(r.profileId)&&value.observedRoutes.includes(r.route)&&now-r.observedAt<600000);
}
