/**
 * New Studio "Script a short" (#6221).
 *
 * A script is saved as the same storyboard idea the current Studio uses, so the
 * proven approval and production path runs it unchanged. It waits as a normal
 * "Generated" idea; that path refuses it until the tick records the approval.
 * Photos shown while writing come from the profile's own library in one read.
 */
import { assertStoryboardSceneContent, storyboardSceneCorruptionErrors } from "./storyboard-scene-content.mjs";
import { parseStoryFirstNotes } from "./idea-first-storyboard.mjs";
import { scriptedShortPublishableTitle } from "./scripted-short-title.mjs";

const RECORD = /^rec[A-Za-z0-9]{14}$/;
export const NEXT_SCRIPT_ROUTE = /^\/api\/next\/scripts(?:\/(rec[A-Za-z0-9]{14})(\/approve)?)?$/;
export const NEXT_WRITE_ROUTE = "/api/next/script/write";
export const NEXT_PHOTOS_ROUTE = "/api/next/script/photos";
/** Spoken lines asked for at each length. */
export const SCRIPT_LENGTHS = { 15: 3, 30: 6, 45: 8, 60: 10 };
export const LINES_MAX = 12, LINE_MAX = 600, SECONDS_MAX = 180, PASTE_MAX = 20000;
const PICKS = 24;
/** Reading time at a natural pace. The page shows the same number; the recorded voice sets the real length. */
export const lineSeconds = text => Math.max(1.6, String(text || "").split(/\s+/).filter(Boolean).length / 2.5 + 0.4);

export const isScriptWrite = (path, method) => method === "POST" && (path === NEXT_WRITE_ROUTE || path === NEXT_PHOTOS_ROUTE || /^\/api\/next\/scripts(?:\/rec[A-Za-z0-9]{14}\/approve)?$/.test(path))
  || method === "PATCH" && /^\/api\/next\/scripts\/rec[A-Za-z0-9]{14}$/.test(path);

const flat = value => String(value ?? "").replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim();
/** Drops markdown marks and the quotes around a whole spoken line. */
const plain = value => {
  const text = flat(String(value ?? "").replace(/\*\*|__|`/g, "").replace(/(^|\s)\*(\S[^*]*)\*(?=\s|$|[.,!?])/g, "$1$2"));
  const quoted = /^["\u201c]([^"\u201c\u201d]+)["\u201d]$/.exec(text);
  return (quoted ? quoted[1] : text).trim();
};

const SPOKEN = /^(?:exact |spoken )?(?:voice ?-?over|vo|narration|narrator|spoken(?: line| words)?|audio|script|dialogue|host|says?)(?: ?\((?:voice ?-?over|vo|narration|narrator|spoken)\))?(?: (?:line|script|text))?$/i;
const SHOWN = /^(?:required |suggested )?(?:visuals?|images?|video|footage|shots?|scene description|shot description|b-?roll|camera|on camera|media|setting)$/i;
const OVERLAY = /^(?:on-?screen text|text on screen|screen text|text overlay|overlay(?: text)?|caption on screen|text)$/i;
const OTHER = /^(?:music|sound(?: effects?| design)?|sfx|transition|duration|time|timing|length|mood|tone|notes?|caption|captions|hashtags?|title|cta note|purpose|style|lighting|angle|camera movement)$/i;
const TIMECODE = String.raw`\(?\[?\d{1,2}(?::\d{2})?\s*(?:s|sec|secs|seconds)?\s*(?:-|\u2013|\u2014|to)\s*\d{1,2}(?::\d{2})?\s*(?:s|sec|secs|seconds)?\]?\)?`;
const HEAD = new RegExp(String.raw`^(?:[-\u2022]\s*)?(?:(?:scene|shot|segment|clip|part|beat|slide)\s*#?\s*(?:\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b|${TIMECODE}(?=\s*(?:$|[:\u2013\u2014-])))`, "i");

/** Scenes from text written elsewhere. Every spoken word is kept exactly. Null when it has no labelled narration. */
export function pastedScenes(value) {
  const rows = String(value ?? "").replace(/\r\n?/g, "\n").split("\n");
  const table = tableScenes(rows);
  if (table) return table;
  const scenes = [];
  let scene = null, field = "", implied = false;
  const start = () => { scene = { text: [], visual: [], overlay: [] }; scenes.push(scene); };
  for (const raw of rows) {
    const line = flat(raw.replace(/\*\*|__|`/g, "").replace(/^\s*#{1,6}\s*/, "").replace(/^\s*>\s?/, ""));
    if (!line) { continue; }
    if (/^[-*_=\u2014]{3,}$/.test(line)) { field = ""; continue; }
    if (HEAD.test(line)) { start(); field = ""; implied = false; continue; }
    const label = /^(?:[-*\u2022]\s*)?([A-Za-z][A-Za-z ()/-]{0,40}?)\s*[:\u2014]\s*(.*)$/.exec(line.replace(/^\*(?=\S)/, ""));
    const name = label?.[1].trim();
    const kind = !name ? "" : SPOKEN.test(name) ? "text" : SHOWN.test(name) ? "visual" : OVERLAY.test(name) ? "overlay" : OTHER.test(name) ? "skip" : "";
    if (kind) {
      // Without scene headings, a repeated label begins the next scene.
      if (!scene || implied && kind !== "skip" && scene[kind].length) { start(); implied = true; }
      field = kind;
      if (kind !== "skip" && label[2]) scene[kind].push(label[2]);
    } else if (scene && field && field !== "skip") scene[field].push(line.replace(/^[-\u2022]\s*/, ""));
  }
  return finish(scenes);
}
function tableScenes(rows) {
  const cells = row => row.trim().replace(/^\||\|$/g, "").split("|").map(cell => flat(cell.replace(/\*\*|<br ?\/?>/g, " ")));
  const at = rows.findIndex(row => row.includes("|") && cells(row).some(cell => SPOKEN.test(cell)));
  if (at < 0) return null;
  const names = cells(rows[at]), col = test => names.findIndex(name => test.test(name));
  const text = col(SPOKEN), visual = col(SHOWN), overlay = col(OVERLAY), scenes = [];
  for (const row of rows.slice(at + 1)) {
    if (!row.includes("|")) { if (row.trim()) break; continue; }
    const values = cells(row);
    if (values.every(cell => /^:?-*:?$/.test(cell))) continue;
    scenes.push({ text: [values[text]], visual: [values[visual]], overlay: [values[overlay]] });
  }
  return finish(scenes);
}
function finish(scenes) {
  const done = scenes.map(scene => ({ text: plain(scene.text.join(" ")), visual: plain(scene.visual.join(" ")), overlay: plain(scene.overlay.join(" ")) })).filter(scene => scene.text || scene.visual);
  return done.filter(scene => scene.text).length >= 2 ? done : null;
}

/** Plain narration with no labels: one line per paragraph, or per sentence when it is a single block. */
export function narrationLines(value) {
  const blocks = String(value ?? "").replace(/\r\n?/g, "\n").split("\n").map(line => plain(line.replace(/^\s*(?:[-*\u2022]|\d{1,2}[.)])\s+/, ""))).filter(Boolean);
  const rows = blocks.length > 1 ? blocks : (blocks[0] || "").match(/[^.!?]+(?:[.!?]+["\u201d']?|$)/g)?.map(flat).filter(Boolean) || [];
  // Neighbouring lines are joined, never dropped, until they fit.
  while (rows.length > LINES_MAX) {
    let at = 0;
    for (let i = 1; i < rows.length - 1; i++) if (rows[i].length + rows[i + 1].length < rows[at].length + rows[at + 1].length) at = i;
    rows.splice(at, 2, rows[at] + " " + rows[at + 1]);
  }
  return rows.map(text => ({ text, visual: "", overlay: "" }));
}
/** A title the user wrote, if the text has one. */
export function pastedTitle(value) {
  for (const raw of String(value ?? "").split("\n").slice(0, 12)) {
    const match = /^\s*#{0,6}\s*(?:video |short |reel )?title(?: idea)?\s*[:\u2014-]\s*(.+)$/i.exec(raw.replace(/\*\*/g, ""));
    if (match) return plain(match[1]).slice(0, 120);
  }
  return "";
}

const STOP = new Set("about above after again along also another around away back been before behind being below best between both camera capture clear close come could daylight detail does down during each even ever every eyes feel feels find first foreground frame framing from full fully gets give goes golden good great hour have here high into inside isn't just keep know late leading left light like line lines little long look looking looks made make many medium more most much near never next night only other over people photo picture quiet right same scene seen shot show showing side slow small some soft still stop sunny take than that their them then there these they thing this those through time turn under until upon vertical very view visual want warm wide what when where which while will with without work would year your you're atmosphere background morning evening afternoon sunset sunrise".split(" "));
const stem = word => word.length > 4 ? word.replace(/(?:ies)$/, "y").replace(/(?<!s)s$/, "") : word;
const tokens = text => [...new Set(String(text || "").toLowerCase().replace(/[\u2019']s\b/g, "").split(/[^a-z0-9]+/).filter(word => word.length > 2 && !STOP.has(word) && !/^\d+$/.test(word)).map(stem))];
/** Places named in the words, such as "Garfield Park Conservatory". */
const places = text => (String(text || "").match(/\b[A-Z][a-z]+(?:\s+(?:of\s+|the\s+)?[A-Z][a-z]+)+/g) || []).map(name => name.toLowerCase().replace(/^(?:the|a|an|in|at|on|from|take|visit|see)\s+/, "")).filter(name => name.includes(" "));

/** Ranks this profile's usable photos for each line. A weak match is offered, never chosen. */
export function matchPhotos(lines, library, { subject = "", theme = "", market = "" } = {}) {
  const skip = new Set(tokens(market)), rows = (library || []).map(record => {
    const f = record.fields || {}, strong = [f["Asset Name"], f.Location].join(" "), mid = [f.Visible_Subjects, f.Subtopic, f.Topic].join(" "), weak = [f.Asset_Description, f.Search_Keywords, f.AI_Tags].join(" ");
    const weight = new Map();
    for (const [text, w] of [[weak, 1], [mid, 2], [strong, 3]]) for (const token of tokens(text)) if (!skip.has(token)) weight.set(token, w);
    return { id: record.id, name: String(f["Asset Name"] || "Photo"), weight, text: [strong, mid, weak].join(" ").toLowerCase() };
  });
  const seen = new Map();
  for (const row of rows) for (const token of row.weight.keys()) seen.set(token, (seen.get(token) || 0) + 1);
  const rare = token => Math.log(1 + rows.length / (seen.get(token) || rows.length));
  const topic = places(subject), themes = tokens(theme || subject).filter(token => !skip.has(token)), used = new Set(lines.map(line => line.photo).filter(Boolean));
  return lines.map(line => {
    const words = tokens(line.visual || line.text), extra = line.visual ? tokens(line.text) : [], named = places(line.visual || line.text), about = named.length ? named : topic;
    const ranked = rows.map(row => {
      let score = 0, hits = 0;
      for (const token of words) if (row.weight.has(token)) { score += row.weight.get(token) * rare(token); if (row.weight.get(token) > 1) hits++; }
      for (const token of extra) if (row.weight.has(token)) score += 0.3 * row.weight.get(token) * rare(token);
      const place = about.some(name => row.text.includes(name));
      // The line, or the script, names a place: a photo of somewhere else is not that place.
      // Otherwise it must also show what the script is about: a brick wall and a sign do not make a pizza photo.
      const related = !themes.length || themes.some(token => row.weight.has(token));
      const sure = place ? hits > 0 || score > 0 : !about.length && hits >= 2 && related;
      return { id: row.id, name: row.name, score: score + (place ? 12 : 0), sure };
    }).filter(row => row.score > 0).sort((a, b) => b.score - a.score);
    const pick = line.photo ? null : ranked.find(row => row.sure && !used.has(row.id));
    if (pick) used.add(pick.id);
    const shown = ranked.filter(row => row.id === pick?.id || !used.has(row.id) && row.score >= ranked[0].score * 0.35).slice(0, PICKS);
    return { ...line, photo: line.photo || pick?.id || null, photos: shown.map(({ id, name }) => ({ id, name })) };
  });
}

const LINKS = new Set(["a", "an", "and", "at", "by", "for", "from", "in", "of", "on", "or", "the", "to", "with", "photo", "photos", "picture", "pictures"]);
/** The words to look for. The brand's own city is on nearly every photo, so it only counts when it is all there is. */
export function searchWords(value, market = "") {
  const all = [...new Set(String(value || "").toLowerCase().replace(/[\u2019']s\b/g, "").split(/[^a-z0-9]+/).filter(word => word.length > 1 && !LINKS.has(word)))].slice(0, 8);
  const city = new Set(String(market).toLowerCase().split(/[^a-z0-9]+/)), rest = all.filter(word => !city.has(word));
  return (rest.length ? rest : all).map(word => word.length > 4 ? word.replace(/ies$/, "").replace(/(?<!s)s$/, "") : word);
}
/** Every photo found, best first: the exact words in its name or place, then the rest, newest first. */
export function orderFound(records, value, words) {
  const phrase = flat(value).toLowerCase();
  return records.map((record, at) => {
    const f = record.fields || {}, strong = [f["Asset Name"], f.Location].join(" ").toLowerCase();
    return { id: record.id, name: String(f["Asset Name"] || "Photo"), at, rank: (strong.includes(phrase) ? 100 : 0) + words.filter(word => strong.includes(word)).length };
  }).sort((a, b) => b.rank - a.rank || a.at - b.at).map(({ id, name }) => ({ id, name }));
}

/** Lines sent by the page, checked. */
export function cleanLines(value, HttpError) {
  if (!Array.isArray(value) || value.length < 2) throw new HttpError(400, "A script needs at least two lines");
  if (value.length > LINES_MAX) throw new HttpError(400, `A short can have up to ${LINES_MAX} lines. This has ${value.length}`);
  return value.map((row, i) => {
    const line = { text: flat(row?.text), visual: flat(row?.visual).slice(0, 300), overlay: flat(row?.overlay).slice(0, 160), photo: RECORD.test(row?.photo || "") ? row.photo : null };
    if (!line.text) throw new HttpError(400, `Line ${i + 1} is empty`);
    if (line.text.length > LINE_MAX) throw new HttpError(400, `Line ${i + 1} is too long. Split it in two`);
    return line;
  });
}
export const narration = lines => lines.map(line => line.text).join("\n");

/** The storyboard record the current approval path verifies. Times are whole seconds end to end. */
export function toStoryboard(lines, profileId, title, HttpError) {
  let at = 0;
  const scenes = lines.map((line, i) => {
    const from = at;
    at += Math.max(2, Math.round(lineSeconds(line.text)));
    if (i === lines.length - 1) at = Math.max(5, at);
    // Planning words in a pasted shot description are refused downstream; the shot is then named simply.
    let visual = line.visual.replace(/^vertical (?:frame|shot|photo) of\s+/i, "");
    if (visual.length < 5 || storyboardSceneCorruptionErrors([{ visual, voiceover: line.text }]).some(error => /visual/i.test(error))) visual = `${title}, photo ${i + 1}`;
    return { time: `${from}-${at}`, visual, voiceover: line.text, on_screen_text: line.overlay, media: "still_or_clip", decision: line.photo ? "library" : "unassigned",
      ...(line.photo ? { assigned_asset_id: line.photo, selected_approved: true } : {}) };
  });
  if (at > SECONDS_MAX) throw new HttpError(400, `This script runs about ${at} seconds. A short can be up to ${SECONDS_MAX}`);
  const wrong = scenes.findIndex(scene => storyboardSceneCorruptionErrors([scene]).length);
  if (wrong >= 0) throw new HttpError(400, `Line ${wrong + 1} reads like a note to yourself. Write it as words to be spoken`);
  assertStoryboardSceneContent(scenes, { mode: "persist" });
  return { profile_id: profileId, target_seconds: at, scenes };
}
const withoutPhotos = story => ({ ...story, scenes: story.scenes.map(({ assigned_asset_id, selected_approved, ...scene }) => ({ ...scene, decision: "unassigned" })) });

const field = (record, name) => record?.fields?.[name];
/** Only a script still waiting for its tick, on this profile, can be opened, changed or approved. */
function waitingScript(record, profileId, HttpError) {
  const story = parseStoryFirstNotes(field(record, "Production_Config_Notes"));
  if (!story || field(record, "Studio_Production_Source") !== "script_a_short" || field(record, "Content_Profile")?.[0] !== profileId)
    throw new HttpError(404, "This script can't be found. Update to see your latest ideas");
  if (field(record, "Candidate_Status") === "On Hold" || field(record, "Studio_Hold_At")) throw new HttpError(409, "This script is on hold. Release it in the current Studio first");
  if (field(record, "Candidate_Status") !== "Generated") throw new HttpError(409, "This script isn't waiting for approval any more. Update to see where it is");
  return story;
}
const toLines = story => story.scenes.map(scene => ({ text: scene.voiceover, visual: scene.visual, overlay: scene.on_screen_text || "", photo: scene.selected_approved ? scene.assigned_asset_id : null }));
const count = n => `${n} line${n === 1 ? "" : "s"}`;

export async function handleNextScript(request, env, url, authorization, ctx, { scope, profileId, body, forward, deps }) {
  const { HttpError, requirePermission, respond, createIdea, updateIdea, loadIdea, listPhotos, photoProblem, writeScript, approveScript } = deps;
  const profile = scope.__contentProfilesCache[0], market = [profile.fields.Market_Name].flat()[0] || "";
  // The whole library, or everything that has the words. Nothing that the approval would refuse later.
  const library = async (everyWord = []) => {
    const rows = [];
    for (let offset = null, page = 0; page < 40; page++) {
      const found = await listPhotos(scope, { limit: 500, kind: "photo", profileId, usableOriginals: true, everyWord, offset });
      rows.push(...found.records.filter(row => !photoProblem(row)));
      if (!(offset = found.offset)) break;
    }
    return rows;
  };
  // Photos only help while writing. A slow library must never lose a script.
  const matched = async (lines, subject, theme) => {
    try { return matchPhotos(lines, (await library()).filter(row => !/wrong subject/i.test([field(row, "Exclusion_Reasons")].flat().map(x => x?.name || x).join())), { subject, theme, market }); }
    catch (error) { console.warn("New Studio script photos unavailable", String(error?.message || error).slice(0, 160)); return lines.map(line => ({ ...line, photo: line.photo || null, photos: [] })); }
  };

  if (url.pathname === NEXT_PHOTOS_ROUTE) {
    requirePermission(authorization, "ideas_create");
    const find = flat(body.find).slice(0, 120);
    if (find) {
      const words = searchWords(find, market);
      if (!words.length) throw new HttpError(400, "Type what the photo should show");
      let found = await library(words), close = false;
      // Nothing has every word: show what has any of them, and say so.
      if (!found.length && words.length > 1) {
        const any = new Map();
        for (const word of words) for (const row of await library([word])) any.set(row.id, row);
        found = [...any.values()]; close = found.length > 0;
      }
      return respond(request, env, { ok: true, photos: orderFound(found, find, words), close });
    }
    const line = { text: flat(body.text).slice(0, LINE_MAX), visual: flat(body.visual).slice(0, 300) };
    if (!line.text && !line.visual) throw new HttpError(400, "Say what the photo should show");
    const taken = new Set((Array.isArray(body.taken) ? body.taken : []).filter(id => RECORD.test(id)).slice(0, LINES_MAX));
    const [found] = matchPhotos([line], (await library()).filter(row => !taken.has(row.id)), { subject: flat(body.subject).slice(0, 300), market });
    return respond(request, env, { ok: true, photo: found.photo, photos: found.photos });
  }

  if (url.pathname === NEXT_WRITE_ROUTE) {
    requirePermission(authorization, "ideas_create");
    const text = String(body.text ?? "").replace(/\r\n?/g, "\n").trim();
    if (text.length < 3) throw new HttpError(400, "Say what the short is about");
    if (text.length > PASTE_MAX) throw new HttpError(400, `Keep it under ${PASTE_MAX.toLocaleString("en-US")} characters`);
    let lines, title = pastedTitle(text);
    if (body.exact === true) {
      const scenes = pastedScenes(text);
      const silent = scenes?.findIndex(scene => !scene.text) ?? -1;
      if (silent >= 0) throw new HttpError(422, `Scene ${silent + 1} has no narration. Add what should be said, then try again`);
      lines = scenes || narrationLines(text);
      if (lines.length < 2) throw new HttpError(422, "That's only one line. Paste the whole script, or let Studio write it");
      if (lines.length > LINES_MAX) throw new HttpError(422, `That has ${lines.length} scenes. A short can have up to ${LINES_MAX}`);
      const long = lines.findIndex(line => line.text.length > LINE_MAX);
      if (long >= 0) throw new HttpError(422, `Scene ${long + 1} has too much narration for one line. Split it in two`);
    } else {
      const seconds = SCRIPT_LENGTHS[body.seconds] ? body.seconds : 30, asked = SCRIPT_LENGTHS[seconds];
      const written = await writeScript(scope, { id: "next-script", fields: { Candidate_Title: flat(text).slice(0, 160), Content_Profile: [profileId],
        Idea_Summary: `${text}\n\nLENGTH\nThe narration for all scenes together is read aloud in about ${seconds} seconds, so keep it near ${Math.round(seconds * 2.3)} words in total.` } },
        [], { creativeFirst: true, requiredSceneCount: asked });
      lines = (written?.scenes || []).map(scene => ({ text: flat(scene.voiceover_text), visual: flat(scene.suggested_visual).slice(0, 300), overlay: "" })).filter(line => line.text);
      if (lines.length < 2) throw new HttpError(502, "Studio couldn't write this one just now. Your words are still here, so try again in a minute");
    }
    const short = flat(text);
    title ||= !text.includes("\n") && short.length <= 80 ? short.replace(/[.\s]+$/, "")
      : scriptedShortPublishableTitle(text, { segments: lines.map(line => ({ voiceover_text: line.text, suggested_visual: line.visual })) }, market);
    return respond(request, env, { ok: true, title, lines: await matched(lines, `${title}. ${text.slice(0, 600)}`, title) });
  }

  const [, ideaId, approve] = NEXT_SCRIPT_ROUTE.exec(url.pathname);
  const update = (title, lines, story) => {
    const [next, target] = forward("PATCH", "/api/ideas/" + ideaId, { title, summary: narration(lines), storyboard: story });
    return updateIdea(next, scope, target, authorization);
  };
  if (approve) {
    requirePermission(authorization, "ideas_promote");
    requirePermission(authorization, "production_configure");
    const record = await loadIdea(scope, ideaId, authorization), story = waitingScript(record, profileId, HttpError);
    const saved = String(field(record, "Idea_Summary") || "").slice(0, 2000);
    if (!body.text || saved !== String(body.text)) throw new HttpError(409, "This script changed since you opened the page. Update and check it again");
    let lines = toLines(story);
    if (lines.some(line => !line.photo)) {
      // A photo may have arrived since the script was saved.
      requirePermission(authorization, "ideas_edit");
      const title = String(field(record, "Candidate_Title") || "");
      const filled = await matched(lines, title), missing = filled.filter(line => !line.photo).length;
      if (missing) throw new HttpError(409, `${count(missing)} still ${missing === 1 ? "needs" : "need"} a photo. Open the script to choose one`);
      lines = filled.map(({ photos, ...line }) => line);
      await update(title, lines, toStoryboard(lines, profileId, title, HttpError));
    }
    const [next, target] = forward("POST", `/api/ideas/${ideaId}/storyboard-handoff`, { approve_storyboard: true });
    return approveScript(next, scope, target, authorization, ideaId);
  }

  const title = flat(body.title).slice(0, 160), lines = cleanLines(body.lines, HttpError);
  if (!title) throw new HttpError(400, "Give your script a name");
  const taken = lines.map(line => line.photo).filter(Boolean);
  if (new Set(taken).size !== taken.length) throw new HttpError(400, "Two lines use the same photo. Change one of them");
  const story = toStoryboard(lines, profileId, title, HttpError);
  if (ideaId) {
    requirePermission(authorization, "ideas_edit");
    waitingScript(await loadIdea(scope, ideaId, authorization), profileId, HttpError);
    const changed = await (await update(title, lines, story)).json();
    return respond(request, env, { ok: true, id: ideaId, title_used_recently: changed?.title_used_recently === true });
  }
  requirePermission(authorization, "ideas_create");
  if (taken.length) requirePermission(authorization, "ideas_edit");
  // The shared create never accepts photo choices. They are checked and added right after.
  const [next] = forward("POST", "/api/ideas", { title, summary: narration(lines), content_profile_id: profileId, input_kind: "story-first", storyboard: withoutPhotos(story) });
  const made = await (await createIdea(next, scope, authorization, ctx)).json(), id = made?.record?.id;
  if (!RECORD.test(id || "")) throw new HttpError(502, "The script couldn't be confirmed. Update before you save it again");
  let photos = true;
  if (taken.length) {
    const [change, target] = forward("PATCH", "/api/ideas/" + id, { title, summary: narration(lines), storyboard: story });
    try { await updateIdea(change, scope, target, authorization); }
    catch (error) { photos = false; console.warn("New Studio script photos not saved", id, String(error?.message || error).slice(0, 200)); }
  }
  return respond(request, env, { ok: true, id, photos, title_used_recently: made.title_used_recently === true }, 201);
}

/** One saved script, opened for editing. */
export async function readNextScript(request, env, url, authorization, { HttpError, scope, profileId, loadIdea, respond }) {
  const ideaId = NEXT_SCRIPT_ROUTE.exec(url.pathname)?.[1];
  if (!ideaId) throw new HttpError(404, "Not found");
  const record = await loadIdea(scope, ideaId, authorization), story = waitingScript(record, profileId, HttpError);
  return respond(request, env, { ok: true, id: ideaId, title: String(field(record, "Candidate_Title") || ""), lines: toLines(story).map(line => ({ ...line, photos: [] })) });
}
