// Private named Worker entrypoint, not a public HTTP route. No caller-provided
// predicates, IDs, credentials, production mutation methods, or fallback to retired data.
import {retryHeartbeatReceipt} from './recovery-heartbeat-watchdog.mjs';
import {recordCoordinatorHealth} from './recovery-coordinator-health-5787.mjs';
import {withSupabaseEgressLane} from './supabase-egress-sample.mjs';
import { WorkerEntrypoint } from 'cloudflare:workers';
import { listSupabaseRecoveryScopeIds, studioHomeReadSource, studioSupabaseConfigured, supabaseCircuitOpen } from './supabase-pipeline-reads.mjs';
import { readDashboardWarmReceipts } from './recovery-shadow-warm-receipt.mjs';
import { readRecoveryShadowInventory } from './home-dashboard-cache.mjs';
import {readScopeVerifiedRecoveryInventory,recoveryInventoryFailureReason} from './recovery-shadow-inventory.mjs';

// Owner's four production profile identities confirmed by read-only canonical
// Supabase profile inventory on 2026-12-17; unexpected profile scope fails closed.
const PROFILE_IDS=Object.freeze(['recT2rbKX3MF7cVFU','recF7UAn0LkMZZrWZ','recpNlNn6U6eq0M9r','recgtK8Z7eNADNtVy'].sort());
export class RecoveryShadowSource extends WorkerEntrypoint {
  // Fixed, credential-free-to-caller, bounded private telemetry; no DB scan.
  // Fixed telemetry-only R2 write by the existing private target binding.
  async recordHeartbeat(health,capturedAt){return retryHeartbeatReceipt(()=>recordCoordinatorHealth(this.env.STUDIO_MEDIA,health,capturedAt),outcome=>console.info("RECOVERY_COORDINATOR_HEARTBEAT_RETRY_5787",JSON.stringify(outcome)));}
  async readWarmStatus() {return readDashboardWarmReceipts(this.env.STUDIO_MEDIA);}
  async readInventory(options) {
    try {
      if(studioHomeReadSource(this.env)!=='supabase'||!studioSupabaseConfigured(this.env))
        throw Error('recovery_canonical_source_unavailable');
      return await readScopeVerifiedRecoveryInventory(PROFILE_IDS,{
        readInventory:profiles=>readRecoveryShadowInventory(this.env.STUDIO_MEDIA,profiles),
        readProfiles:()=>listSupabaseRecoveryScopeIds(withSupabaseEgressLane(this.env,'shared_recovery_scope'),{strict:true}),
        circuitOpen:supabaseCircuitOpen,
        previousFingerprint:options?.previousFingerprint
      });
    } catch(error) {
      const reason=recoveryInventoryFailureReason(error);
      // Fixed enum only: no provider error body, credentials, or records.
      console.warn('RECOVERY_SHADOW_SOURCE_4874',reason);
      throw Error(reason);
    }
  }
}
