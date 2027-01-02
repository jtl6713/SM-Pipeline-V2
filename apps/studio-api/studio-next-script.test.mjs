import test from "node:test";
import assert from "node:assert/strict";
import { handleNextScriptRead, handleNextWrite, isNextWrite } from "./studio-next-ideas.mjs";
import { lineSeconds, matchPhotos, narrationLines, pastedScenes, pastedTitle, searchWords, toStoryboard } from "./studio-next-script.mjs";
import { smallPhotoPreview } from "./studio-next-photo.mjs";
import { normalizeStoryFirst, upsertStoryFirstNotes } from "./idea-first-storyboard.mjs";

const P = "recT2rbKX3MF7cVFU", IDEA = "recIdea0000000001", A = "recPhotoA00000001", B = "recPhotoB00000001", C = "recPhotoC00000001";
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const words = scenes => scenes.map(s => s.text);

const GROK = `Here's your full short!

**Title: The Garden Nobody Finds**

### Scene 1 (0-5 seconds)
**Visual:** Wide shot of Alfred Caldwell Lily Pool gate in Lincoln Park at sunrise.
**Narration:** "There's a gate in Lincoln Park most people walk right past."
**Text on screen:** "The secret garden"
*Music: soft piano*

---

### Scene 2 (5-10 seconds)
**Visual:**
Stone path beside the pond, prairie plants on both sides.
**Voiceover (Narrator):**
Behind it, the city goes quiet.

### Scene 3: The Payoff
- **Visual**: Close-up of lily pads on still water.
- **Narrator**: *It's free. And it's been here since 1938.*

**Caption:** Would you have noticed the gate? #Chicago`;
test("a script pasted from another assistant keeps every spoken word, shot and screen text", () => {
  assert.deepEqual(pastedScenes(GROK), [
    { text: "There's a gate in Lincoln Park most people walk right past.", visual: "Wide shot of Alfred Caldwell Lily Pool gate in Lincoln Park at sunrise.", overlay: "The secret garden" },
    { text: "Behind it, the city goes quiet.", visual: "Stone path beside the pond, prairie plants on both sides.", overlay: "" },
    { text: "It's free. And it's been here since 1938.", visual: "Close-up of lily pads on still water.", overlay: "" }]);
  assert.equal(pastedTitle(GROK), "The Garden Nobody Finds");
});
test("other common layouts are understood", () => {
  assert.deepEqual(words(pastedScenes("[0:00-0:05]\nVisual: Train on the tracks\nVO: First line here.\n[0:05-0:10]\nVisual: River bend\nVO: Second line here.")), ["First line here.", "Second line here."]);
  assert.deepEqual(words(pastedScenes("Visual: Train\nNarration: One here.\n\nVisual: River\nNarration: Two here.")), ["One here.", "Two here."]);
  assert.deepEqual(pastedScenes("| Scene | Visual | Narration |\n|---|---|---|\n| 1 | The gate | \"Go in.\" |\n| 2 | The pond | Stay a while. |"),
    [{ text: "Go in.", visual: "The gate", overlay: "" }, { text: "Stay a while.", visual: "The pond", overlay: "" }]);
  assert.equal(pastedScenes("A hidden garden in Lincoln Park"), null);
  assert.equal(pastedScenes("Visit: the zoo\nThen: lunch"), null);
});
test("plain narration becomes lines, and nothing is dropped when there are too many", () => {
  assert.deepEqual(words(narrationLines("The best seat costs one fare. Stand by the window! Which stop?")), ["The best seat costs one fare.", "Stand by the window!", "Which stop?"]);
  const many = Array.from({ length: 20 }, (_, i) => `Line number ${i}.`);
  const lines = narrationLines(many.join("\n"));
  assert.equal(lines.length, 12);
  assert.equal(words(lines).join(" "), many.join(" "));
});

const photo = (id, name, extra = {}) => ({ id, fields: { "Asset Name": name, ...extra } });
const LIBRARY = [photo(A, "Lincoln Park Zoo 3", { Location: "Lincoln Park Zoo, Chicago", Visible_Subjects: "lion, fence" }),
  photo(B, "Alfred Caldwell Lily Pool 2", { Location: "Alfred Caldwell Lily Pool, Chicago", Visible_Subjects: "pond, lily pads, stone path" }),
  photo(C, "Garfield Park Conservatory 1", { Location: "Garfield Park Conservatory, Chicago", Visible_Subjects: "ferns, palm, glass roof" })];
test("a photo of another place is never chosen for a named place", () => {
  const [line] = matchPhotos([{ text: "Ferns everywhere.", visual: "Ferns and palm trees at Lincoln Park Conservatory" }], LIBRARY, { market: "Chicago" });
  assert.equal(line.photo, null);
  assert.ok(line.photos.some(p => p.id === C)); // offered, so the user decides
});
test("a photo that only shares the setting is offered, not chosen", () => {
  const sign = photo(A, "Woodstock Illinois 4", { Visible_Subjects: "brick building, sign, sidewalk" }), pizza = photo(B, "Deep Dish Pizza 8", { Visible_Subjects: "pizza, brick oven, sign" });
  const line = [{ text: "It's a ritual.", visual: "Brick restaurant building with a neon sign" }];
  assert.equal(matchPhotos(line, [sign, LIBRARY[2]], { theme: "What deep dish pizza is really like" })[0].photo, null);
  assert.equal(matchPhotos(line, [sign, pizza, LIBRARY[2]], { theme: "What deep dish pizza is really like" })[0].photo, B);
});
test("each photo is chosen once, and the user's own choice stays", () => {
  const visual = "Lily pads on the pond at Alfred Caldwell Lily Pool";
  const lines = matchPhotos([{ text: "One.", visual }, { text: "Two.", visual }, { text: "Three.", visual: "x", photo: A }], LIBRARY, { market: "Chicago" });
  assert.deepEqual(lines.map(l => l.photo), [B, null, A]);
  assert.deepEqual(matchPhotos([{ text: "Nothing like it.", visual: "Submarine" }], LIBRARY)[0], { text: "Nothing like it.", visual: "Submarine", photo: null, photos: [] });
});
test("the storyboard is one the approval path accepts, in order and end to end", () => {
  const story = toStoryboard([{ text: "First spoken line here.", visual: "", overlay: "", photo: null }, { text: "Second spoken line.", visual: "Vertical frame of the river bending past very tall glass towers at dusk", overlay: "Look up", photo: A }], P, "The river", HttpError);
  const saved = normalizeStoryFirst(story, P);
  assert.equal(saved.scenes[0].visual, "The river, photo 1");
  assert.equal(saved.scenes[1].state, "media_approved");
  assert.equal(saved.scenes[1].on_screen_text, "Look up");
  assert.equal(saved.target_seconds, Number(saved.scenes[1].time.split("-")[1]));
  assert.ok(lineSeconds("one two three four five") > 2);
});

const profile = { id: P, fields: { Active: true, Studio_Next_Open: true, Organization: ["recOrg00000000001"], Market_Name: "Chicago" } };
const auth = { organization: { record_id: "recOrg00000000001" } };
const LINES = [{ text: "First spoken line.", visual: "The pond", photo: B }, { text: "Second spoken line.", visual: "The gate", photo: null }];
const saved = (lines = LINES, fields = {}) => ({ id: IDEA, fields: { Candidate_Title: "The garden", Candidate_Status: "Generated", Studio_Production_Source: "script_a_short", Content_Profile: [P],
  Idea_Summary: lines.map(l => l.text).join("\n"), Production_Config_Notes: upsertStoryFirstNotes("", toStoryboard(lines.map(l => ({ overlay: "", ...l })), P, "The garden", HttpError), P), ...fields } });
function run(method, path, body, { record = saved(), library = LIBRARY, scenes = [], open = profile, failPatch = false } = {}) {
  const calls = [], url = new URL("https://studio.test/api/next/" + path);
  const log = name => async request => { const sent = await request.json(); calls.push([name, sent]); if (name === "update" && failPatch) throw new HttpError(409, "no"); return new Response(JSON.stringify({ ok: true, record: { id: IDEA } })); };
  const deps = { HttpError, requirePermission: (_a, p) => calls.push(["need", p]), respond: (_r, _e, data) => data, readProfile: async () => open, createIdea: log("create"), updateIdea: log("update"),
    loadIdea: async () => record, listPhotos: async (_e, options) => { calls.push(["photos", options.profileId, options.everyWord]); if (!library) throw new Error("down"); const has = row => options.everyWord.every(word => JSON.stringify(row.fields).toLowerCase().includes(word)); return { records: library.filter(has), offset: null }; }, photoProblem: row => row.fields.Bad || null,
    writeScript: async (_e, idea, _c, options) => { calls.push(["write", idea.fields.Idea_Summary, options]); return { scenes }; }, approveScript: async (request, _s, target) => { calls.push(["approve", target.pathname, await request.json()]); return "approved"; } };
  const request = new Request(url, { method, ...(method === "GET" ? {} : { body: JSON.stringify({ profile_id: P, ...body }) }) });
  return { calls, done: method === "GET" ? handleNextScriptRead(request, {}, url, auth, deps) : handleNextWrite(request, {}, url, auth, null, deps) };
}
test("pasted words are used as they are, without the writer", async () => {
  const r = run("POST", "script/write", { text: GROK, exact: true }), out = await r.done;
  assert.equal(out.title, "The Garden Nobody Finds");
  assert.equal(out.lines[0].photo, B);
  assert.deepEqual(words(out.lines), words(pastedScenes(GROK)));
  assert.ok(!r.calls.some(c => c[0] === "write" || c[0] === "create"));
});
test("an idea is written to the chosen length, and the library being down does not lose the script", async () => {
  const r = run("POST", "script/write", { text: "A hidden garden in Lincoln Park.", seconds: 15 }, { scenes: [{ voiceover_text: "Go in.", suggested_visual: "Gate" }, { voiceover_text: "Stay.", suggested_visual: "Pond" }], library: null }), out = await r.done;
  assert.equal(out.title, "A hidden garden in Lincoln Park");
  assert.deepEqual(out.lines.map(l => [l.text, l.photo]), [["Go in.", null], ["Stay.", null]]);
  const [, brief, options] = r.calls.find(c => c[0] === "write");
  assert.match(brief, /about 15 seconds/);
  assert.deepEqual(options, { creativeFirst: true, requiredSceneCount: 3 });
  await assert.rejects(run("POST", "script/write", { text: "A garden", seconds: 30 }).done, e => e.status === 502);
});
test("pasted problems say which scene", async () => {
  await assert.rejects(run("POST", "script/write", { exact: true, text: "Scene 1\nVisual: a\nNarration: One.\nScene 2\nVisual: b\nScene 3\nNarration: Three." }).done, e => e.status === 422 && /^Scene 2 has no narration/.test(e.message));
  await assert.rejects(run("POST", "script/write", { exact: true, text: Array.from({ length: 13 }, (_, i) => `Scene ${i + 1}\nNarration: Line ${i}.`).join("\n") }).done, e => /13 scenes/.test(e.message));
});
test("saving waits for the tick: a plain create first, then the checked photos, and no production call", async () => {
  const r = run("POST", "scripts", { title: "The garden", lines: LINES });
  assert.deepEqual(await r.done, { ok: true, id: IDEA, photos: true, title_used_recently: false });
  const [, made] = r.calls.find(c => c[0] === "create"), [, patch] = r.calls.find(c => c[0] === "update");
  assert.equal(made.input_kind, "story-first");
  assert.ok(made.storyboard.scenes.every(s => !s.assigned_asset_id));
  assert.equal(made.summary, "First spoken line.\nSecond spoken line.");
  assert.equal(patch.storyboard.scenes[0].assigned_asset_id, B);
  assert.ok(!r.calls.some(c => c[0] === "approve"));
  // The script is safe even when a photo is refused.
  assert.deepEqual(await run("POST", "scripts", { title: "The garden", lines: LINES }, { failPatch: true }).done, { ok: true, id: IDEA, photos: false, title_used_recently: false });
  for (const bad of [{ title: "", lines: LINES }, { title: "x", lines: [LINES[0]] }, { title: "x", lines: [LINES[0], { ...LINES[1], photo: B }] }, { title: "x", lines: [LINES[0], { text: " " }] }])
    await assert.rejects(run("POST", "scripts", bad).done, e => e.status === 400);
});
test("a tick needs the words the user read and a photo for every line", async () => {
  const text = "First spoken line.\nSecond spoken line.";
  const short = run("POST", `scripts/${IDEA}/approve`, { text });
  await assert.rejects(short.done, e => e.status === 409 && /^1 line still needs a photo/.test(e.message));
  assert.ok(!short.calls.some(c => ["approve", "update"].includes(c[0])));
  const full = saved([LINES[0], { ...LINES[1], photo: A }]);
  const ready = run("POST", `scripts/${IDEA}/approve`, { text }, { record: full });
  assert.equal(await ready.done, "approved");
  assert.deepEqual(ready.calls.at(-1), ["approve", `/api/ideas/${IDEA}/storyboard-handoff`, { approve_storyboard: true }]);
  assert.deepEqual(ready.calls.filter(c => c[0] === "need").map(c => c[1]), ["ideas_promote", "production_configure"]);
  for (const bad of [{ body: { text: "Older" } }, { record: saved(LINES, { Candidate_Status: "Approved" }) }, { record: saved(LINES, { Studio_Hold_At: "x" }) }, { record: saved(LINES, { Content_Profile: ["recOther000000001"] }) }])
    await assert.rejects(run("POST", `scripts/${IDEA}/approve`, bad.body || { text }, { record: bad.record || full }).done, e => [404, 409].includes(e.status));
});
test("a photo that arrived since is used at the tick", async () => {
  const lines = [LINES[0], { text: "Second spoken line.", visual: "Lion at Lincoln Park Zoo", photo: null }];
  const r = run("POST", `scripts/${IDEA}/approve`, { text: "First spoken line.\nSecond spoken line." }, { record: saved(lines) });
  assert.equal(await r.done, "approved");
  assert.deepEqual(r.calls.find(c => c[0] === "update")[1].storyboard.scenes.map(s => s.assigned_asset_id), [B, A]);
});
test("a saved script opens for editing, only on an open profile", async () => {
  const out = await run("GET", `scripts/${IDEA}?profile_id=${P}`).done;
  assert.deepEqual(out.lines.map(l => [l.text, l.photo]), [["First spoken line.", B], ["Second spoken line.", null]]);
  const closed = { ...profile, fields: { ...profile.fields, Studio_Next_Open: undefined } };
  for (const [method, path] of [["GET", `scripts/${IDEA}?profile_id=${P}`], ["POST", "scripts"], ["POST", "script/write"], ["POST", "script/photos"], ["PATCH", "scripts/" + IDEA], ["POST", `scripts/${IDEA}/approve`]])
    await assert.rejects(run(method, path, { text: "x", lines: LINES }, { open: closed }).done, e => e.status === 403);
  assert.ok(isNextWrite("/api/next/scripts", "POST") && !isNextWrite("/api/next/scripts", "DELETE") && !isNextWrite("/api/next/scripts/" + IDEA, "GET"));
});
test("a search returns every photo that has the words, however many, and none that would be refused later", async () => {
  const many = Array.from({ length: 1200 }, (_, i) => photo("recRiver" + String(i).padStart(9, "0"), i === 1199 ? "Chicago River 1" : "Boat " + i, { Visible_Subjects: "river", ...(i === 5 ? { Bad: "blocked" } : {}) }));
  const r = run("POST", "script/photos", { find: "Chicago River", taken: [A] }, { library: [...many, ...LIBRARY] }), out = await r.done;
  assert.equal(out.photos.length, 1199);
  assert.equal(out.photos[0].name, "Chicago River 1"); // the exact words come first, old or new
  assert.deepEqual(r.calls.find(c => c[0] === "photos")[2], ["river"]);
  assert.deepEqual(searchWords("Chicago", "Chicago"), ["chicago"]);
  assert.deepEqual(searchWords("photos of the bridges at night"), ["bridge", "night"]);
  const near = await run("POST", "script/photos", { find: "lion glass" }).done;
  assert.deepEqual([near.close, near.photos.map(p => p.id)], [true, [A, C]]);
  assert.deepEqual(await run("POST", "script/photos", { find: "submarine" }).done, { ok: true, photos: [], close: false });
});
test("more photos can be looked up in the user's words", async () => {
  const out = await run("POST", "script/photos", { text: "", visual: "lily pads pond", taken: [A] }).done;
  assert.deepEqual([out.photo, out.photos.map(p => p.id)], [B, [B]]);
});
test("grid pictures are small JPEGs, and anything odd falls back to the normal preview", async () => {
  const row = "drive123", jpeg = type => async url => { asked = url; return new Response(new Uint8Array(500), { headers: { "Content-Type": type } }); };
  let asked = "";
  const small = await smallPhotoPreview(row, "small", jpeg("image/jpeg"));
  assert.match(asked, /drive123=w240-rj$/);
  assert.match(small.headers.get("Cache-Control"), /^private/);
  assert.equal(await smallPhotoPreview(row, null, jpeg("image/jpeg")), null);
  assert.equal(await smallPhotoPreview(row, "small", jpeg("text/html")), null);
  assert.equal(await smallPhotoPreview(row, "small", async () => new Response("", { status: 404 })), null);
});
