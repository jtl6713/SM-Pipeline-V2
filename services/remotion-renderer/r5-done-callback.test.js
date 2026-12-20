'use strict';
// Issue #5217: the renderer sends the R5 callback secret only as a Bearer
// header, and only when STUDIO_R5_CALLBACK_SECRET is configured.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { DEFAULT_R5_DONE_CALLBACK_URL, buildR5DoneCallbackRequest, loadR5CallbackSecretFromEnvFile } = require('./r5-done-callback');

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

function runtimeDir(envText) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r5-callback-5217-'));
  if (envText !== undefined) fs.writeFileSync(path.join(dir, '.env'), envText);
  return dir;
}

test('loads the secret from the runtime folder .env when process env has none', () => {
  const dir = runtimeDir('\uFEFF# renderer runtime\r\nOTHER=1\r\nexport STUDIO_R5_CALLBACK_SECRET = "file-secret"\r\n');
  try {
    const env = {};
    assert.equal(loadR5CallbackSecretFromEnvFile(dir, env), 'file');
    assert.equal(env.STUDIO_R5_CALLBACK_SECRET, 'file-secret');
    assert.equal(env.OTHER, undefined, 'only the callback secret is loaded');
    assert.equal(buildR5DoneCallbackRequest(job, env).init.headers.Authorization, 'Bearer file-secret');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('process env takes precedence over the .env file', () => {
  const dir = runtimeDir('STUDIO_R5_CALLBACK_SECRET=file-secret\n');
  try {
    const env = { STUDIO_R5_CALLBACK_SECRET: 'process-secret' };
    assert.equal(loadR5CallbackSecretFromEnvFile(dir, env), 'env');
    assert.equal(env.STUDIO_R5_CALLBACK_SECRET, 'process-secret');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a missing file, missing key or blank value leaves the secret unset', () => {
  for (const text of [undefined, 'OTHER=1\n', 'STUDIO_R5_CALLBACK_SECRET=\n', "STUDIO_R5_CALLBACK_SECRET=''\n", '# STUDIO_R5_CALLBACK_SECRET=commented\n']) {
    const dir = runtimeDir(text);
    try {
      const env = { STUDIO_R5_CALLBACK_SECRET: '  ' };
      assert.equal(loadR5CallbackSecretFromEnvFile(dir, env), 'unset');
      assert.equal(buildR5DoneCallbackRequest(job, env), null);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

test('render-server loads from its own folder at startup and logs only the source', () => {
  const source = fs.readFileSync(path.join(__dirname, 'render-server.js'), 'utf8');
  assert.match(source, /console\.log\(`R5 callback secret source: \$\{loadR5CallbackSecretFromEnvFile\(__dirname\)\}`\);/);
  const helper = fs.readFileSync(path.join(__dirname, 'r5-done-callback.js'), 'utf8');
  assert.doesNotMatch(helper, /console\./, 'the helper never logs');
});

test('never follows redirects and logs them as not delivered', async () => {
  const { describeR5CallbackResponse } = require('./r5-done-callback');
  const callback = buildR5DoneCallbackRequest(job, { STUDIO_R5_CALLBACK_SECRET: 's' });
  assert.equal(callback.init.redirect, 'manual');
  assert.equal(describeR5CallbackResponse({ status: 202 }), 'Studio R5 ping HTTP 202');
  for (const response of [{ status: 302 }, { status: 307 }, { type: 'opaqueredirect', status: 0 }]) {
    const line = describeR5CallbackResponse(response);
    assert.match(line, /^Studio R5 ping redirected \(HTTP \d+\); not delivered/);
    assert.doesNotMatch(line, /HTTP 2\d\d/);
  }
  assert.match(describeR5CallbackResponse({ status: 401 }), /^Studio R5 ping rejected \(HTTP 401\)/);
  assert.match(describeR5CallbackResponse({ status: 500 }), /^Studio R5 ping rejected \(HTTP 500\)/);
  // A real redirecting endpoint is reported as a redirect, not a 200.
  const http = require('node:http');
  const server = http.createServer((req, res) => {
    if (req.url === '/login') { res.writeHead(200); res.end('login page'); return; }
    res.writeHead(302, { Location: '/login' }); res.end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const url = `http://127.0.0.1:${server.address().port}/api/hooks/r5-done`;
    const real = buildR5DoneCallbackRequest(job, { STUDIO_R5_CALLBACK_SECRET: 's', STUDIO_R5_CALLBACK_URL: url });
    const response = await fetch(real.url, real.init);
    assert.match(describeR5CallbackResponse(response), /^Studio R5 ping redirected \(HTTP 302\)/);
  } finally {
    server.close();
  }
});

test('render-server logs callback responses through the redirect-aware helper', () => {
  const source = fs.readFileSync(path.join(__dirname, 'render-server.js'), 'utf8');
  const start = source.indexOf('function notifyStudioR5Done(job) {');
  const body = source.slice(start, source.indexOf('\nfunction ', start + 10));
  assert.match(body, /appendLog\(job, describeR5CallbackResponse\(response\)\);/);
  assert.doesNotMatch(body, /Studio R5 ping HTTP \$\{response\.status\}/);
});
