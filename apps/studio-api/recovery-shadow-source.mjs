// Private named Worker entrypoint, not a public HTTP route. No caller-provided
// predicates, IDs, credentials, mutation methods, or fallback to retired data.
import { WorkerEntrypoint } from 'cloudflare:workers';
import { listSupabaseContentProfiles, studioHomeReadSource, studioSupabaseConfigured } from './supabase-pipeline-reads.mjs';
import { readDashboardWarmReceipts } from './recovery-shadow-warm-receipt.mjs';
import { readRecoveryShadowInventory } from './home-dashboard-cache.mjs';

// Owner's four production profile identities confirmed by read-only canonical
// Supabase profile inventory on 2026-12-17; unexpected profile scope fails closed.
const PROFILE_IDS=Object.freeze(['recT2rbKX3MF7cVFU','recF7UAn0LkMZZrWZ','recpNlNn6U6eq0M9r','recgtK8Z7eNADNtVy'].sort());
export class RecoveryShadowSource extends WorkerEntrypoint {
  // Fixed, credential-free-to-caller, bounded private telemetry; no DB scan.
  async readWarmStatus() {return readDashboardWarmReceipts(this.env.STUDIO_MEDIA);}
  async readInventory() {
    if(studioHomeReadSource(this.env)!=='supabase'||!studioSupabaseConfigured(this.env))
      throw Error('recovery_canonical_source_unavailable');
    const rows=await listSupabaseContentProfiles(this.env,{activeOnly:true,limit:5});
    if(!Array.isArray(rows)||rows.length!==4||rows.map(row=>row.id).sort().join(',')!==PROFILE_IDS.join(','))throw Error('recovery_profile_scope_unverified');
    return readRecoveryShadowInventory(this.env.STUDIO_MEDIA,rows.map(row=>({id:row.id})));
  }
}
