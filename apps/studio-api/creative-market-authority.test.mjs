import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readStudioWorkerSource } from './worker-source-reader.mjs';

const source = readStudioWorkerSource();
function harness(profile) {
  const start = source.indexOf('async function item4RequestAiSlideThemes');
  const end = source.indexOf('function item4StudioCaptionIsLocked', start);
  const calls = [];
  const context = {
    f: (r, k) => r?.fields?.[k],
    studioFirstLinkedId: v => Array.isArray(v) ? v[0] : v,
    item4StudioThemeTitle: () => 'Broadway Then/Now',
    item4AssetManifest: () => [],
    item4AssetCaptionForAiContext: () => '',
    airtableFetch: async (_env, _table, id) => { calls.push(id); return profile; },
    item4PulsePipelineStage: async (_env, _stage, body) => {
      calls.push(body.market);
      return {response:{ok:true},payload:{details:{themes:{slides:[],post_caption:'LA',hashtags:'#LA'}}}};
    },
  };
  const fn = vm.runInNewContext(`(${source.slice(start,end).trim()}
)`, context);
  return {fn,calls};
}
const parent = {id:'parent',fields:{Content_Profile:['la'],Market_Name:'Chicago'}};
test('selected profile controls market even when parent lookup is stale or absent', async () => {
  const {fn,calls} = harness({fields:{Market_Name:'Los Angeles'}});
  await fn({}, {fields:{Content_Profile:['la']}}, parent, 0);
  assert.deepEqual(calls,['la','Los Angeles']);
});
test('missing or conflicting profile authority stops generation', async () => {
  let {fn,calls} = harness({fields:{}});
  await assert.rejects(fn({}, {fields:{}}, parent, 0), /profile market is required/);
  assert.deepEqual(calls,['la']);
  ({fn,calls} = harness({fields:{Market_Name:'Los Angeles'}}));
  await assert.rejects(fn({}, {fields:{Content_Profile:['chicago']}}, parent, 0), /profiles differ/);
  assert.deepEqual(calls,[]);
  await assert.rejects(fn({}, {fields:{}}, {id:'parent',fields:{}}, 0), /profile market is required/);
});
test('pre-production synthetic context carries a resolved market', async () => {
  const {fn,calls} = harness(null);
  await fn({}, {fields:{}}, {fields:{Market_Name:'Miami'}}, 0);
  assert.deepEqual(calls,['Miami']);
});
