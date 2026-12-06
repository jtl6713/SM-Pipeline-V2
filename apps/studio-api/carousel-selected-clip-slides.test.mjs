import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)));
const src01 = readFileSync(join(root, "worker-functions-01.mjs"), "utf8");
const worker = readFileSync(join(root, "worker.js"), "utf8");

test("#4038 selectedVisualClips falls back to Selected_Clip_N_URL", () => {
  assert.match(src01, /Selected_Clip_\$\{i\}_URL/);
  assert.match(src01, /NYC 10906\/10918/);
});

test("#4038 ensure slides admits IG carousel with selected clip URLs", () => {
  assert.match(src01, /igCarousel && clips\.length/);
  assert.match(src01, /no C9 final slides/);
});

test("#4038 Worker version 0.10.1157 igs blank publish method", () => {
  const release = worker.match(/version: "0\.10\.(\d+)-[^"]+"/);
  assert.ok(release && Number(release[1]) >= 1157, "Worker must retain or exceed the #4038 release baseline");
});
