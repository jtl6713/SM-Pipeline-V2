import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('./assets/all-profiles-overview-1007.js',import.meta.url),'utf8');
test('Home section click never starts or polls the old global refresh operation',()=>{
 assert.doesNotMatch(source,/api\/profiles\/overview\/refresh|scheduleRefreshStatusPoll|readRefreshIntent\(/);
 assert.match(source,/void refreshSection\(button.dataset.refreshSection,button\)/);
 assert.match(source,/json\("\/api\/profiles\/overview\?section="\+encodeURIComponent\(id\)\)/);
 assert.match(source,/clearRefreshIntent\(\);\s*const start/);
});
test('initial overview runs once per document, including navigation',()=>{
 assert.match(source,/if \(state.loading \|\| state.deferred \|\| !overviewViewActive\(\)\) return;/);
 assert.match(source,/state.deferred = true/);
 assert.match(source,/window.StudioEnterLegacyHomeOverview = start/);
 assert.doesNotMatch(source,/setInterval|visibilitychange/);
});
test('refresh busy, failure and success are isolated per section, source time is not fabricated',()=>{
 assert.match(source,/sectionBusy.has\(id\)/);
 assert.match(source,/sectionSnapshots.set\(id,saved\)/);
 assert.match(source,/if\(id==="pipeline"\)await window.StudioRefreshHomeProductionInventory/);
 assert.match(source,/renderSection\(id,saved\)/);
 assert.match(source,/if \(state.section && state.section !== id\) return/);
 assert.match(source,/at=Number\(data.snapshot_at\)/);
 assert.match(source,/Refresh unavailable · previous results retained/);
 assert.doesNotMatch(source,/state.cacheAt = Date.now\(\)/);
});
