import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const WORKFLOW = ".github/workflows/deploy-cloudflare-worker-production.yml";
const deploy = readFileSync(new URL(`../../${WORKFLOW}`, import.meta.url), "utf8");
const NOTE = "deploy/cloudflare-worker-production.txt";
const WORKER = "apps/studio-api/worker.js";
const SELF = "apps/studio-api/outage-release-exception-4874.test.mjs";
const MOVE = ["apps/studio-api/owner-outage-move-4874.mjs", "apps/studio-api/owner-outage-move-4874.test.mjs"];

function script(name) {
  const block = deploy.split(`      - name: ${name}\n`)[1].split(/\n      - name: /)[0];
  return block.split("        run: |\n")[1].split("\n").map((line) => line.replace(/^ {10}/, "")).join("\n")
    .replace(/\n +#[^\n]*$/, "\n");
}

/** Runs the real step in a scratch repository with a fake PC and clock. */
function decide({ http = "530", now = "2026-12-25T04:00:00Z", note = true, version = true, extra = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "outage-release-"));
  try {
    const put = (path, body) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), body); };
    const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: dir, encoding: "utf8" }).trim();
    git("init", "-q");
    git("remote", "add", "origin", dir);
    git("config", "uploadpack.allowAnySHA1InWant", "true");
    for (const path of [WORKFLOW, NOTE, WORKER, SELF, ...MOVE]) put(path, "old\n");
    git("add", "."); git("commit", "-qm", "before");
    const before = git("rev-parse", "HEAD");
    put(WORKFLOW, "new\n");
    for (const path of [SELF, ...MOVE]) put(path, "new\n");
    put(NOTE, `old\n${note ? "2026-12-24 ET — 0.10.1453-outage-move-rotation-4874: x" : "another release"}\n`);
    put(WORKER, version ? 'version: "0.10.1453-outage-move-rotation-4874",\n' : "new\n");
    if (extra) put("apps/studio-api/other.mjs", "x\n");
    git("add", "."); git("commit", "-qm", "after");
    const bin = join(dir, ".git", "fakebin");
    mkdirSync(bin);
    writeFileSync(join(bin, "curl"), `#!/bin/bash\nprintf '%s' '${http}'\n`);
    writeFileSync(join(bin, "date"), `#!/bin/bash\nif [[ "$*" == *" -d "* ]]; then exec /bin/date "$@"; fi\nexec /bin/date -u -d '${now}' +%s\n`);
    for (const file of ["curl", "date"]) chmodSync(join(bin, file), 0o755);
    const envFile = join(dir, ".git", "github-env");
    writeFileSync(envFile, "");
    const run = spawnSync("bash", ["-c", script("Determine one-time offline PC release exception (4874)")], {
      cwd: dir, encoding: "utf8", env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, BEFORE_SHA: before, GITHUB_ENV: envFile },
    });
    return { status: run.status, allowed: readFileSync(envFile, "utf8") === "OFFLINE_PC_RELEASE_4874=true\n", log: run.stdout + run.stderr };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test("the approved release may skip the PC checks while the PC is unreachable", () => {
  const result = decide();
  assert.equal(result.status, 0, result.log);
  assert.equal(result.allowed, true, result.log);
});

test("a PC that answers, or any other failure, keeps the ordinary checks", () => {
  for (const http of ["200", "401", "500", "502", "000", ""]) {
    const result = decide({ http });
    assert.equal(result.status, 0, result.log);
    assert.equal(result.allowed, false, http);
  }
});

test("a later release or a late rerun gets no exception", () => {
  assert.equal(decide({ note: false }).allowed, false);
  assert.equal(decide({ now: "2026-12-27T14:00:00Z" }).allowed, false);
});

test("extra changes or a different version stop the release", () => {
  for (const change of [{ extra: true }, { version: false }]) {
    const result = decide(change);
    assert.notEqual(result.status, 0);
    assert.equal(result.allowed, false);
  }
});

test("only the two PC checks honor the exception, and their local tests still run", () => {
  assert.equal(deploy.match(/\$\{OFFLINE_PC_RELEASE_4874:-\}/g).length, 2);
  for (const [name, tests] of [
    ["Fail closed unless active runner exposes shared Worker admission broker", ["ready-production-release-readback", "worker-shared-admission"]],
    ["Verify exact Quality Agent runner route and focused tests", ["quality-native-media-rebuild", "quality-factory-handoff-cron", "quality-native-review-repair"]],
  ]) {
    const body = script(name);
    const skipped = body.split('if [[ "${OFFLINE_PC_RELEASE_4874:-}" == true ]]; then')[1].split("\nfi\n")[0];
    for (const file of tests) assert.match(skipped, new RegExp(`node --test [^\\n]*${file}\\.test\\.mjs`));
    assert.match(body.split("\nfi\n").at(-1), /test "\$(?:status|code|snapshot_code)" = "401"/);
  }
});
