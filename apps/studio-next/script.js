// Script a short (#6221). One line of narration at a time, with a phone that plays it.
// Nothing here starts production: saving puts the script in the ideas list, waiting for its tick.
const WORDS_MAX = 20000, LINES_MAX = 12, LINE_MAX = 600, DRAFT = "studio-script-draft";
const LENGTHS = [15, 30, 45, 60];
const DEMO = [["The best seat in Chicago costs one train fare.", "train"], ["The track runs so close to the buildings, it feels like you could touch them.", "canyon"],
  ["Then the river opens up below you.", "river"], ["And for ten seconds, the whole city turns gold.", "gold"], ["Which stop would you get off at?", "night"]];

/** Reading time at a natural pace, the same as the server uses. */
export const lineSeconds = text => Math.max(1.6, String(text || "").split(/\s+/).filter(Boolean).length / 2.5 + 0.4);
export const totalSeconds = lines => lines.reduce((sum, line) => sum + lineSeconds(line.text), 0);
/** A pasted script, rather than a few words about one. */
export const looksPasted = text => text.trim().length > 280 || (text.trim().match(/\n/g) || []).length >= 2;
export function lengthNote(lines, target) {
  const n = Math.round(totalSeconds(lines));
  if (!target) return { n, over: n > 180, text: n > 180 ? `About ${n} seconds. The most is 180` : `About ${n} seconds` };
  return n > target + 3 ? { n, over: true, text: `About ${n} seconds, ${n - target} over` } : { n, over: false, text: `About ${n} of ${target} seconds` };
}
export function savedNote({ photos, lines, repeat = false }) {
  const again = repeat ? " You also used this name in the last two weeks." : "";
  if (photos === false) return { bad: true, text: "Script saved, but its photos weren't. Open it to choose them again." + again };
  const none = lines.filter(line => !line.photo).length;
  return { text: none ? `Script saved. ${none} line${none === 1 ? " needs" : "s need"} a photo before you can approve it.${again}` : "Script saved. Tick it when you're ready to make it." + again };
}

const PLAY = "M7 3.5v17l14-8.5z", PAUSE = "M6 4h4.5v16H6zM13.5 4H18v16h-4.5z";
const picture = line => line.demo ? `url("demo-${line.demo}.svg")` : line.photo ? `url("/api/media-assets/${line.photo}/preview?size=medium")` : "none";

export function scriptStudio({ el, svg, send, get, profiles, picked, pick, done, leave, plan, saved = null, pro }) {
  const root = el("div", { class: "stage" });
  const s = { view: "start", text: "", seconds: 30, exact: true, title: "", lines: [], at: 0, t: 0, playing: false, voice: false, picking: false, undo: [], busy: "", error: "", note: "", leaving: false, dirty: false, id: saved?.id || null, target: 30 };
  let frame = 0, last = 0, ui = {}, looks = 0;

  // Only an unsaved new script is kept, on this device, so a closed app doesn't lose it.
  const keep = () => { if (s.id) return; try { localStorage.setItem(DRAFT, JSON.stringify({ profile: picked().id, view: s.view, text: s.text, title: s.title, target: s.target, lines: s.lines })); } catch {} };
  const forget = () => { try { localStorage.removeItem(DRAFT); } catch {} };
  const restore = () => { try { const d = JSON.parse(localStorage.getItem(DRAFT)); if (d?.profile !== picked()?.id) return; if (typeof d.text === "string") s.text = d.text;
    if (d.view === "edit" && Array.isArray(d.lines) && d.lines.length > 1) Object.assign(s, { view: "edit", title: String(d.title || ""), target: d.target, lines: d.lines, dirty: true, note: "Here's the script you hadn't saved yet." }); } catch {} };

  const lines = () => pro ? s.lines : DEMO.map(([text, demo]) => ({ text, demo }));
  const starts = () => { let at = 0; return lines().map(line => { const from = at; at += lineSeconds(line.text); return from; }); };
  const stop = () => { s.playing = false; cancelAnimationFrame(frame); globalThis.speechSynthesis?.cancel(); };
  const speak = () => { if (!s.voice || !globalThis.speechSynthesis) return; speechSynthesis.cancel(); const say = new SpeechSynthesisUtterance(lines()[s.at].text); say.rate = 1.05; speechSynthesis.speak(say); };
  const change = () => { s.undo.push(JSON.stringify({ lines: s.lines, title: s.title })); if (s.undo.length > 40) s.undo.shift(); s.dirty = true; s.error = ""; s.note = ""; };
  const icon = d => svg("0 0 24 24", d, { width: 28, height: 28, fill: "currentColor" });
  const button = (text, on, props = {}) => el("button", { type: "button", on, ...props }, text);
  const off = yes => yes ? { disabled: "" } : {};

  function screen() {
    const all = lines(), line = all[s.at], box = ui.screen; if (!box || !line) return;
    const has = line.demo || line.photo;
    box.classList.toggle("playing", s.playing);
    box.replaceChildren(has ? el("div", { class: "pic", css: { backgroundImage: picture(line) } }) : el("div", { class: "none" }, line.finding ? "Looking for a photo\u2026" : line.text.trim() ? "No photo yet" : "Write this line"),
      el("div", { class: "ticks" }, ...all.map((row, i) => el("i", { css: { flex: String(lineSeconds(row.text)) } }, el("b", { css: { width: i < s.at ? "100%" : "0" } })))),
      el("div", { class: "cap" }, ...line.text.trim().split(/\s+/).filter(Boolean).flatMap(word => [el("span", {}, word), " "])));
    progress();
  }
  function progress() {
    const from = starts(), all = lines(), part = Math.min(1, Math.max(0, (s.t - from[s.at]) / lineSeconds(all[s.at].text)));
    const tick = ui.screen?.querySelectorAll(".ticks b")[s.at]; if (tick) tick.style.width = part * 100 + "%";
    const words = ui.screen?.querySelectorAll(".cap span") || []; words.forEach((word, i) => word.classList.toggle("on", i <= part * words.length * 1.08));
    if (ui.head) ui.head.style.left = `calc(${s.t / totalSeconds(all) * 100}% - 1px)`;
  }
  function run(now) {
    if (!s.playing || !root.isConnected) return stop();
    s.t += Math.min(0.1, (now - last) / 1000); last = now;
    if (s.t >= totalSeconds(lines())) { s.t = 0; s.at = 0; if (pro) { stop(); return settle(); } screen(); }
    const from = starts(); let i = from.length - 1; while (from[i] > s.t) i--;
    if (i !== s.at) { s.at = i; speak(); pro ? settle() : screen(); } else progress();
    frame = requestAnimationFrame(run);
  }
  const begin = () => { s.playing = true; last = performance.now(); frame = requestAnimationFrame(run); };
  function toggle() {
    if (s.playing) { stop(); return settle(); }
    const from = starts(); s.picking = false; if (s.t < from[s.at] || s.t >= totalSeconds(s.lines) - 0.1) s.t = from[s.at];
    speak(); begin(); settle();
  }
  function go(i, { picking = false, caret = null, force = false } = {}) {
    stop(); s.at = i; s.t = starts()[i] + 0.01; s.picking = picking;
    if (force) draw(caret); else settle();
    if (picking && !s.lines[i].photos?.length) look(s.lines[i]);
  }
  /** Asks for photos that fit one line, or the user's own search words. */
  async function look(line, words = "") {
    if (!words && !line.text.trim()) return;
    if (!words) line.found = null;
    const mine = ++looks; line.finding = mine; line.trouble = ""; line.words = words; settle();
    try {
      const found = await send("POST", "script/photos", words ? { profile_id: picked().id, find: words } : { profile_id: picked().id, text: line.text, visual: line.visual, subject: s.title, taken: s.lines.filter(row => row !== line).map(row => row.photo).filter(Boolean) });
      if (line.finding !== mine) return;
      if (words) line.found = { words, photos: found.photos, close: found.close };
      else { line.photos = found.photos; line.looked = true; }
      if (!line.photo && !words && found.photo) line.photo = found.photo;
    } catch (error) { if (line.finding === mine) line.trouble = error.message; }
    if (line.finding === mine) { line.finding = 0; keep(); settle(); }
  }
  const size = area => { area.style.height = "auto"; area.style.height = area.scrollHeight + "px"; };
  function measure() {
    const note = lengthNote(s.lines, s.target), most = Math.max(note.n, s.target || 60) * 1.12, empty = s.lines.some(line => !line.text.trim());
    ui.meter.classList.toggle("over", note.over); ui.meter.firstChild.style.width = Math.min(100, note.n / most * 100) + "%";
    if (ui.goal) ui.goal.style.left = s.target / most * 100 + "%";
    if (ui.length.textContent !== note.text) ui.length.textContent = note.text;
    ui.save.disabled = empty || Boolean(s.busy); ui.save.textContent = s.busy === "save" ? "Saving\u2026" : empty ? "Finish the empty line" : "Save script";
    ui.cuts.forEach((cut, i) => { cut.style.flex = `${lineSeconds(s.lines[i].text)} 1 0`; });
    progress();
  }
  const add = i => { if (s.lines.length >= LINES_MAX) return; change(); s.lines.splice(i + 1, 0, { text: "", visual: "", overlay: "", photo: null, photos: [] }); keep(); go(i + 1, { force: true, caret: 0 }); };
  const move = (i, by) => { change(); const [line] = s.lines.splice(i, 1); s.lines.splice(i + by, 0, line); keep(); go(i + by, { force: true }); };
  const remove = i => { change(); s.lines.splice(i, 1); keep(); go(Math.min(i, s.lines.length - 1), { force: true }); };
  const undo = () => { Object.assign(s, JSON.parse(s.undo.pop())); keep(); go(Math.min(s.at, s.lines.length - 1), { force: true }); };
  const back = () => { if (s.dirty && s.view === "edit" && !s.leaving) { stop(); s.leaving = true; return draw(); } stop(); forget(); leave(); };

  async function write() {
    if (s.busy) return;
    if (s.text.trim().length < 3) { s.error = "Say what the short is about first."; return draw(); }
    const exact = looksPasted(s.text) && s.exact;
    s.busy = "write"; s.error = ""; draw();
    try {
      const made = await send("POST", "script/write", { profile_id: picked().id, text: s.text, seconds: s.seconds, exact }, undefined, 170000);
      Object.assign(s, { view: "edit", title: made.title, lines: made.lines, target: exact ? null : s.seconds, at: 0, t: 0, undo: [], dirty: true, note: "" });
    } catch (error) { s.error = error.message.replace(/\.?$/, "."); }
    s.busy = ""; keep();
    if (root.isConnected) { draw(); if (s.view === "edit") scrollTo(0, 0); }
  }
  async function save() {
    if (s.busy) return;
    stop(); s.busy = "save"; s.error = ""; draw();
    try {
      const body = { profile_id: picked().id, title: s.title, lines: s.lines.map(({ text, visual, overlay, photo }) => ({ text, visual, overlay, photo })) };
      const result = await send(s.id ? "PATCH" : "POST", s.id ? "scripts/" + s.id : "scripts", body, undefined, 90000);
      forget(); s.busy = ""; done(savedNote({ photos: result.photos, lines: s.lines, repeat: result.title_used_recently }));
    } catch (error) { s.busy = ""; s.error = error.message.replace(/\.?$/, "."); draw(); }
  }

  const phone = under => el("div", { class: "phone" }, el("div", { class: "case", role: "img", "aria-label": "Preview of the short" }, ui.screen = el("div", { class: "screen" })), under);
  const trouble = () => s.error ? el("p", { class: "note bad", role: "alert" }, s.error) : s.note ? el("p", { class: "note", role: "status" }, s.note) : null;

  function locked() {
    return [el("div", { class: "desk start lock" }, el("section", {}, el("h1", {}, "Say it your way"), el("p", { class: "lead" }, "Type an idea, or paste your own script. Studio finds your photos and plays it for you. Change any line before it's made."),
      el("div", { class: "acts" }, button("See it in Pro", () => plan(true), { class: "gold" }))), phone(null))];
  }
  function start() {
    const area = el("textarea", { id: "script-idea", maxlength: WORDS_MAX, placeholder: "A hidden garden in Lincoln Park", ...off(s.busy) }), ways = el("div", { class: "ways" });
    area.value = s.text;
    const options = () => {
      const pasted = looksPasted(s.text);
      const radio = (name, value, on, set, ...inside) => { const input = el("input", { type: "radio", name, value, ...(on ? { checked: "" } : {}), ...off(s.busy) }); input.addEventListener("change", () => { set(); options(); }); return el("label", {}, input, ...inside); };
      ways.replaceChildren(...[pasted ? el("fieldset", {}, el("legend", {}, "What should Studio do with it?"), el("div", { class: "opts" },
        radio("script-exact", "yes", s.exact, () => { s.exact = true; }, el("span", {}, el("b", {}, "Use my words exactly"), "Studio adds the photos.")), radio("script-exact", "no", !s.exact, () => { s.exact = false; }, el("span", {}, el("b", {}, "Write it for me"), "Use this as the idea.")))) : null,
      pasted && s.exact ? null : el("fieldset", {}, el("legend", {}, "How long?"), el("div", { class: "opts" }, ...LENGTHS.map(n => radio("script-length", String(n), s.seconds === n, () => { s.seconds = n; },
        el("span", {}, el("b", {}, `${n} seconds`), el("span", { class: "frames", "aria-hidden": "true" }, ...Array.from({ length: n / 7.5 }, () => el("i", {}))))))))].filter(Boolean));
      ui.go.textContent = s.busy ? (pasted && s.exact ? "Reading your script\u2026" : "Writing your script\u2026") : pasted && s.exact ? "Build my short" : "Write my script";
    };
    ui.go = el("button", { type: "submit", class: "gold", ...off(s.busy) });
    area.addEventListener("input", () => { s.text = area.value; if (s.error) { s.error = ""; form.querySelector(".note")?.remove(); } options(); keep(); });
    const open = profiles(), list = open.length > 1 ? el("select", { id: "script-for", ...off(s.busy) }, ...open.map(p => el("option", { value: p.id, ...(p.id === picked().id ? { selected: "" } : {}) }, p.name))) : null;
    list?.addEventListener("change", () => pick(list.value));
    const form = el("form", {}, el("h1", {}, "What's your short about?"), trouble(), list ? el("p", { class: "for" }, el("label", { for: "script-for" }, "For"), list) : el("p", { class: "for" }, "For ", el("strong", {}, open[0]?.name || "")),
      el("label", { class: "hint", for: "script-idea" }, "A few words is enough. Or paste a whole script, with its scenes and narration."), area, ways,
      el("div", { class: "acts" }, ui.go, s.busy === "write" ? el("span", { role: "status" }, "This can take a minute or two.") : null));
    form.addEventListener("submit", event => { event.preventDefault(); write(); });
    options();
    return [el("div", { class: "desk start" }, form, el("div", { class: "reel-art", "aria-hidden": "true" }, ...["train", "canyon", "gold"].map(name => el("i", { css: { backgroundImage: `url("demo-${name}.svg")` } }))))];
  }
  function picker(line) {
    const words = el("input", { value: line.words || "", type: "search", id: "photo-words", placeholder: "For example: river at night", "aria-label": "Look for another photo", maxlength: 120 });
    const form = el("form", { class: "seek" }, words, el("button", { type: "submit", class: "ghost" }, "Find"));
    form.addEventListener("submit", event => { event.preventDefault(); if (words.value.trim()) look(line, words.value.trim()); });
    const list = line.found ? line.found.photos : line.photos || [], n = list.length, many = `${n.toLocaleString("en-US")} photo${n === 1 ? "" : "s"}`;
    const say = line.finding ? "Looking through your photos\u2026" : line.trouble ? line.trouble.replace(/\.?$/, ".")
      : line.found ? (!n ? `No photos for \u201c${line.found.words}\u201d. Try other words.` : line.found.close ? `Nothing has all of \u201c${line.found.words}\u201d. Here ${n === 1 ? "is" : "are"} ${many} with some of it.` : `${many} for \u201c${line.found.words}\u201d`)
      : n ? "Best matches for this line. Search to see everything you have." : "None of your photos fit this line. Search, or add a photo later.";
    const used = new Map(s.lines.map((row, i) => [row.photo, i + 1]));
    const shots = el("div", { class: "shots", role: "group", "aria-label": "Photos" }, ...list.map(photo => {
      const mine = photo.id === line.photo, other = !mine && used.get(photo.id);
      // Only photos scrolled into view are fetched, so a long list stays quick.
      return button("", () => { change(); line.photo = photo.id; s.picking = false; keep(); settle(); }, { class: "shot", "aria-label": photo.name + (other ? `, used on line ${other}` : ""), title: photo.name, "aria-pressed": String(mine), ...off(other) });
    }));
    shots.childNodes.forEach((node, i) => node.append(...[el("img", { src: `/api/media-assets/${list[i].id}/preview?size=small`, alt: "", loading: "lazy", decoding: "async" }), node.disabled ? el("span", {}, "Used on line " + used.get(list[i].id)) : null].filter(Boolean)));
    return el("div", { class: "picks" }, form, el("p", { role: "status" }, say), n ? shots : null, line.found ? button("Back to best matches", () => { line.found = null; line.words = ""; settle(); }, { class: "link" }) : null);
  }
  /** Everything about the active line, without touching the words being typed. */
  function settle() {
    if (!ui.rows) return;
    ui.rows.forEach(({ node, thumb, more, area }, i) => {
      const line = s.lines[i], on = i === s.at;
      node.classList.toggle("on", on); thumb.style.backgroundImage = picture(line); thumb.textContent = line.photo ? "" : line.finding ? "Looking" : "No photo"; thumb.classList.toggle("bare", !line.photo);
      thumb.setAttribute("aria-label", `${line.photo ? "Change the" : "Choose a"} photo for line ${i + 1}`);
      const cut = ui.cuts[i]; cut.style.backgroundImage = picture(line); cut.classList.toggle("bare", !line.photo); on ? cut.setAttribute("aria-current", "true") : cut.removeAttribute("aria-current");
      if (!on) { more.replaceChildren(); return size(area); }
      more.replaceChildren(...[line.overlay ? el("p", { class: "over-text" }, "On screen: ", el("b", {}, line.overlay), " ", button("Remove", () => { change(); line.overlay = ""; keep(); settle(); }, { class: "link", "aria-label": "Remove the on-screen text" })) : null,
        s.picking ? picker(line) : null,
        s.playing ? null : el("div", { class: "tools" }, button(s.picking ? "Close photos" : line.photo ? "Change photo" : "Choose photo", () => go(i, { picking: !s.picking })), button("Add a line below", () => add(i), off(s.lines.length >= LINES_MAX)),
          button("Move up", () => move(i, -1), off(!i)), button("Move down", () => move(i, 1), off(i === s.lines.length - 1)), button("Remove", () => remove(i), { class: "del", ...off(s.lines.length <= 2) }))].filter(Boolean));
      size(area);
    });
    ui.play.replaceChildren(icon(s.playing ? PAUSE : PLAY)); ui.play.setAttribute("aria-label", s.playing ? "Pause" : "Play the short");
    ui.undo.disabled = !s.undo.length;
    screen(); measure();
  }
  function editor() {
    const rows = s.lines.map((line, i) => {
      const area = el("textarea", { id: "line-" + i, rows: 1, maxlength: LINE_MAX, "aria-label": "Line " + (i + 1), placeholder: "What's the next line?" });
      const time = el("span", { class: "s" }, Math.round(lineSeconds(line.text)) + " sec"); let typed = false;
      area.value = line.text;
      area.addEventListener("focus", () => { if (s.at !== i || s.playing) go(i); });
      area.addEventListener("input", () => { if (!typed) { change(); typed = true; ui.undo.disabled = false; } line.text = area.value.replace(/\n/g, " "); size(area); s.t = starts()[i] + 0.01; time.textContent = Math.round(lineSeconds(line.text)) + " sec"; screen(); measure(); keep(); });
      area.addEventListener("keydown", event => { if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); add(i); } });
      // A line the user added gets a photo once it has words.
      area.addEventListener("blur", () => { if (typed && !line.photo && !line.looked && !line.finding && line.text.trim().length > 8) look(line); typed = false; });
      const thumb = button("", () => go(i, { picking: !(i === s.at && s.picking) }), { class: "thumb" }), more = el("div", { class: "more" });
      return { thumb, more, area, node: el("li", {}, thumb, area, time, more) };
    });
    const title = ui.title = el("textarea", { class: "title", rows: 1, id: "script-title", maxlength: 120, "aria-label": "Script name" });
    title.value = s.title; let named = false;
    title.addEventListener("input", () => { if (!named) { change(); named = true; ui.undo.disabled = false; } s.title = title.value.replace(/\n/g, " "); size(title); keep(); });
    title.addEventListener("keydown", event => { if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); title.blur(); } });
    ui.undo = button("Undo", undo, { class: "ghost", ...off(!s.undo.length) });
    ui.length = el("span", { role: "status" }); ui.goal = s.target ? el("b", {}) : null; ui.meter = el("div", { class: "meter", "aria-hidden": "true" }, el("i", {}), ui.goal);
    ui.save = button("Save script", save, { class: "gold" }); ui.head = el("i", { class: "head" });
    ui.rows = rows; ui.cuts = s.lines.map((line, i) => button("", () => { go(i); root.querySelector("li.on")?.scrollIntoView({ block: "center" }); }, { "aria-label": "Go to line " + (i + 1) }));
    const controls = el("div", { class: "ctl" }, ui.play = el("button", { type: "button", class: "play", on: toggle }),
      globalThis.speechSynthesis ? button("Read aloud", () => { s.voice = !s.voice; if (!s.voice) speechSynthesis.cancel(); else if (s.playing) speak(); draw(); }, { class: "ghost", "aria-pressed": String(s.voice) }) : null,
      s.voice ? el("small", {}, "A stand-in voice. Your narrator records the real one.") : null);
    return [el("div", { class: "desk" }, phone(controls), el("section", {}, trouble(),
      s.leaving ? el("div", { class: "note bad leave", role: "alert" }, "Leave without saving? ", button("Keep editing", () => { s.leaving = false; draw(); }, { class: "link" }), button("Leave", back, { class: "link" })) : null,
      el("div", { class: "named" }, title, el("div", { class: "acts" }, ui.undo, s.id ? null : button("Start over", () => { stop(); Object.assign(s, { view: "start", dirty: false, note: "", error: "" }); keep(); draw(); scrollTo(0, 0); }, { class: "ghost" }))),
      el("div", { class: "len" }, ui.meter, ui.length), el("ol", {}, ...rows.map(row => row.node)))),
      el("div", { class: "reel" }, el("div", {}, el("div", { class: "strip" }, ...ui.cuts, ui.head), ui.save))];
  }
  function draw(caret = null) {
    const active = root.contains(document.activeElement) ? document.activeElement : null, id = active?.id, name = active?.getAttribute("aria-label") || active?.textContent, from = active?.selectionStart;
    ui = {};
    const body = !pro ? locked() : s.view === "opening" ? [el("p", { class: "desk", role: "status" }, "Opening your script\u2026")] : s.view === "edit" ? editor() : start();
    root.replaceChildren(el("nav", { class: "back" }, button("Back to ideas", back)), ...body);
    root.setAttribute("aria-busy", String(Boolean(s.busy)));
    if (ui.rows) { size(ui.title); settle(); } else if (ui.screen) screen();
    const again = caret != null ? root.querySelector("#line-" + s.at) : id ? root.querySelector("#" + id) : name ? [...root.querySelectorAll("button")].find(node => (node.getAttribute("aria-label") || node.textContent) === name) : null;
    again?.focus({ preventScroll: true });
    if (again?.setSelectionRange && again.type !== "radio") { const at = caret ?? from ?? 0; try { again.setSelectionRange(at, at); } catch {} }
  }
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const open = () => { stop(); s.at = 0; s.t = 0; draw(); if (!pro && !calm()) { begin(); screen(); } };
  const fit = () => root.querySelectorAll("li textarea,.title").forEach(size);
  addEventListener("resize", fit); document.fonts?.ready.then(fit);

  if (saved) {
    s.view = "opening";
    get(`/api/next/scripts/${saved.id}?profile_id=${saved.profile_id}`).then(row => { Object.assign(s, { view: "edit", title: row.title, lines: row.lines, target: null }); if (root.isConnected) open(); }, error => done({ bad: true, text: error.message.replace(/\.?$/, ".") }));
  } else restore();
  return { root, open, back, setPro(on) { pro = on; open(); }, close() { stop(); removeEventListener("resize", fit); } };
}
