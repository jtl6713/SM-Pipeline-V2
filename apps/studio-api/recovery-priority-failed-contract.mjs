// #4874. Stage only after two natural source epoch-1 receipts have been
// independently verified. Never let an old target or stale/unsettled legacy
// receipt initiate the one-way, separately authorized epoch transfer.
export const FAILED_TRANSFER_PROTOCOL='failed-photo-route-agent-epoch2-v1';
export const failedTransferProtocolAllowed=value=>value===FAILED_TRANSFER_PROTOCOL;
export function failedLegacyTransferReady(state,scheduledAt){
 const slot=Math.floor(scheduledAt/60000),r=state?.lastReceipt;
 return Number.isSafeInteger(scheduledAt)&&scheduledAt>0&&slot%5===0&&
  state?.owner==='legacy'&&state.epoch===1&&state.inFlight===false&&
  state.lastSlot===slot-1&&r?.slot===state.lastSlot&&r?.owner==='legacy'&&r.epoch===1&&
  r.outcome==='returned'&&r.native?.status==='checked'&&
  r.native.downstreamCompletionVerified===false&&Number.isSafeInteger(r.at)&&
  r.at>=r.slot*60000&&r.at<scheduledAt;
}
export function unarmedFailedDenial(ownership){
 return {status:'not_owner',owner:ownership?.owner??null,epoch:ownership?.epoch??null};
}
