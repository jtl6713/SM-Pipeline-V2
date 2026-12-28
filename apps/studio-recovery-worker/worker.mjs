import {preventionPlan} from '../studio-api/recovery-prevention.mjs';
import {AGENTS,agentModes,validateInventory,summarizeAgent,slotFor,shadowTimeout} from './shadow.mjs';

import {requestedInterventions,invokePriorityIntervention} from './recovery-priority-target.mjs';

const interventionKey=agent=>'intervention:agent:'+agent;
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const slotKey='shadow:slot';
const agentKey=agent=>'shadow:agent:'+agent;
export class RecoveryShadowState {
  constructor(state,env) {this.storage=state.storage;this.env=env;}
  async fetch(request) {
    const url=new URL(request.url);
    if(request.method==='GET'&&url.pathname==='/health') {
      const modes=agentModes(this.env),now=Date.now();
      const requested=requestedInterventions(this.env);
      const records=await this.storage.get([...AGENTS.map(agentKey),...Object.keys(requested).map(interventionKey)]);
      return json({schema:1,mutationsEnabled:Object.values(requested).some(Boolean),agents:AGENTS.map(agent=>{
        const saved=records.get(agentKey(agent));
        return {agent,mode:modes[agent],status:modes[agent]==='paused'?'paused':
          saved?.heartbeatAt&&now-saved.heartbeatAt<600000?saved.status:'degraded',
          proposedChecks:modes[agent]!=='paused'&&saved?.status==='shadow'&&now-saved.heartbeatAt<600000?saved.proposedChecks??null:null,
          actionAvailable:Boolean(requested[agent]),lastHeartbeatAt:saved?.heartbeatAt??null,rawCount:saved?.rawCount??null,
          observedAt:saved?.observedAt??null,coverage:saved?.coverage??null,byProfile:saved?.byProfile??null,
          triageByReason:saved?.status==='shadow'&&saved.heartbeatAt&&now-saved.heartbeatAt<600000?(saved?.triageByReason??null):null,
          predueSummary:agent==='past_due'&&saved?.status==='shadow'&&saved.heartbeatAt&&now-saved.heartbeatAt<600000&&saved.predueSummary&&now-saved.predueSummary.observedAt<600000?saved.predueSummary:null,
          familySummary:saved?.status==='shadow'&&saved.heartbeatAt&&now-saved.heartbeatAt<600000&&saved.familySummary&&now-saved.familySummary.observedAt<600000?saved.familySummary:null,
          qualificationSummary:saved?.status==='shadow'&&saved.heartbeatAt&&now-saved.heartbeatAt<600000&&(!saved.qualificationSummary?.oldestMatchedAt||now-saved.qualificationSummary.oldestMatchedAt<600000)?saved.qualificationSummary??null:null,
          actionableCount:null,mutationsEnabled:requested[agent]===true,intervention:requested[agent]===true?records.get(interventionKey(agent))??null:null};
      })});
    }
    if(request.method!=='POST'||url.pathname!=='/tick')return json({error:'not_found'},404);
    const now=Date.now(),{scheduledTime}=await request.json(),slot=slotFor(scheduledTime,now);
    if(slot===null)return json({status:'stale_tick'},409);
    const modes=agentModes(this.env),enabled=AGENTS.filter(a=>modes[a]!=='paused');
    if(!enabled.length)return json({status:'paused',mutationsEnabled:false});
    // At most one attempt per tick; ownership is only for shadow observation,
    // NOT the cross-system production mutation claim required for later cutover.
    const observationOnly=!Object.values(requestedInterventions(this.env)).some(Boolean);
    const modeKey=enabled.map(a=>modes[a]==='shadow'?a:a+':action').join(',');
    const claimed=await this.storage.transaction(async tx=>{
      const last=await tx.get(slotKey);
      if(last&&last.slot>=slot)return false;
      if(last?.state==='running'&&last.expiresAt>now)return false;
      const previousFingerprint=observationOnly&&last?.state==='complete'&&last.modeKey===modeKey&&
        typeof last.fingerprint==='string'&&/^[a-f0-9]{64}$/.test(last.fingerprint)&&
        Number.isFinite(last.verifiedAt)&&now-last.verifiedAt<600000?last.fingerprint:null;
      await tx.put(slotKey,{slot,state:'running',expiresAt:now+60000});
      return {previousFingerprint,verifiedAt:previousFingerprint?last.verifiedAt:null};
    });
    if(!claimed)return json({status:'duplicate_or_busy'});
    let snapshot,unchanged=false;
    try {
      const source=this.env.STUDIO_RECOVERY_SOURCE;
      const value=await shadowTimeout(observationOnly?source.readInventory({previousFingerprint:claimed.previousFingerprint}):source.readInventory());
      if(observationOnly&&claimed.previousFingerprint&&value?.unchanged===true&&value.fingerprint===claimed.previousFingerprint)
        unchanged=true;
      else snapshot=validateInventory(value,Date.now());
    } catch {
      snapshot=null;
    }
    const finished=Date.now();
    const receipt=await this.storage.transaction(async tx=>{
      const last=await tx.get(slotKey);
      if(last?.slot!==slot||last.state!=='running'||last.expiresAt<=finished)return {status:'claim_lost'};
      if(unchanged){
        // No fresh canonical observation: do not extend the heartbeat or
        // invoke any intervention. Retain last verified evidence unchanged.
        await tx.put(slotKey,{slot,state:'complete',finishedAt:finished,modeKey,
          fingerprint:claimed.previousFingerprint,verifiedAt:claimed.verifiedAt});
        return {status:'unchanged_no_new_observation',mutationsEnabled:false};
      }
      const result=[];
      const plan=snapshot?preventionPlan(snapshot,finished):null;
      if(plan)delete plan.past_due.risks;
      for(const agent of enabled) {
        const previous=await tx.get(agentKey(agent));
        if(snapshot&&previous?.observedAt>snapshot.observedAt){
          result.push({agent,status:'degraded',rawCount:null});
          await tx.put(agentKey(agent),{agent,status:'degraded',heartbeatAt:finished,mutationsEnabled:false});
          continue;
        }
        const entry=snapshot?summarizeAgent(agent,snapshot,previous?.status==='shadow'?previous:null,finished):
          {agent,status:'degraded',heartbeatAt:finished,rawCount:null,actionableCount:null,mutationsEnabled:false};
        entry.proposedChecks=plan?.[agent]??null;
        await tx.put(agentKey(agent),entry);
        result.push({agent,status:entry.status,rawCount:entry.rawCount??null,coverage:entry.coverage??null});
      }
      const fingerprint=observationOnly&&result.every(a=>a.status==='shadow')&&
        /^[a-f0-9]{64}$/.test(snapshot?.sourceFingerprint??'')?snapshot.sourceFingerprint:null;
      await tx.put(slotKey,{slot,state:'complete',finishedAt:finished,modeKey,
        fingerprint,verifiedAt:fingerprint?finished:null});
      return {status:snapshot?'observed':'source_unavailable',agents:result,mutationsEnabled:false};
    });
    // Persist shadow observation first; invoke fixed source adapters only on
    // a fresh natural observation. Source ownership and native claims decide.
    const interventions={};
    // Do not delay the existing three active owner lanes behind a potentially
    // expensive new Failed-native verification. Failed runs last, and the
    // source still rejects a stale original natural timestamp.
    const actionOrder=[...enabled.filter(a=>a!=='failed'),...enabled.filter(a=>a==='failed')];
    if(receipt.status==='observed')for(const agent of actionOrder){
      if(!receipt.agents?.some(a=>a.agent===agent&&a.status==='shadow'))continue;
      // When independently activated, Past Due must establish ownership and
      // settle natural idle ticks even with no candidate. The source's pinned
      // policy, scope, R2 claim and native lease still decide any correction.
      const r=await invokePriorityIntervention(this.env,agent,scheduledTime);
      if(r){await this.storage.put(interventionKey(agent),r);interventions[agent]=r;}
    }
    return json({...receipt,mutationsEnabled:Object.values(requestedInterventions(this.env)).some(Boolean),interventions});
  }
}

export default {
  // No public control/health endpoints; this Worker has no public route.
  fetch(){return json({error:'not_found'},404);},
  async scheduled(event,env,ctx){
    if(event.cron!=='*/5 * * * *'||!AGENTS.some(a=>agentModes(env)[a]!=='paused'))return;
    const stub=env.RECOVERY_SHADOW_STATE.get(env.RECOVERY_SHADOW_STATE.idFromName('coordinator-v1'));
    ctx.waitUntil((async()=>{
      try {
        const response=await stub.fetch('https://internal/tick',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({scheduledTime:event.scheduledTime})});
        console.info('RECOVERY_SHADOW_4874',JSON.stringify(await response.json()));
        // Observe the actual persisted DO health after the natural tick.
        // Telemetry only, never affect native ownership, settlement, or retry.
        try{
          if(response.ok&&typeof env.STUDIO_RECOVERY_SOURCE?.recordHeartbeat==='function'){
            const health=await stub.fetch('https://internal/health');
            if(health.ok){
              const persisted=await health.json();
              const compact={schema:persisted?.schema,agents:Array.isArray(persisted?.agents)?persisted.agents.map(a=>({
                agent:a.agent,mode:a.mode,status:a.status,lastHeartbeatAt:a.lastHeartbeatAt,observedAt:a.observedAt
              })):null};
              await env.STUDIO_RECOVERY_SOURCE.recordHeartbeat(compact,Date.now());
            }
          }
        }catch{console.warn('RECOVERY_COORDINATOR_HEARTBEAT_5787 unavailable');}
      }catch{console.warn('RECOVERY_SHADOW_4874 coordinator_unavailable');}
    })());
  },
};
