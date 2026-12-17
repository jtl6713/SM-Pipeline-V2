import { WorkerEntrypoint } from 'cloudflare:workers';
export {default,RecoveryShadowState} from './worker.mjs';
export class RecoveryShadowHealth extends WorkerEntrypoint {
  async readHealth(){
    const stub=this.env.RECOVERY_SHADOW_STATE.get(this.env.RECOVERY_SHADOW_STATE.idFromName('coordinator-v1'));
    const response=await stub.fetch('https://internal/health');
    if(!response.ok)throw Error('shadow_health_unavailable');
    return response.json();
  }
}
