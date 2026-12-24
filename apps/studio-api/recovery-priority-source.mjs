// Private service binding target; never exposed as a public HTTP route.
// The source owns the release epoch and durable gate. No arbitrary entity,
// profile, filters, operation, provider, credentials or mode from the caller.
import {WorkerEntrypoint} from 'cloudflare:workers';
import {runRecoveryPreDue,runRecoveryPriorityFailed,runRecoveryPriorityIdeas,runRecoveryPriorityProduction,readRecoveryPriorityOwnership} from './recovery-priority-adapters.mjs';
export class RecoveryPriorityIntervention extends WorkerEntrypoint {
 async readOwnership(){return readRecoveryPriorityOwnership(this.env);}
 async runFailed(scheduledAt,transferProtocol=null){return runRecoveryPriorityFailed(this.env,scheduledAt,{actor:'agent',transferProtocol});}
 async runPreDue(scheduledAt,transferProtocol=null){return runRecoveryPreDue(this.env,scheduledAt,transferProtocol,{defer:work=>this.ctx.waitUntil(work)});}
 async runIdeas(scheduledAt){return runRecoveryPriorityIdeas(this.env,this.ctx,scheduledAt,{actor:'agent'});}
 async runProduction(scheduledAt,transferProtocol=null){return runRecoveryPriorityProduction(this.env,this.ctx,scheduledAt,{actor:'agent',guarded:true,limit:4,transferProtocol});}
}
