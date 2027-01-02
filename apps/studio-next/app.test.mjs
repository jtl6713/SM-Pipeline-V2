import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { askFor, each, getHome, groupIdeas, isOutdated, jarView, needed, outcome, promise, searchResult, send } from "./app.js";
import { STOPS, doingWords, fixFor, inOrder, span } from "./home.js";
import { refusal, safeName, sendVideo } from "./upload.js";
import { lengthNote, lineSeconds, looksPasted, savedNote } from "./script.js";

const profile = (count, target = 400) => ({ count, target, in_production: 0, ready_for_approval: 0, scheduled: count });
test("status follows fill against the target", () => {
  assert.deepEqual([400, 240, 239, 120, 119, 0].map(n => jarView(profile(n)).state), ["Full", "Healthy", "Getting low", "Getting low", "Running low", "Running low"]);
});
test("layers stack to the count, reach the goal line at target and never overflow", () => {
  const view = jarView({ count: 200, target: 400, in_production: 50, ready_for_approval: 50, scheduled: 100 });
  assert.deepEqual(view.parts.map(p => p.bottom), [0, 11, 22]);
  assert.equal(view.surface, 44);
  assert.equal(Math.round(jarView(profile(400)).surface), 88);
  assert.equal(Math.round(jarView(profile(900)).surface), 88);
});
test("ideas are grouped by type in the approved order", () => {
  assert.deepEqual(groupIdeas([{ type: "own" }, { type: "refresh" }]).map(g => [g.type, g.rows.length]), [["refresh", 1], ["new", 0], ["own", 1], ["script", 0]]);
  assert.deepEqual(groupIdeas([]).map(g => g.by), ["studio", "studio", "you", "you"]);
});
test("an expired sign-in and a failed read are errors, never an empty pipeline", async () => {
  await assert.rejects(getHome(async () => ({ type: "opaqueredirect", status: 0 })), e => e.signIn === true);
  await assert.rejects(getHome(async () => ({ ok: false, status: 503, json: async () => ({ error: "Down" }) })), /Down/);
  await assert.rejects(getHome(async () => ({ ok: true, status: 200, json: async () => ({}) })));
});
test("one failed idea is reported and the others still count", async () => {
  const seen = [];
  const failed = await each([1, 2, 3, 4, 5], async n => { seen.push(n); if (n === 2) throw new Error("Idea changed"); });
  assert.equal(seen.length, 5);
  assert.deepEqual(failed.map(f => f.item), [2]);
  assert.equal(outcome("Approved", 5, failed).text, "Approved 4 ideas. 1 didn't go through: Idea changed.");
  assert.equal(outcome("Approved", 1, []).text, "Approved 1 idea.");
});
test("writes go only to the new Studio's own routes, as JSON", async () => {
  let call;
  await send("POST", "ideas", { text: "x" }, async (path, options) => { call = [path, options.method, options.headers["Content-Type"], options.body]; return { ok: true, json: async () => ({ ok: true }) }; });
  assert.deepEqual(call, ["/api/next/ideas", "POST", "application/json", '{"text":"x"}']);
  const source = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.deepEqual([...new Set(source.match(/"\/api\/[^"]*"/g))].sort(), ['"/api/next/"', '"/api/next/find?profile_id="', '"/api/next/home"', '"/api/next/works"']);
  assert.doesNotMatch(source, /setInterval|innerHTML/);
  // Storage holds the plan preview and the profile the current Studio opens on. Every use survives being refused.
  assert.equal(source.match(/localStorage/g).length, 3);
  assert.equal(source.match(/try \{[^}]*localStorage/g).length, 3);
});
test("the version shown matches the files the page loads", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const version = /Studio version (\d+\.\d+\.\d+)</.exec(html)[1];
  assert.equal(html.match(/\?v=([\d.]+)"/g).length, 2);
  for (const ref of html.match(/\?v=([\d.]+)"/g)) assert.equal(ref, `?v=${version}"`);
});
test("the writer page loads the same release and saves only through the new Studio", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8"), version = /Studio version (\d+\.\d+\.\d+)</.exec(html)[1];
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8"), script = readFileSync(new URL("./script.js", import.meta.url), "utf8");
  for (const file of ["script", "home", "upload"]) assert.ok(app.includes(`"./${file}.js?v=${version}"`));
  assert.deepEqual([...new Set(script.match(/\/api\/[a-z-]+(?:\/[a-z]+)?/g))].sort(), ["/api/media-assets", "/api/next/scripts"]);
  assert.doesNotMatch(script, /setInterval|innerHTML|fetch\(/);
  assert.equal(script.match(/localStorage/g).length, script.match(/try \{[^}]*localStorage/g).length);
  assert.doesNotMatch(html + app, /id="tabs"|getElementById\("tabs"\)/);
});
test("a pasted script is told apart from a few words about one", () => {
  assert.equal(looksPasted("A hidden garden in Lincoln Park\n"), false);
  assert.equal(looksPasted("Scene 1\nVisual: gate\nNarration: Go in."), true);
  assert.equal(looksPasted("word ".repeat(60)), true);
});
test("length is shown against the goal, or alone for a pasted script", () => {
  const line = { text: "one two three four five six seven eight nine ten" }; // 4.4 seconds
  assert.equal(lineSeconds(line.text), 4.4);
  assert.equal(lengthNote([line, line], 30).text, "About 9 of 30 seconds");
  assert.deepEqual(lengthNote(Array(8).fill(line), 30), { n: 35, over: true, text: "About 35 seconds, 5 over" });
  assert.equal(lengthNote([line, line], null).text, "About 9 seconds");
});
test("saving says what still stands between the script and its tick", () => {
  const ok = { photo: "a" }, none = { photo: null };
  assert.equal(savedNote({ photos: true, lines: [ok, ok] }).text, "Script saved. Tick it when you're ready to make it.");
  assert.match(savedNote({ photos: true, lines: [ok, none] }).text, /1 line needs a photo/);
  assert.match(savedNote({ photos: true, lines: [ok], repeat: true }).text, /used this name in the last two weeks\.$/);
  assert.equal(savedNote({ photos: false, lines: [ok] }).bad, true);
});
test("a blend keeps its two numbers apart; single choices ask for only their own", () => {
  assert.deepEqual(askFor({ mode: "blend", fresh: 5, refresh: 15 }), { new: 5, refresh: 15 });
  assert.deepEqual(askFor({ mode: "new", fresh: 10, refresh: 20 }), { new: 10, refresh: 0 });
  assert.deepEqual(askFor({ mode: "refresh", fresh: 10, refresh: 20 }), { new: 0, refresh: 20 });
});
test("a search that falls short says so", () => {
  assert.equal(searchResult({ requested: 10, found: 10 }).text, "Studio found 10 ideas. Tick the ones you want.");
  assert.match(searchResult({ requested: 10, found: 7 }).text, /^Studio found 7 of 10 ideas\. Try again/);
  assert.equal(searchResult({ requested: 10, found: 0 }).bad, true);
  assert.match(searchResult({ requested: 10, found: 4, unfinished: true }).text, /longer than usual/);
});
test("Refresh pipeline starts at what the target still needs, in fives, 50 at most", () => {
  assert.deepEqual([[368, 400], [395, 400], [400, 400], [500, 400], [10, 400]].map(([count, target]) => needed({ count, target })), [35, 5, 5, 5, 50]);
});
test("what skips the tick is said before and after a search", () => {
  assert.match(promise(5, 10, false), /until you tick it/);
  assert.match(promise(5, 0, true), /until you tick it/);
  assert.match(promise(0, 10, true), /without a tick\. Every post still needs your final approval/);
  assert.match(promise(5, 10, true), /New ideas wait for your tick/);
  assert.equal(searchResult({ requested: 10, found: 10, auto: 10 }).text, "Studio found 10 ideas. They went straight into production.");
  assert.equal(searchResult({ requested: 10, found: 10, auto: 5 }).text, "Studio found 10 ideas. 5 went straight into production. Tick the ones you want.");
});
test("an open page notices a newer release, and never reloads on doubt", async () => {
  const page = (text, ok = true) => async () => ({ ok, text: async () => text });
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8"), live = /app\.js\?v=([\d.]+)"/.exec(html)[1];
  assert.equal(await isOutdated("0.0.1", page(html)), true);
  assert.equal(await isOutdated(live, page(html)), false);
  for (const fetcher of [page("sign in"), page(html, false), async () => { throw new Error("offline"); }]) assert.equal(await isOutdated("0.0.1", fetcher), false);
  assert.equal(await isOutdated(null, page(html)), false);
});
test("the release copies the whole folder, so a new file can't be left behind", () => {
  const release = readFileSync(new URL("../../.github/workflows/deploy-cloudflare-pages-production.yml", import.meta.url), "utf8");
  assert.ok(release.includes("cp -a apps/studio-next/. /tmp/pages-deploy/next/"));
  assert.match(release, /for path in '' app\.js script\.js home\.js upload\.js /);
});
const NOW = Date.parse("2027-01-02T12:00:00Z"), ago = minutes => new Date(NOW - minutes * 60000).toISOString();
const ride = (extra = {}) => ({ id: "a", stage: 2, doing: null, made: 0, posts: 6, photos: 6, problem: null, started_at: ago(18), moved_at: ago(4), ...extra });
test("each step says what is happening and since when", () => {
  assert.equal(STOPS.length, 4);
  assert.deepEqual([0, 5, 59, 60, 1439, 1440 * 11].map(m => span(ago(m), NOW)), ["less than a minute", "5 minutes", "59 minutes", "1 hour", "23 hours", "11 days"]);
  assert.equal(span("?", NOW), null);
  assert.equal(doingWords(ride(), NOW), "Making the video, started 18 minutes ago");
  assert.equal(doingWords(ride({ made: 2 }), NOW), "Making the video, 2 of 6 done, started 18 minutes ago");
  assert.equal(doingWords(ride({ stage: 1 }), NOW), "Recording the voice, started 18 minutes ago");
  assert.equal(doingWords(ride({ stage: 0, doing: "finding", started_at: null }), NOW), "Looking for photos");
  assert.equal(doingWords(ride({ problem: "quiet", moved_at: ago(600) }), NOW), "No progress for 10 hours");
});
test("what needs the owner comes first, and every problem has somewhere to go", () => {
  const rows = [ride({ id: "late", stage: 2 }), ride({ id: "early", stage: 0 }), ride({ id: "stuck", stage: 0, problem: "photos" })];
  assert.deepEqual(inOrder(rows).map(r => r.id), ["stuck", "late", "early"]);
  assert.deepEqual(["photos", "video", "failed", "quiet"].map(problem => fixFor(ride({ problem, request_id: "recReq" }))[1]), ["ideas", "here", "pipeline", "pipeline"]);
  assert.equal(fixFor(ride({ problem: "quiet", posts: 0 }))[1], "ideas");
  assert.equal(fixFor(ride()), null);
  // The current Studio must know every page the new one opens.
  const current = readFileSync(new URL("../studio-web/assets/app-item4-1008.js", import.meta.url), "utf8"), menu = readFileSync(new URL("../studio-web/index.html", import.meta.url), "utf8");
  for (const [page, item] of [["factory", "factory"], ["ideas", "ideas"], ["production", "content"], ["pipeline", "outputs"]]) { assert.ok(current.includes(`${page}: "${item}"`)); assert.ok(menu.includes(`data-page="${item}"`)); }
});
const MB = 1024 * 1024, clip = (size, name = "IMG 1.MOV") => ({ size, name, type: "video/quicktime", slice: (a, b) => ({ size: b - a }) });
function server({ held = null, drop = 0 } = {}) {
  const log = [];
  return { log, pause: async () => {}, request: "recReq", profile: "recP",
    async call(path, options) { const body = options && JSON.parse(options.body); log.push([options?.method || "GET", path.split("?")[0].split("recReq")[1], body]);
      return path.includes("snapshot") ? { production_request_id: "recReq", assets: held ? [held] : [], multipart_part_size: 16 * MB } : path.includes("/complete") ? {} : { asset_id: "a1", part_size: 16 * MB }; },
    async put(path, chunk, bytes) { if (drop-- > 0) throw new Error("dropped"); bytes(chunk.size); const n = Number(/parts\/(\d+)/.exec(path)[1]); log.push(["PUT", n, chunk.size]); return { part_number: n, etag: "e" + n }; } };
}
test("a video goes up in parts to its own request, and a dropped part is sent again", async () => {
  const to = server({ drop: 2 }), seen = [];
  await sendVideo({ file: clip(40 * MB), size: { width: 1080, height: 1920 }, progress: part => seen.push(part), ...to });
  assert.deepEqual(to.log.filter(row => row[0] === "PUT").map(row => row[2] / MB), [16, 16, 8]);
  assert.deepEqual(to.log[1], ["POST", "/assets/upload-session", { filename: "IMG-1.MOV", size_bytes: 40 * MB, mime_type: "video/quicktime", origin_kind: "vibe-cut" }]);
  assert.deepEqual(to.log.at(-1)[2].parts.map(part => part.etag), ["e1", "e2", "e3"]);
  assert.equal(seen.at(-1), 1);
});
test("an interrupted upload is finished, never doubled or swapped", async () => {
  const held = { id: "a9", name: "IMG-1.MOV", size_bytes: 20 * MB, upload_status: "multipart_pending" }, to = server({ held });
  await sendVideo({ file: clip(20 * MB), ...to });
  assert.ok(!to.log.some(row => row[1] === "/assets/upload-session"));
  assert.equal(to.log.at(-1)[1], "/assets/upload-session/a9/complete");
  await assert.rejects(sendVideo({ file: clip(5 * MB), ...server({ held }) }), /Choose that same video/);
  assert.equal((await sendVideo({ file: clip(20 * MB), ...server({ held: { ...held, upload_status: "complete" } }) })).already, true);
});
test("only a video of a size Studio can take is sent", () => {
  assert.equal(refusal(clip(MB)), null);
  assert.match(refusal({ size: 5, name: "a.jpg" }), /video file/);
  assert.match(refusal(clip(1700 * MB)), /1\.5 GB/);
  assert.equal(safeName("my clip (1).mov"), "my-clip-1-.mov");
});
test("a finished post plays from Studio and a refresh never cuts it off", () => {
  const home = readFileSync(new URL("./home.js", import.meta.url), "utf8"), app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(home, /playsinline/);
  assert.match(home, /`\/api\/outputs\/\$\{on\.id\}\/preview`/);
  assert.match(app, /const idle = \(\) => !playing\(\)/);
  assert.match(app, /if \(!playing\(\) && !state\.busy/);
});
