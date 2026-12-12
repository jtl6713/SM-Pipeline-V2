import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const app = readFileSync(new URL("./assets/app-item4-1008.js", import.meta.url), "utf8");
const start = app.indexOf("  const IDEAS_POLL_MS = 20000;");
const end = app.indexOf("  function productionPageActive()", start);
assert.ok(start >= 0 && end > start, "ideas count poll is present");
const source = app.slice(start, end);

test("Ideas counts poll on the Production interval and leave the page alone", () => {
  assert.match(source, /const IDEAS_POLL_MS = 20000;/);
  assert.match(source, /\/api\/ideas\?limit=100&unpromoted=1&fresh=1/);
  assert.match(source, /retries: 0/);
  assert.doesNotMatch(source, /Loading ideas/);
  assert.match(app, /if \(profile === selectedProfileId && ideasPageActive\(\)\) scheduleIdeasPoll\(\)/);
  assert.match(app, /if \(page !== "ideas"\) stopIdeasPoll\(\)/);
  assert.match(app, /stopIdeasPoll\(\);\n      if \(pipelinePageActive\(\)\)/);
  assert.match(app, /if \(ideasPageActive\(\)\) refreshIdeasCounts\(\)\.finally\(scheduleIdeasPoll\)/);
  assert.match(source, /library_asset_ids/);
  assert.match(source, /candidate_media_watch/);
  assert.match(source, /window\.scrollTo\(0, windowY\)/);
});

function harness({ records, next, hidden = false, busy = false, menu = false, profile = "nyc" } = {}) {
  const renders = [];
  const selects = [];
  const timers = [];
  const body = { scrollTop: 40 };
  const list = {
    innerHTML: "<div>Current ideas</div>",
    scrollTop: 0,
    body,
    menu,
    held: null,
    querySelector(sel) {
      if (sel === ".idea-window-body") return this.body;
      if (sel === ".idea-more-actions[open]") return this.menu ? { open: true } : null;
      return null;
    },
    contains(node) { return node === this.held; },
  };
  const page = { classList: { contains: (name) => name === "active" } };
  const ctx = {
    activeIdea: null,
    candidateMediaBusy: busy,
    ideaRowWatchInFlight: new Set(),
    ideaRowDeletesInFlight: new Set(),
    ideaModeInFlight: new Set(),
    selectedProfileId: profile,
    ideasCache: records,
    document: { hidden, body: { id: "body" }, activeElement: { id: "body" } },
    window: { scrollY: 180, scrollTo(x, y) { this.scrolled = [x, y]; } },
    $(id) { return id === "ideasList" ? list : id === "page-ideas" ? page : null; },
    api: async () => next,
    populateIdeaExistingSelect(rows) { selects.push(rows); },
    renderIdeasTable(target, rows) {
      renders.push(rows);
      target.body = { scrollTop: 0 };
    },
    setTimeout(fn, ms) {
      const id = { fn, ms, cleared: false };
      timers.push(id);
      return id;
    },
    clearTimeout(id) { if (id) id.cleared = true; },
  };
  vm.createContext(ctx);
  vm.runInContext(`${source}\nglobalThis.__ideasPoll = { refreshIdeasCounts, scheduleIdeasPoll, stopIdeasPoll, ideaCountFingerprint, ideasCountsBusy, IDEAS_POLL_MS };`, ctx);
  return { ctx, list, renders, selects, timers, poll: ctx.__ideasPoll };
}

const waiting = [{
  id: "rec2553", status: "Generated", photo_wait_status: "Not Needed", asset_readiness: "Needs new media",
  required_new_image_count: 8, library_asset_ids: [], library_asset_kinds: {},
  candidate_media_watch: { enabled: true, status: "waiting", last_scan_at: "2026-12-11T20:01:52.070Z", match_ids: [] },
}];
const attached = [{
  ...waiting[0],
  library_asset_ids: ["rec2", "rec3", "rec4", "rec6", "rec7", "rec8", "rec9", "rec10"],
  library_asset_kinds: { rec2: "photo", rec3: "photo", rec4: "photo", rec6: "photo", rec7: "photo", rec8: "photo", rec9: "photo", rec10: "photo" },
  candidate_media_watch: { enabled: true, status: "matches", last_scan_at: "2026-12-11T20:18:52.182Z", match_ids: ["rec2"] },
}];

test("a changed photo count repaints and keeps the scroll position", async () => {
  const h = harness({ records: waiting, next: { live: true, records: attached } });
  await h.poll.refreshIdeasCounts();
  assert.equal(h.renders.length, 1);
  assert.equal(h.renders[0][0].library_asset_ids.length, 8);
  assert.deepEqual(h.ctx.window.scrolled, [0, 180]);
  assert.equal(h.list.body.scrollTop, 40);
  assert.equal(h.list.innerHTML, "<div>Current ideas</div>");
});

test("an unchanged count does not rebuild the list", async () => {
  const h = harness({ records: attached, next: { live: true, records: attached } });
  await h.poll.refreshIdeasCounts();
  assert.equal(h.renders.length, 0);
  assert.equal(h.selects.length, 1);
});

test("an open menu, a failed read, and a hidden tab keep the current counts", async () => {
  const open = harness({ records: waiting, next: { live: true, records: attached }, menu: true });
  await open.poll.refreshIdeasCounts();
  assert.equal(open.renders.length, 0);
  assert.deepEqual(open.ctx.ideasCache, waiting);

  const failed = harness({ records: waiting, next: null });
  failed.ctx.api = async () => { throw new Error("offline"); };
  await failed.poll.refreshIdeasCounts();
  assert.equal(failed.renders.length, 0);
  assert.equal(failed.list.innerHTML, "<div>Current ideas</div>");

  const hidden = harness({ records: waiting, next: { live: true, records: attached }, hidden: true });
  await hidden.poll.refreshIdeasCounts();
  hidden.poll.scheduleIdeasPoll();
  assert.equal(hidden.renders.length, 0);
  assert.equal(hidden.timers.length, 0);
});

test("the poll waits twenty seconds and chains another refresh", async () => {
  const h = harness({ records: waiting, next: { live: true, records: attached } });
  h.poll.scheduleIdeasPoll();
  assert.equal(h.timers.length, 1);
  assert.equal(h.timers[0].ms, 20000);
  assert.equal(h.timers[0].cleared, false);
  h.timers[0].fn();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(h.renders.length, 1);
  assert.equal(h.timers.length, 2);
  assert.equal(h.timers[1].ms, 20000);
});
