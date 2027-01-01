// New Studio home (#6221). One read per open, update or finished action; no polling.
// Only the practice profile can be changed. The server refuses every other one.
export const TYPES = [
  ["refresh", "Refresh pipeline", "Photos are ready", "studio"],
  ["new", "New ideas", "Will likely need new assets", "studio"],
  ["own", "My own ideas", "Studio looks for photos first", "you"],
  ["script", "Scripts", "Written and checked by you", "you"],
];
const WAVE = "M0 11V5C10-1 20-1 30 5s20 6 30 0 20-6 30 0 20 6 30 0v6z";

/** Beaker geometry and wording. The dashed goal line sits at 88% of the glass. */
export function jarView({ count, target, in_production, ready_for_approval, scheduled }) {
  const full = count / target;
  const [state, chip, tones] = full >= 1 ? ["Full", "#BFE3CF", ["#1F6B5A", "#3E9C84", "#9AD1BF"]]
    : full >= 0.6 ? ["Healthy", "#BFE3CF", ["#1F6B5A", "#3E9C84", "#9AD1BF"]]
    : full >= 0.3 ? ["Getting low", "#F6C445", ["#A8622A", "#DB9A34", "#F6CF74"]]
    : ["Running low", "#F3B8AE", ["#8A2F2B", "#C9564A", "#EFA296"]];
  const scale = count ? 88 / Math.max(count, target) : 0;
  let at = 0;
  const parts = [["In production", in_production], ["Ready for your approval", ready_for_approval], ["Scheduled", scheduled]]
    .map(([label, n], i) => { const part = { label, n, color: tones[i], bottom: at, height: n * scale }; at += part.height; return part; });
  return { state, chip, parts, surface: at, top: parts.filter(p => p.n).at(-1)?.color || null };
}

export const groupIdeas = ideas => TYPES.map(([type, name, hint, by]) => ({ type, name, hint, by, rows: ideas.filter(i => i.type === type) }));

const el = (tag, props = {}, ...kids) => {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "css") Object.assign(node.style, value);
    else if (key === "on") node.addEventListener("click", value);
    else node.setAttribute(key, value);
  }
  node.append(...kids.filter(kid => kid != null));
  return node;
};
const svg = (box, d, attrs) => {
  const node = document.createElementNS("http://www.w3.org/2000/svg", "svg"), path = document.createElementNS(node.namespaceURI, "path");
  node.setAttribute("viewBox", box); node.setAttribute("aria-hidden", "true"); path.setAttribute("d", d);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  node.append(path); return node;
};

function jar(profile, extra = null) {
  const view = jarView(profile), days = profile.days ? `about ${profile.days} days of posts` : "";
  const glass = el("span", { class: "glass" }, ...view.parts.filter(p => p.n).map(p =>
    el("i", { css: { bottom: p.bottom + "%", height: p.height + 0.4 + "%", background: p.color } })));
  if (view.top) {
    const wave = svg("0 0 120 10", WAVE, { preserveAspectRatio: "none", fill: view.top });
    wave.style.bottom = view.surface + "%"; glass.append(wave);
  }
  glass.append(el("i", { class: "goal" }), ...[22, 44, 66].map(y => el("i", { class: "mark", css: { bottom: y + "%" } })));
  return el("article", { class: "jar" },
    el("div", { class: "jar-top" }, el("h2", { class: "jar-name" }, profile.name), el("span", { class: "chip", css: { background: view.chip } }, view.state)),
    el("div", { class: "jar-body" },
      el("span", { class: "beaker", role: "img", "aria-label": `${profile.name}: ${profile.count} of ${profile.target}, ${view.state}${days ? ", " + days : ""}` }, glass, el("span", { class: "rim" })),
      el("div", { class: "figure" }, el("span", { class: "count" }, String(profile.count)), el("span", {}, `of ${profile.target}`),
        profile.days ? el("span", {}, "About ", el("strong", {}, `${profile.days} days`)) : null)),
    el("ul", { class: "parts" }, ...view.parts.map(p => el("li", {}, el("i", { css: { background: p.color } }), el("span", {}, p.label), el("b", {}, String(p.n))))), extra);
}

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const arrow = () => svg("0 0 24 24", "M6 9l6 6 6-6", { width: 24, height: 24, fill: "none", stroke: "currentColor", "stroke-width": 2.6, "stroke-linecap": "round", "stroke-linejoin": "round" });

function group({ type, name, hint, rows }, state, act) {
  const names = state.shown.length > 1;
  const list = el("ul", { class: "ideas", id: "ideas-" + type, ...(state.open[type] ? {} : { hidden: "" }) }, ...rows.map(idea => {
    const words = [el("b", {}, idea.title), idea.sentence && idea.sentence.replace(/\.$/, "") !== idea.title ? el("span", {}, idea.sentence) : null];
    const foot = [names ? state.shown.find(p => p.id === idea.profile_id)?.name : "", idea.on_hold ? "On hold" : ""].filter(Boolean).join(", ");
    if (!state.practice) return el("li", { class: "idea" }, ...words, foot ? el("small", {}, foot) : null);
    const box = el("input", { type: "checkbox", ...(state.ticked.has(idea.id) ? { checked: "" } : {}) });
    box.addEventListener("change", () => act.tick([idea.id], box.checked));
    return el("li", { class: "idea pick" }, el("label", { class: "tick" }, box, el("span", {}, ...words)),
      type === "own" ? el("button", { type: "button", class: "link", "aria-label": "Edit " + idea.title, on: () => act.write(idea) }, "Edit") : null);
  }));
  const flip = el("button", { type: "button", class: "flip", "aria-expanded": String(!list.hidden), "aria-controls": list.id, on: () => {
    list.hidden = !list.hidden; state.open[type] = !list.hidden; flip.setAttribute("aria-expanded", String(!list.hidden)); } },
    el("span", { class: "num " + type }, String(rows.length)), el("span", { class: "what" }, el("b", {}, name), el("small", {}, hint)), arrow());
  const auto = type === "refresh" ? autoApprove(state, act) : null;
  const pitch = auto && state.offer && !state.pro ? offer("Wake up to finished videos", "Pro approves your refresh ideas and makes them overnight. In the morning, they're waiting for your final approval.", act) : null;
  if (!state.practice) return el("div", { class: "group" }, auto ? el("div", { class: "row" }, flip, auto) : flip, pitch, list);
  const all = el("input", { type: "checkbox", "aria-label": "Select all " + name });
  all.checked = rows.every(row => state.ticked.has(row.id));
  all.addEventListener("change", () => act.tick(rows.map(row => row.id), all.checked));
  return el("div", { class: "group" }, el("div", { class: "row" }, flip, auto, el("label", { class: "tick all" }, all, "Select all")), pitch, list);
}

const lock = (size = 16, color = "currentColor") => svg("0 0 24 24", "M7 10V8a5 5 0 0 1 10 0v2h1a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zm3 0h4V8a2 2 0 0 0-4 0z", { width: size, height: size, fill: color });
const badge = () => el("span", { class: "badge" }, "Pro");
const offer = (title, text, act) => el("div", { class: "offer", role: "status" }, el("div", {}, el("b", {}, title), el("span", {}, text)),
  el("button", { type: "button", class: "gold", on: () => act.plan(true) }, "See it in Pro"));

/** Basic shows Pro features locked, with what they do. Neither works yet, and Pro says so. */
function autoApprove(state, act) {
  if (state.pro) return el("button", { type: "button", class: "auto", disabled: "" }, el("i", {}), "Auto approve, coming next");
  return el("button", { type: "button", class: "auto", "aria-expanded": String(state.offer), on: act.offer }, el("i", {}, lock(14, "#10242E")), "Auto approve", badge());
}
const MODES = [
  ["new", "New ideas", "Fresh subjects I have no photos of yet."],
  ["refresh", "Refresh pipeline", "Ideas from photos I already have."],
  ["blend", "A blend", "Some of each. I choose how many."],
];
/** What a choice asks for. A blend keeps its two numbers separate. */
export const askFor = ({ mode, fresh, refresh }) => ({ new: mode === "refresh" ? 0 : fresh, refresh: mode === "new" ? 0 : refresh });

function finder(state, act) {
  const ask = state.find, can = state.shown[0]?.can_refresh !== false, { new: fresh, refresh } = askFor(ask), total = fresh + refresh;
  const modes = MODES.map(([id, name, hint]) => {
    const off = id !== "new" && !can, radio = el("input", { type: "radio", name: "find-mode", value: id, ...(ask.mode === id ? { checked: "" } : {}), ...(off ? { disabled: "" } : {}) });
    radio.addEventListener("change", () => act.find({ mode: id }));
    return el("label", { class: "mode" + (off ? " off" : "") }, radio, el("span", {}, el("b", {}, name), el("small", {}, off ? "Needs photos first. This profile has none." : hint)));
  });
  const counter = (key, label, max) => el("div", { class: "counter", role: "group", "aria-label": label }, el("h2", {}, label), el("div", {},
    el("button", { type: "button", "aria-label": "Five fewer, " + label, ...(ask[key] <= 5 || state.busy ? { disabled: "" } : {}), on: () => act.find({ [key]: ask[key] - 5 }) }, "\u2212"),
    el("output", { "aria-live": "polite" }, String(ask[key])),
    el("button", { type: "button", "aria-label": "Five more, " + label, ...(ask[key] >= max || total >= 50 || state.busy ? { disabled: "" } : {}), on: () => act.find({ [key]: ask[key] + 5 }) }, "+")));
  const blend = ask.mode === "blend";
  return [el("section", { class: "find" }, el("h1", {}, "Let Studio find ideas"),
    state.note ? el("p", { class: "note" + (state.note.bad ? " bad" : ""), role: state.note.bad ? "alert" : "status" }, state.note.text) : null,
    el("fieldset", {}, el("legend", {}, "What kind?"), ...modes),
    el("div", { class: "counters" }, ask.mode !== "refresh" ? counter("fresh", blend ? "New ideas" : "How many ideas?", 20) : null, ask.mode !== "new" ? counter("refresh", blend ? "Refresh" : "How many ideas?", 50) : null),
    el("div", { class: "tiles", "aria-hidden": "true" }, ...Array.from({ length: total }, (_, i) => el("i", { class: i < refresh ? "have" : "" }))),
    el("p", {}, "They'll wait in Ideas to approve. Nothing is made until you tick it."),
    el("div", { class: "acts" }, el("button", { type: "button", class: "solid", on: act.search, ...(state.busy ? { disabled: "" } : {}) }, state.busy ? "Starting\u2026" : `Find ${plural(total, "idea")}`),
      el("button", { type: "button", class: "link", on: act.home }, "Cancel")))];
}

function script(state, act) {
  const lines = ["Most people score bread too gently.", "Hold the blade almost flat.", "Cut fast, in one go.", "Watch how it opens in the oven.", "Which cut would you try?"];
  return [el("section", { class: "script" }, el("h1", {}, "Say it your way"),
    el("p", {}, "Type an idea and Studio writes a script, line by line. Change any line before it's made."),
    el("ol", { "aria-label": "Example script" }, ...lines.map(line => el("li", {}, line))),
    state.pro ? el("p", {}, el("strong", {}, "Coming next to Pro.")) : el("button", { type: "button", class: "gold", on: () => act.plan(true) }, "See it in Pro"))];
}

// A spark for Studio, a person for the user: shape as well as color tells them apart.
const maker = by => svg("0 0 24 24", by === "studio" ? "M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z" : "M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM2 22a10 9 0 0 1 20 0z", { width: 20, height: 20, fill: "currentColor" });

function goal(profile, state, act) {
  const step = (by, sign, label) => el("button", { type: "button", "aria-label": label, on: () => act.target(profile.target + by),
    ...(state.busy || profile.target + by < 50 || profile.target + by > 1000 ? { disabled: "" } : {}) }, sign);
  return el("div", { class: "goal-set", role: "group", "aria-label": "Target for this profile" }, el("span", {}, "Target"),
    step(-50, "\u2212", "Lower the target by 50"), el("b", { "aria-live": "polite" }, String(profile.target)), step(50, "+", "Raise the target by 50"));
}

function writer(state, act) {
  const area = el("textarea", { id: "idea-text", maxlength: 2000, placeholder: "For example: three ways to score sourdough" });
  area.value = state.draft.text;
  const save = el("button", { type: "submit", class: "solid", ...(state.busy ? { disabled: "" } : {}) }, state.busy ? "Saving\u2026" : "Save idea");
  area.addEventListener("input", () => { state.draft.text = area.value; });
  const form = el("form", { class: "write" }, el("h1", {}, state.draft.id ? "Edit my idea" : "Use my own idea"),
    state.note ? el("p", { class: "note" + (state.note.bad ? " bad" : ""), role: state.note.bad ? "alert" : "status" }, state.note.text) : null,
    el("label", { for: "idea-text" }, "What's the idea?"), area,
    el("div", { class: "acts" }, save, el("button", { type: "button", class: "link", on: act.home }, "Cancel")));
  form.addEventListener("submit", event => { event.preventDefault(); act.save(); });
  return [form];
}

function show(state, act) {
  if (state.section === "script") return script(state, act);
  if (state.draft) return writer(state, act);
  if (state.find) return finder(state, act);
  const { data, shown, practice } = state, at = new Date(data.generated_at), groups = groupIdeas(state.ideas).filter(g => g.rows.length);
  const more = data.ideas_total - data.ideas.length;
  const tab = (name, on) => el("button", { type: "button", ...(on === practice ? { "aria-current": "page" } : {}), on: () => act.view(on) }, name);
  return [
    data.profiles.some(p => p.practice) ? el("nav", { class: "swap", "aria-label": "Which pipeline" }, tab("My profiles", false), tab("Test brand", true), el("span", { class: "tag" }, practice ? "Practice" : "View only")) : null,
    el("section", { "aria-labelledby": "pipeline" },
      el("div", { class: "head" }, el("h1", { id: "pipeline" }, "Your pipeline"),
        el("span", { class: "fresh" }, Number.isNaN(+at) ? null : "As of " + at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
          el("button", { type: "button", class: "link", on: act.reload, ...(state.busy ? { disabled: "" } : {}) }, state.loading ? "Updating\u2026" : "Update"))),
      shown.length ? el("div", { class: "jars" + (shown.length === 1 ? " single" : "") }, ...shown.map(p => jar(p, practice ? goal(p, state, act) : null)))
        : el("p", { class: "card" }, "No active profiles yet.")),
    el("section", { "aria-labelledby": "approve" }, el("h1", { id: "approve" }, "Ideas to approve"),
      state.note ? el("p", { class: "note" + (state.note.bad ? " bad" : ""), role: state.note.bad ? "alert" : "status" }, state.note.text) : null,
      state.search?.searching && practice ? el("div", { class: "card hunt", role: "status" }, el("b", {}, `Studio is finding ${plural(state.search.requested, "idea")}`),
        el("progress", { max: state.search.requested, value: state.search.found, "aria-label": "Ideas found" }), el("span", {}, `${state.search.found} so far. You can leave this page.`)) : null,
      ...(groups.length ? [["studio", "Studio generated"], ["you", "Your own"]].flatMap(([by, name]) => {
        const mine = groups.filter(g => g.by === by);
        return mine.length ? [el("div", { class: "maker " + by }, el("h2", {}, maker(by), name), ...mine.map(g => group(g, state, act)))] : [];
      }) : state.search?.searching && practice ? [] : [el("p", { class: "card" }, practice ? "Nothing is waiting. Add an idea below." : "Nothing is waiting.")]),
      more > 0 ? el("p", { class: "card" }, `Showing the newest ${data.ideas.length} of ${data.ideas_total} ideas.`) : null),
    el("section", { "aria-labelledby": "add" }, el("h1", { id: "add" }, "Add ideas"),
      el("div", { class: "next" }, practice
        ? el("button", { type: "button", class: "soon ai go", on: act.open, ...(state.search?.searching ? { disabled: "" } : {}) }, el("b", {}, "Let Studio find ideas"), el("span", {}, state.search?.searching ? "Finding ideas now." : "Choose how many. Studio does the work."))
        : el("div", { class: "soon ai" }, el("b", {}, "Let Studio find ideas"), el("span", {}, "Works on the Test brand for now.")),
        practice ? el("button", { type: "button", class: "soon me go", on: () => act.write(null) }, el("b", {}, "Use my own idea"), el("span", {}, "Type it in and save it."))
          : el("div", { class: "soon me" }, el("b", {}, "Use my own idea"), el("span", {}, "Works on the Test brand for now.")))),
  ].filter(Boolean);
}

function pickBar(state, act) {
  const n = state.ticked.size, off = state.busy ? { disabled: "" } : {};
  const button = (text, on, yes) => el("button", { type: "button", ...(yes ? { class: "yes" } : {}), ...off, on }, text);
  return state.asking
    ? [el("span", { role: "status" }, `Delete ${plural(n, "idea")} for good?`), button("Keep", () => act.ask(false)), button(state.busy ? "Deleting\u2026" : "Yes, delete", act.remove, true)]
    : [el("span", { role: "status" }, `${n} selected`), button("Delete", () => act.ask(true)), button(state.busy ? "Approving\u2026" : `Approve ${plural(n, "idea")}`, act.approve, true)];
}

async function call(path, options = {}, fetcher = fetch) {
  const response = await fetcher(path, { credentials: "same-origin", cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(45000), ...options });
  // The sign-in service answers an expired session with a redirect.
  if (response.type === "opaqueredirect" || response.status === 401) throw Object.assign(new Error("Your sign-in has expired. Reload this page to sign in"), { signIn: true });
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.ok !== true) throw new Error(typeof data?.error === "string" ? data.error : "That didn't work. Try again");
  return data;
}
export const getHome = fetcher => call("/api/next/home", {}, fetcher);
export const send = (method, path, body, fetcher) => call("/api/next/" + path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, fetcher);

/** Runs every item, three at a time. One failure never hides what did work. */
export async function each(items, run) {
  const queue = [...items], failed = [];
  await Promise.all([1, 2, 3].map(async () => { for (let item; (item = queue.shift());) await run(item).catch(error => failed.push({ item, error })); }));
  return failed;
}
export function outcome(verb, total, failed) {
  const done = total - failed.length;
  if (!failed.length) return { text: `${verb} ${plural(done, "idea")}.` };
  return { bad: true, text: `${done ? `${verb} ${plural(done, "idea")}. ` : ""}${failed.length} didn't go through: ${failed[0].error.message.replace(/\.?$/, ".")}` };
}

/** How a finished search is reported. Fewer than asked is said plainly. */
export function searchResult({ requested, found, unfinished }) {
  if (found >= requested && requested) return { text: `Studio found ${plural(found, "idea")}. Tick the ones you want.` };
  const why = unfinished ? "It's taking longer than usual. Check back later." : "Try again for more.";
  return { bad: true, text: found ? `Studio found ${found} of ${requested} ideas. ${why}` : `Studio couldn't find any ideas. ${unfinished ? why : "Try again in a few minutes."}` };
}

if (typeof document !== "undefined") {
  const main = document.getElementById("main"), plan = document.getElementById("plan"), tabs = document.getElementById("tabs");
  const bar = el("div", { class: "bar-pick", hidden: "" });
  main.after(bar);
  const state = { data: null, practice: false, ticked: new Set(), open: {}, draft: null, note: null, asking: false, busy: false, loading: false, pro: false, section: "ideas", offer: false, find: null, search: null };
  // A preview of each plan on this device only. Private windows can refuse storage.
  try { state.pro = localStorage.getItem("studio-plan") === "pro"; } catch {}
  const frame = () => {
    plan.replaceChildren(...[["Basic", false], ["Pro", true]].map(([name, on]) => el("button", { type: "button", class: on ? "pro" : "basic", "aria-pressed": String(state.pro === on), on: () => act.plan(on) }, name)));
    tabs.hidden = false;
    tabs.replaceChildren(...[["ideas", "Ideas"], ["script", "Script a short"]].map(([id, name]) => el("button", { type: "button", ...(state.section === id ? { "aria-current": "page" } : {}), on: () => act.section(id) },
      name, ...(id === "script" && !state.pro ? [lock(), badge()] : []))));
  };
  const draw = () => {
    state.shown = state.data.profiles.filter(p => Boolean(p.practice) === state.practice);
    const ids = new Set(state.shown.map(p => p.id));
    state.ideas = state.data.ideas.filter(idea => ids.has(idea.profile_id));
    state.ticked = new Set(state.ideas.filter(idea => state.ticked.has(idea.id)).map(idea => idea.id));
    frame();
    // Redrawing must not lose a keyboard user's place.
    const named = node => node?.getAttribute?.("aria-label") || node?.closest?.("label")?.textContent || node?.textContent || "";
    if (main.contains(document.activeElement)) state.kept = named(document.activeElement);
    main.replaceChildren(...show(state, act));
    if (state.kept) [...main.querySelectorAll("button,input,textarea")].find(node => named(node) === state.kept)?.focus({ preventScroll: true });
    if (!state.busy) state.kept = "";
    bar.hidden = !state.ticked.size || Boolean(state.draft || state.find) || state.section !== "ideas";
    bar.replaceChildren(...(bar.hidden ? [] : pickBar(state, act)));
    main.setAttribute("aria-busy", String(state.busy));
  };
  const fail = error => {
    bar.hidden = true;
    main.replaceChildren(el("div", { class: "card alert", role: "alert" }, el("p", { css: { margin: 0 } }, error.message.replace(/\.?$/, ".")),
      el("button", { type: "button", class: "link", on: () => error.signIn ? location.reload() : load() }, error.signIn ? "Sign in again" : "Try again")));
    main.setAttribute("aria-busy", "false");
  };
  const load = async () => { try { state.data = await getHome(); draw(); return true; } catch (error) { fail(error); return false; } };
  const work = async run => {
    if (state.busy) return;
    state.busy = true; draw();
    try { await run(); } catch (error) { state.note = { bad: true, text: error.message.replace(/\.?$/, ".") }; }
    state.busy = false; state.loading = false;
    draw();
  };
  const fresh = async () => { state.data = await getHome(); };
  const home = () => state.shown[0]?.id;
  const batch = (verb, run) => work(async () => {
    const chosen = state.ideas.filter(idea => state.ticked.has(idea.id));
    const failed = await each(chosen, run);
    state.ticked = new Set(failed.map(f => f.item.id)); state.asking = false;
    state.note = outcome(verb, chosen.length, failed);
    await fresh();
  });
  // Progress is read only while a search is running and this page is on screen.
  let watching = 0;
  const watch = async () => {
    clearTimeout(watching);
    const id = state.data?.profiles.find(p => p.practice)?.id;
    if (!id) return;
    if (!document.hidden) {
      const before = state.search, seen = await call("/api/next/find?profile_id=" + id).catch(() => null);
      if (seen) {
        state.search = seen;
        if (before?.searching && (seen.found !== before.found || !seen.searching)) await fresh().catch(() => {});
        if (before?.searching && !seen.searching) state.note = searchResult(seen);
        if (!state.draft && !state.find && state.section === "ideas" && !state.busy && (before?.searching || seen.searching)) draw();
      }
    }
    if (state.search?.searching) watching = setTimeout(watch, 6000);
  };
  document.addEventListener("visibilitychange", () => { if (!document.hidden && state.search?.searching) watch(); });
  const act = {
    open() { state.find = { mode: "new", fresh: 10, refresh: 20 }; state.note = null; draw(); scrollTo(0, 0); main.querySelector("input").focus({ preventScroll: true }); },
    find(change) { Object.assign(state.find, change); state.note = null; draw(); },
    async search() { await work(async () => {
      const ask = askFor(state.find), sent = await send("POST", "find", { profile_id: home(), ...ask });
      state.find = null; state.open.new = true; state.search = { searching: true, requested: sent.requested, found: 0 };
      if (sent.requested < sent.asked) state.note = { bad: true, text: `Only ${sent.requested} of ${sent.asked} ideas could be started.` };
      watching = setTimeout(watch, 4000);
    }); if (!state.find) document.getElementById("approve")?.scrollIntoView(); },
    plan(pro) { state.pro = pro; state.offer = false; try { localStorage.setItem("studio-plan", pro ? "pro" : "basic"); } catch {} draw(); plan.querySelector("[aria-pressed=true]").focus({ preventScroll: true }); },
    section(id) { state.section = id; state.find = null; state.note = null; draw(); scrollTo(0, 0); tabs.querySelector("[aria-current]").focus({ preventScroll: true }); },
    offer() { state.offer = !state.offer; draw(); },
    view(practice) { state.practice = practice; state.find = null; state.ticked.clear(); state.note = null; state.asking = false; draw(); },
    reload: () => work(async () => { state.loading = true; state.note = null; draw(); await fresh(); }),
    tick(ids, on) { for (const id of ids) on ? state.ticked.add(id) : state.ticked.delete(id); state.asking = false; state.note = null; draw(); },
    ask(on) { state.asking = on; draw(); },
    write(idea) { state.draft = { id: idea?.id || null, text: idea?.text || "" }; state.note = null; draw(); scrollTo(0, 0); main.querySelector("textarea").focus(); },
    home() { state.draft = null; state.find = null; state.note = null; draw(); },
    save: () => work(async () => {
      const { id, text } = state.draft;
      if (!text.trim()) throw new Error("Type your idea first");
      await send(id ? "PATCH" : "POST", id ? "ideas/" + id : "ideas", { profile_id: home(), text });
      state.draft = null; state.open.own = true;
      state.note = { text: id ? "Changes saved." : "Idea saved. Tick it when you're ready to make it." };
      await fresh();
    }),
    approve: () => batch("Approved", idea => send("POST", `ideas/${idea.id}/approve`, { profile_id: idea.profile_id, text: idea.text })),
    remove: () => batch("Deleted", idea => send("DELETE", "ideas/" + idea.id, { profile_id: idea.profile_id })),
    target: target => work(async () => { state.note = null; await send("PUT", "target", { profile_id: home(), target }); await fresh(); }),
  };
  load().then(ok => ok && watch());
}
