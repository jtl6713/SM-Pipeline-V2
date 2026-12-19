import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const js=readFileSync(new URL("./assets/factory-batch-quality-0710.js",import.meta.url),"utf8");

test("global Factory loading state must not ask for a missing Content Profile",()=>{
  assert.match(js,/function panelMarkup\(\{ profileId, data, error, factoryView = false \}\)/);
  assert.match(js,/if \(!factoryView && data\?\.scope !== "all"/);
  assert.match(js,/if \(!data && !error && factoryView\)/);
  assert.match(js,/Checking Quality Agent findings across all profiles/);
});
test("intentional navigation refreshes once, ignores focus and preserves explicit fresh census",()=>{
  assert.match(js,/async function refresh\(force = false, freshCensus = false\)/);
  assert.match(js,/if \(freshCensus\) query\.set\("fresh_output_failures", "1"\)/);
  assert.match(js,/query\.set\("quality_only", "1"\)/);
  assert.match(js,/operationsFactoryBatchQualityRefresh"\)\?\.addEventListener\("click", refreshCensusSoon\)/);
  assert.doesNotMatch(js,/if \(force\) query\.set\("fresh_output_failures"/);
  assert.match(js,/function refreshSoon\(\)[\s\S]{0,220}!document\.hidden && panelIds\.some\(isVisible\)[\s\S]{0,100}refresh\(true\)/);
  assert.match(js,/if \(state\.inFlight && state\.profile === scopeKey\)/);
  assert.doesNotMatch(js,/now - state\.lastRequest < 12000|setInterval|addEventListener\("focus"|addEventListener\("visibilitychange"/);
  assert.match(js,/function refreshCensusSoon\(\).*refresh\(true, true\)/s);
  assert.match(js,/factoryBatchQualityRefresh"\)\?\.addEventListener\("click", refreshCensusSoon\)/);
  assert.doesNotMatch(js,/if \(global && force\) query\.set\("fresh_output_failures"/);
});
test("global identity is kept with stored render state through async changes",()=>{
  assert.match(js,/state\.lastView = \{ profileId, data, error, global \}/);
  assert.match(js,/panelMarkup\(\{ profileId, data, error, factoryView: global \}\)/);
  assert.match(js,/state\.lastView\.global/);
});
