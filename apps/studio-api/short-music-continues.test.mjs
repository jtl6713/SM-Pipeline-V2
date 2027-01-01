import { youtubeShortMusicSelectionIssue } from "./youtube-shorts-music-policy.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const worker = fs.readFileSync(new URL("./worker-functions-02.mjs", import.meta.url), "utf8");
const f = (row, key) => row?.fields?.[key];

function extract(source, name, context = {}) {
  context = { youtubeShortMusicSelectionIssue, ...context };
  const prefix = source.includes("export async function " + name + "(") ? "export async function "
    : source.includes("export function " + name + "(") ? "export function " : "function ";
  const start = source.indexOf(prefix + name + "(");
  assert.ok(start >= 0, "missing " + name);
  const marker = "/*__STUDIO_WORKER_END:" + name + "__*/";
  const end = source.indexOf(marker, start);
  assert.ok(end > start, "missing end of " + name);
  return vm.runInNewContext("(" + source.slice(start, end).replace(/^export /, "") + ")", context);
}

function harness(music) {
  const resolve = extract(worker, "resolvedOutputTriState", { f });
  const emptyStudioMusic = extract(worker, "emptyStudioMusic", {});
  return extract(worker, "buildOutputWorkItemEffective", {
    f,
    resolvedOutputTriState: resolve,
    studioOutputRouteSpec: () => ({ pipeline_family: "Video", content_type: "Vertical Short Video" }),
    outputEffectiveChoice: (_row, _override, req, key, def) => f(req, key) || def,
    outputEffectiveNumber: (row, key, req, master, def) => f(row, key) ?? f(req, master) ?? def,
    outputEffectiveText: (row, key, req, master) => f(row, key) || f(req, master) || "",
    item4ResolvedVideoDurationSeconds: () => 30,
    resolvedThumbnailMode: () => "Yes",
    resolveStudioRenderMusic: async () => music,
    studioIsFinishedPassthrough: () => false,
    studioIsAzFinishedVideo: () => false,
    outputWorkItemIssues: () => [],
    emptyStudioMusic,
  });
}

const req = { fields: { Background_Music_Mode: "Yes", Video_Duration_Seconds: 30, Voiceover_Mode: "No" } };
const parent = { fields: { Include_Voiceover: "No", Include_Background_Music: "Yes" } };
const defaults = {
  include_voiceover: false,
  include_background_music: true,
  include_thumbnail: true,
  default_duration: 30,
  default_video_clip_count: 6,
  default_carousel_slide_count: 5,
  default_carousel_image_mode: "Make AI Generated",
};
const output = { fields: { Platform: "Instagram", Output_Type: "Reel" } };

test("a soundtrack shorter than the video is dropped and the output continues", async () => {
  const effectiveFn = harness({
    record_id: "recShortMusic00001",
    url: "https://example.test/hip-hop-beat.mp3",
    rights_status: "Owned",
    duration_seconds: 29.022,
  });
  const row = await effectiveFn({}, output, req, parent, defaults, { recoveryHold: true });
  assert.equal(row.background_music_mode, "No");
  assert.equal(row.music.url, null);
  assert.equal(row.music.record_id, null);
  assert.equal(row.issues.length, 0);
  assert.equal(row.recovery_media_issue, undefined);
  assert.match(row.music_omitted_reason, /continues without background music/);
});

test("a soundtrack that covers the video stays on the output", async () => {
  const effectiveFn = harness({
    record_id: "recLongMusic000001",
    url: "https://example.test/clocking-in.mp3",
    rights_status: "Owned",
    duration_seconds: 84.625,
  });
  const row = await effectiveFn({}, output, req, parent, defaults);
  assert.equal(row.background_music_mode, "Yes");
  assert.equal(row.music.url, "https://example.test/clocking-in.mp3");
  assert.equal(row.music_omitted_reason, undefined);
  assert.equal(row.issues.length, 0);
});

test("a missing soundtrack still blocks instead of rendering a silent stand-in", async () => {
  const effectiveFn = harness({ record_id: null, url: null, duration_seconds: 0 });
  const row = await effectiveFn({}, output, req, parent, defaults);
  assert.equal(row.background_music_mode, "Yes");
  assert.ok(row.issues.some((issue) => /no approved catalog URL/.test(issue)));
});
