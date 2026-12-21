// #4874. A proposal requests canonical verification, never permission to publish.
// Only a previously validated Home snapshot may enter this selector.
export function preventionPlan(snapshot, now) {
  const {failed, past_due, asset_ready_ideas, stuck_production} = snapshot.buckets;
  const failedIds = new Set(failed.rows.map(r => r.id));
  const overdue = new Set(past_due.rows.map(r => r.id));
  const receipt = snapshot.predueObservation;
  const risks = receipt && receipt.observedAt <= now && now - receipt.observedAt < 600000
    ? receipt.rows.filter(r => !failedIds.has(r.id) && !overdue.has(r.id) &&
        r.dueAt > now && r.dueAt <= now + 3600000 &&
        r.reasons.length === 1 && r.reasons[0] === 'ready_to_schedule_unarmed')
      .sort((a,b) => a.dueAt - b.dueAt || a.id.localeCompare(b.id)) : [];
  const qualified = new Set((snapshot.ideaQualifications?.rows ?? [])
    .filter(q => q.outcome === 'catalog_route_qualified' && q.observedAt <= now &&
      now - q.observedAt < 600000).map(q => q.ideaId));
  const excluded = new Set((snapshot.ideaQualifications?.rows ?? [])
    .filter(q => q.outcome === 'existing_request').map(q => q.ideaId));
  return {
    past_due: {checkReadiness: risks.length, reconcileDelivery: past_due.rows.filter(r => !failedIds.has(r.id)).length,
      risks},
    failed: {verifySignature: failedIds.size},
    asset_ready_ideas: {verifyHandoff: asset_ready_ideas.rows.filter(r =>
      qualified.has(r.id) && !excluded.has(r.id) &&
      ['selected_intent_reference','native_selection_candidate','narrated_selection_candidate'].includes(r.triage)).length},
    stuck_production: {verifyLease: stuck_production.rows.filter(r => !failedIds.has(r.id) &&
      ['reconciliation_indicated','recorded_blocker'].includes(r.triage)).length}
  };
}

// Source-side only. The existing owner must acquire the shared admission
// before reading evidence. No caller-provided IDs cross the RPC boundary.
export async function repairPreDue({admit, readSnapshot, readReadiness, repair, healthy, now = Date.now}) {
  if (!healthy()) return {status:'unavailable'};
  return admit(async () => {
    const snapshot = await readSnapshot();
    const {risks} = preventionPlan(snapshot,now()).past_due;
    if (!risks.length) return {status:'idle'};
    const receipt = await readReadiness();
    const at = now();
    const items = receipt?.items;
    if (!healthy() || receipt?.status !== 'structural_scan_only' ||
        receipt.publication_authorized !== false || receipt.output_writes !== 0 ||
        receipt.provider_writes !== 0 || !Array.isArray(items) || items.length > 600 ||
        receipt.scanned !== items.length || Date.parse(receipt.checked_at) !== snapshot.predueObservation.observedAt ||
        at - snapshot.predueObservation.observedAt >= 600000 || at - snapshot.observedAt >= 600000 ||
        at < snapshot.predueObservation.observedAt) return {status:'blocked_before_execution'};
    const facebook = new Set(items.filter(i => i?.platform === 'Facebook').map(i=>i.id));
    const eligible = risks.filter(r => facebook.has(r.id) && r.dueAt > at);
    if (!eligible.length) return {status:'idle'};
    const candidate = eligible[Math.floor(at/300000) % eligible.length];
    const matches = items.filter(i => i?.id === candidate.id);
    const item = matches[0];
    if (matches.length !== 1 || item.window !== '2h' || Date.parse(item.due) !== candidate.dueAt ||
        item.platform !== 'Facebook' || item.reasons?.length !== 1 ||
        item.reasons[0] !== 'ready_to_schedule_unarmed') return {status:'blocked_before_execution'};
    const result = await repair({...receipt, scanned:1, risk_count:1, items:[item]});
    if (result?.status === 'repaired' && result.provider_calls === 0 && result.output_writes === 1 &&
        result.repaired?.length === 1 && result.repaired[0].output_record_id === item.id)
      return {status:'readiness_repaired',id:item.id};
    if (result?.output_writes !== 0 || result.provider_calls !== 0) throw Error('unconfirmed_readiness');
    return {status:'no_verified_repair'};
  });
}
