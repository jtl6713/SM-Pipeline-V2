// Cloudflare-only release entrypoint. Keep worker.js importable by the many
// hermetic Node HTTP tests. Switch main to this wrapper ONLY in the protected
// source-binding release, after a Wrangler dry-run and export parity checks.
export { default } from './worker.js';
export * from './worker.js';
export { RecoveryShadowSource } from './recovery-shadow-source.mjs';

export { RecoveryPriorityIntervention } from './recovery-priority-source.mjs';

import {WorkerEntrypoint} from 'cloudflare:workers';
import {readReadyProductionReleaseEvidence} from './ready-production-release-readback.mjs';
// Fixed read-only capability for a protected deployment bridge. Never exposed
// by the default HTTP Worker; regular admin endpoint retains tenant authorization.
export class ReadyProductionDeploymentReadback extends WorkerEntrypoint {
 async read(group){return readReadyProductionReleaseEvidence(this.env.STUDIO_MEDIA,group);}
}
