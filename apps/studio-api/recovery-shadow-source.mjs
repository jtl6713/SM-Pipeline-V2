// Private named Worker entrypoint, not a public HTTP route. No caller-provided
// predicates, IDs, credentials, mutation methods, or fallback to retired data.
import { WorkerEntrypoint } from 'cloudflare:workers';
import { listSupabaseContentProfiles, studioHomeReadSource, studioSupabaseConfigured } from './supabase-pipeline-reads.mjs';
import { readRecoveryShadowInventory } from './home-dashboard-cache.mjs';

export class RecoveryShadowSource extends WorkerEntrypoint {
  async readInventory() {
    if(studioHomeReadSource(this.env)!=='supabase'||!studioSupabaseConfigured(this.env))
      throw Error('recovery_canonical_source_unavailable');
    const rows=await listSupabaseContentProfiles(this.env,{activeOnly:true,limit:5});
    if(!Array.isArray(rows)||rows.length!==4)throw Error('recovery_profile_scope_unverified');
    return readRecoveryShadowInventory(this.env.STUDIO_MEDIA,rows.map(row=>({id:row.id})));
  }
}
