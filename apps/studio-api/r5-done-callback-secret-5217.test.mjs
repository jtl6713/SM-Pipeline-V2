// Issue #5217: the R5 render-done callback accepts only a Bearer secret from
// Worker secrets, and every rejected request returns before any datastore,
// settings or network call.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { r5DoneCallbackSecret, handleR5DoneCallback } from "./worker-functions-03.mjs";

const CURRENT = "test-current-callback-secret";
const PREVIOUS = "test-previous-callback-secret";
const CALLBACK_URL = "https://studio.example.test/api/hooks/r5-done";

// Records every env key the handler reads. Only the two callback secrets may
// be read on a rejected path; anything else would mean config or datastore work.
function trackedEnv(values = {}) {
  const reads = new Set();
  const env = new Proxy(values, {
    get(target, key) {
      if (typeof key === "string") reads.add(key);
      return target[key];
    },
  });
  return { env, reads };
}

function request({ method = "POST", authorization = "", query = "" } = {}) {
  const headers = new Headers();
  if (authorization) headers.set("Authorization", authorization);
  return {
    method,
    url: CALLBACK_URL + query,
    headers,
    json() {
      throw Object.assign(new Error("auth passed"), { authPassed: true });
    },
  };
}

async function withFetchSpy(run) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (...args) => {
    calls.push(args);
    throw new Error("network is not allowed in this test");
  };
  try {
    await run();
  } finally {
    globalThis.fetch = original;
  }
  return calls;
}

async function expectRejected(req, values, status) {
  const { env, reads } = trackedEnv(values);
  const calls = await withFetchSpy(async () => {
    await assert.rejects(handleR5DoneCallback(req, env, null), (error) => {
      assert.equal(error.status, status);
      assert.notEqual(error.authPassed, true);
      return true;
    });
  });
  assert.deepEqual(calls, [], "rejected callback must not call fetch");
  for (const key of reads) {
    assert.ok(["R5_CALLBACK_SECRET", "R5_CALLBACK_SECRET_PREVIOUS"].includes(key), "unexpected env read: " + key);
  }
}

async function expectAccepted(req, values) {
  const { env } = trackedEnv(values);
  const calls = await withFetchSpy(async () => {
    await assert.rejects(handleR5DoneCallback(req, env, null), (error) => error.authPassed === true);
  });
  assert.deepEqual(calls, [], "authentication itself must not call fetch");
}

test("secret resolves from R5_CALLBACK_SECRET, then R5_CALLBACK_SECRET_PREVIOUS, with no other source", () => {
  assert.deepEqual(r5DoneCallbackSecret({ R5_CALLBACK_SECRET: CURRENT, R5_CALLBACK_SECRET_PREVIOUS: PREVIOUS }), [CURRENT, PREVIOUS]);
  assert.deepEqual(r5DoneCallbackSecret({ R5_CALLBACK_SECRET: ` ${CURRENT} ` }), [CURRENT]);
  assert.deepEqual(r5DoneCallbackSecret({ R5_CALLBACK_SECRET_PREVIOUS: PREVIOUS }), [PREVIOUS]);
  assert.deepEqual(r5DoneCallbackSecret({ STUDIO_R5_CALLBACK_SECRET: CURRENT }), []);
  assert.deepEqual(r5DoneCallbackSecret({}), []);
  assert.equal(r5DoneCallbackSecret.constructor.name, "Function", "secret lookup must be synchronous: no settings read");
});

test("current and previous secrets are both accepted as Bearer tokens", async () => {
  const both = { R5_CALLBACK_SECRET: CURRENT, R5_CALLBACK_SECRET_PREVIOUS: PREVIOUS };
  await expectAccepted(request({ authorization: `Bearer ${CURRENT}` }), both);
  await expectAccepted(request({ authorization: `bearer ${PREVIOUS}` }), both);
  await expectAccepted(request({ authorization: `Bearer ${PREVIOUS}` }), { R5_CALLBACK_SECRET_PREVIOUS: PREVIOUS });
});

test("wrong, missing and query-only tokens are rejected with 401 before any datastore or fetch", async () => {
  const both = { R5_CALLBACK_SECRET: CURRENT, R5_CALLBACK_SECRET_PREVIOUS: PREVIOUS };
  await expectRejected(request({ authorization: "Bearer wrong-secret" }), both, 401);
  await expectRejected(request({ authorization: `Bearer ${CURRENT}x` }), both, 401);
  await expectRejected(request(), both, 401);
  await expectRejected(request({ authorization: "Bearer " }), both, 401);
  await expectRejected(request({ authorization: CURRENT }), both, 401);
  await expectRejected(request({ query: `?k=${CURRENT}` }), both, 401);
  await expectRejected(request({ authorization: "Bearer wrong", query: `?k=${CURRENT}` }), both, 401);
});

test("non-POST is rejected with 405 before any secret, datastore or fetch", async () => {
  for (const method of ["GET", "PUT", "DELETE"]) {
    await expectRejected(request({ method, authorization: `Bearer ${CURRENT}` }), { R5_CALLBACK_SECRET: CURRENT }, 405);
  }
});

test("an unconfigured Worker rejects every callback before any datastore or fetch", async () => {
  const original = console.error;
  console.error = () => {};
  try {
    await expectRejected(request({ authorization: `Bearer ${CURRENT}` }), {}, 503);
    await expectRejected(request({ authorization: "Bearer anything" }), { STUDIO_R5_CALLBACK_SECRET: CURRENT }, 503);
  } finally {
    console.error = original;
  }
});

test("handler source: no settings lookup, no query token, auth before listRecords", () => {
  const source = fs.readFileSync(new URL("./worker-functions-03.mjs", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const secretStart = source.indexOf("export function r5DoneCallbackSecret(");
  const secretEnd = source.indexOf("/*__STUDIO_WORKER_END:r5DoneCallbackSecret__*/", secretStart);
  const handlerStart = source.indexOf("export async function handleR5DoneCallback(");
  const handlerEnd = source.indexOf("/*__STUDIO_WORKER_END:handleR5DoneCallback__*/", handlerStart);
  assert.ok(secretStart >= 0 && secretEnd > secretStart && handlerStart >= 0 && handlerEnd > handlerStart);
  const secret = source.slice(secretStart, secretEnd);
  const handler = source.slice(handlerStart, handlerEnd);
  assert.doesNotMatch(secret, /studioSettingsByName|STUDIO_R5_DONE_HOOK_TOKEN|await/);
  assert.doesNotMatch(handler, /searchParams|queryToken/);
  assert.match(handler, /timingSafeSecretEqual\(presented, expected\)/);
  const auth = handler.indexOf('throw new HttpError(401, "Invalid R5 callback secret")');
  assert.ok(auth > 0 && auth < handler.indexOf("listRecords("), "auth must run before any listRecords call");
  const worker = fs.readFileSync(new URL("./worker.js", import.meta.url), "utf8");
  assert.doesNotMatch(worker, /STUDIO_R5_DONE_HOOK_TOKEN/);
  assert.doesNotMatch(source, /STUDIO_R5_DONE_HOOK_TOKEN/);
});

// Part 1 of 2 (#5217): scoped to the Studio API. The renderer still carries
// its literal until part 2, which widens this check to the whole repository.
test("no hardcoded R5 callback token literal remains in tracked Studio API source", (t) => {
  let tracked;
  try {
    execFileSync("git", ["rev-parse", "--is-inside-work-tree"], { stdio: "ignore" });
    tracked = true;
  } catch {
    tracked = false;
  }
  if (!tracked) {
    t.skip("not a git checkout");
    return;
  }
  const needle = ["r5", "done_"].join("");
  let output = "";
  try {
    output = execFileSync("git", ["grep", "-n", "-I", "-F", needle, "--", "apps/studio-api"], {
      cwd: new URL("../..", import.meta.url),
      encoding: "utf8",
    });
  } catch (error) {
    // git grep exits 1 when nothing matches.
    if (error.status !== 1) throw error;
  }
  assert.equal(output.trim(), "", "R5 callback token literal found in tracked files");
});
