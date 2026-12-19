'use strict';
// Issue #5217: the renderer sends the R5 callback secret only as a Bearer
// header, and only when STUDIO_R5_CALLBACK_SECRET is configured.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DEFAULT_R5_DONE_CALLBACK_URL, buildR5DoneCallbackRequest } = require('./r5-done-callback');

const job = { jobId: 'job-5217', status: 'completed', renderUrl: 'https://renders.example.test/a.mp4', completedAt: 'fixture' };

test('sends the secret only in the Authorization header', () => {
  const secret = 'test-renderer-callback-secret';
  const callback = buildR5DoneCallbackRequest(job, { STUDIO_R5_CALLBACK_SECRET: ` ${secret} ` });
  assert.equal(callback.url, DEFAULT_R5_DONE_CALLBACK_URL);
  assert.equal(new URL(callback.url).search, '');
  assert.ok(!callback.url.includes(secret));
  assert.equal(callback.init.method, 'POST');
  assert.equal(callback.init.headers.Authorization, `Bearer ${secret}`);
  assert.ok(!callback.init.body.includes(secret));
  assert.deepEqual(JSON.parse(callback.init.body), {
    source: 'remotion-render-server',
    jobId: 'job-5217',
    status: 'completed',
    renderUrl: 'https://renders.example.test/a.mp4',
    completedAt: 'fixture',
    error: null,
  });
});

test('keeps a configured URL unchanged and never appends ?k=', () => {
  const url = 'https://studio.example.test/api/hooks/r5-done?trace=1';
  const callback = buildR5DoneCallbackRequest(job, { STUDIO_R5_CALLBACK_SECRET: 's', STUDIO_R5_CALLBACK_URL: url });
  assert.equal(callback.url, url);
  assert.equal(new URL(callback.url).searchParams.has('k'), false);
});

test('makes no callback when the secret is unset or blank', () => {
  assert.equal(buildR5DoneCallbackRequest(job, {}), null);
  assert.equal(buildR5DoneCallbackRequest(job, { STUDIO_R5_CALLBACK_SECRET: '   ' }), null);
  assert.equal(buildR5DoneCallbackRequest(job, { R5_CALLBACK_SECRET: 'worker-name-is-not-read' }), null);
});

test('render-server uses the helper, skips when unset, and has no token fallback', () => {
  const source = fs.readFileSync(path.join(__dirname, 'render-server.js'), 'utf8');
  const start = source.indexOf('function notifyStudioR5Done(job) {');
  const end = source.indexOf('\nfunction ', start + 10);
  const body = source.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(body, /const callback = buildR5DoneCallbackRequest\(job\);/);
  assert.match(body, /if \(!callback\) \{[\s\S]*?appendLog\(job, 'Studio R5 ping skipped[\s\S]*?return;/);
  assert.match(body, /fetch\(callback\.url, callback\.init\)/);
  assert.doesNotMatch(source, /DEFAULT_R5_DONE_CALLBACK_TOKEN|k=\$\{encodeURIComponent\(secret\)\}/);
});
