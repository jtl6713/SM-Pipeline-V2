import test from "node:test";
import assert from "node:assert/strict";
import worker from "./worker.js";

// #5217: a rejected hook request must come back as the handler's own HTTP
// error (401), not escape the fetch handler's catch as an uncaught 1101/500.
const env = { R5_CALLBACK_SECRET: "fixture-only-secret", SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "mock-only" };
const post = (auth) => new Request("https://studio.example/api/hooks/r5-done", {
  method: "POST", headers: { "Content-Type": "application/json", ...(auth ? { Authorization: auth } : {}) }, body: "{}",
});

for (const [name, auth] of [["no secret", null], ["wrong bearer", "Bearer not-the-secret"]]) {
  test(`r5-done with ${name} resolves to a clean 401`, async () => {
    const res = await worker.fetch(post(auth), env, { waitUntil() {} });
    assert.equal(res.status, 401);
    assert.match((await res.json()).error, /Invalid R5 callback secret/);
  });
}

test("hook routes await their handlers so rejections reach the catch", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("./worker.js", import.meta.url), "utf8");
  assert.match(src, /return await handleR5DoneCallback\(request, env, ctx\);/);
  assert.match(src, /return await handleRr2ReviewDecision\(request, env, url\);/);
});
