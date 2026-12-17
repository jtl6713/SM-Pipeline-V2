// #4874: only separately authorized priority action requests. The source
// owns the release epoch, actual claim and all native mutation authorization.
export const PRIORITY_ACTIONS=Object.freeze({asset_ready_ideas:['RECOVERY_IDEAS_INTERVENTION','runIdeas','RECOVERY_IDEAS_MODE'],stuck_production:['RECOVERY_PRODUCTION_INTERVENTION','runProduction','RECOVERY_PRODUCTION_MODE']});
export const requestedInterventions=env=>Object.fromEntries(Object.entries(PRIORITY_ACTIONS).map(([lane,[flag,,mode]])=>[lane,env.RECOVERY_SHADOW_ENABLED==='true'&&env[mode]==='shadow'&&env[flag]==='true']));
const statuses=new Set(['unavailable','ownership_uninitialized','stale_release','policy_conflict','transition_invalid','draining','contended','ownership_transferred','not_owner','unsettled','duplicate_or_stale_slot','claim_unverified','claim_unavailable','execution_unconfirmed','settlement_unconfirmed','returned','blocked_before_execution']);
export async function invokePriorityIntervention(env,lane,scheduledTime,now=Date.now){
 if(!requestedInterventions(env)[lane])return null;
 const startedAt=now(),binding=env.STUDIO_RECOVERY_ACTIONS,method=PRIORITY_ACTIONS[lane]?.[1];
 if(typeof binding?.[method]!=='function')return {status:'binding_unavailable',startedAt,finishedAt:now(),owner:null,epoch:null};
 try{
  const r=await binding[method](scheduledTime);
  const status=statuses.has(r?.status)?r.status:'unconfirmed';
  return {status,startedAt,finishedAt:now(),owner:['legacy','agent'].includes(r?.owner)?r.owner:null,
   epoch:Number.isSafeInteger(r?.epoch)&&r.epoch>=1?r.epoch:null};
 }catch{return {status:'unconfirmed',startedAt,finishedAt:now(),owner:null,epoch:null};}
}
