// #4874: only separately authorized priority action requests. The source
// owns the release epoch, actual claim and all native mutation authorization.
import {PRODUCTION_TRANSFER_PROTOCOL} from '../studio-api/recovery-priority-production-contract.mjs';
import {FAILED_TRANSFER_PROTOCOL} from '../studio-api/recovery-priority-failed-contract.mjs';
import {PAST_DUE_TRANSFER_PROTOCOL} from '../studio-api/recovery-prevention.mjs';
export const PRIORITY_ACTIONS=Object.freeze({failed:['RECOVERY_FAILED_INTERVENTION','runFailed','RECOVERY_FAILED_MODE'],past_due:['RECOVERY_PAST_DUE_INTERVENTION','runPreDue','RECOVERY_PAST_DUE_MODE'],asset_ready_ideas:['RECOVERY_IDEAS_INTERVENTION','runIdeas','RECOVERY_IDEAS_MODE'],stuck_production:['RECOVERY_PRODUCTION_INTERVENTION','runProduction','RECOVERY_PRODUCTION_MODE']});
export const requestedInterventions=env=>Object.fromEntries(Object.entries(PRIORITY_ACTIONS).map(([lane,[flag,,mode]])=>[lane,env.RECOVERY_SHADOW_ENABLED==='true'&&(env[mode]==='action'||(!['past_due','failed'].includes(lane)&&env[mode]==='shadow'))&&env[flag]==='true']));
const statuses=new Set(['unavailable','ownership_uninitialized','stale_release','policy_conflict','transition_invalid','draining','contended','ownership_transferred','not_owner','unsettled','duplicate_or_stale_slot','claim_unverified','claim_unavailable','execution_unconfirmed','settlement_unconfirmed','returned','blocked_before_execution']);
export async function invokePriorityIntervention(env,lane,scheduledTime,now=Date.now){
 if(!requestedInterventions(env)[lane])return null;
 const startedAt=now(),binding=env.STUDIO_RECOVERY_ACTIONS,method=PRIORITY_ACTIONS[lane]?.[1];
 if(typeof binding?.[method]!=='function')return {status:'binding_unavailable',startedAt,finishedAt:now(),owner:null,epoch:null};
 try{
  const args=lane==='failed'&&env.RECOVERY_FAILED_TRANSFER_PROTOCOL===FAILED_TRANSFER_PROTOCOL
    ?[scheduledTime,FAILED_TRANSFER_PROTOCOL]:lane==='stuck_production'&&env.RECOVERY_PRODUCTION_TRANSFER_PROTOCOL===PRODUCTION_TRANSFER_PROTOCOL
    ?[scheduledTime,PRODUCTION_TRANSFER_PROTOCOL]:lane==='past_due'&&env.RECOVERY_PAST_DUE_TRANSFER_PROTOCOL===PAST_DUE_TRANSFER_PROTOCOL
    ?[scheduledTime,PAST_DUE_TRANSFER_PROTOCOL]:[scheduledTime];
  const r=await binding[method](...args);
  const status=statuses.has(r?.status)?r.status:'unconfirmed';
  return {status,...(lane==='past_due'?{readinessRepaired:status==='returned'&&r?.result?.status==='readiness_repaired'}:{}),startedAt,finishedAt:now(),owner:['legacy','agent'].includes(r?.owner)?r.owner:null,
   epoch:Number.isSafeInteger(r?.epoch)&&r.epoch>=1?r.epoch:null};
 }catch{return {status:'unconfirmed',startedAt,finishedAt:now(),owner:null,epoch:null};}
}
