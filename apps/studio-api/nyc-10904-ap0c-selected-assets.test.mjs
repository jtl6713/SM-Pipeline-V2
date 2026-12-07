import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const reads = readFileSync(new URL("./supabase-pipeline-reads.mjs", import.meta.url), "utf8");

test("desk heal select projects selected_assets for AP0C/AP1C/FB0", () => {
  const start = reads.indexOf("function deskHealSelect(kind)");
  const body = reads.slice(start, reads.indexOf("\nfunction attachRenderHealFields", start));
  assert.match(body, /instagram_ap0c_ready/);
  assert.match(body, /instagram_ap1c_ready/);
  assert.match(body, /facebook_fb0_ready/);
  assert.match(body, /selected_assets/);
});

test("shapeDeskHealRecord stamps Selected_Assets_JSON from typed selected_assets", () => {
  const start = reads.indexOf("function shapeDeskHealRecord(row)");
  const body = reads.slice(start, reads.indexOf("\nexport async function listSupabaseDeskHealOutputs", start));
  assert.match(body, /selected_assets/);
  assert.match(body, /Selected_Assets_JSON/);
});
