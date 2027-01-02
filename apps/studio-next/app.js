// New Studio home (#6221). One read per open, update or finished action; no polling.
// A profile can be changed only when the server says so (can_edit). It refuses every other one.
import { homeViews, sentWords } from "./home.js?v=2.5.3";
import { measure, putPart, sendVideo } from "./upload.js?v=2.5.3";
import { scriptStudio } from "./script.js?v=2.5.3";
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

/** Ideas needed to reach the target, in fives: 5 to 50. */
export const needed = ({ count, target }) => Math.min(50, Math.max(5, Math.ceil((target - count) / 5) * 5));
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
  const names = state.shown.length > 1, pickable = rows.filter(row => state.can.has(row.profile_id) && !row.on_hold).map(row => row.id);
  const list = el("ul", { class: "ideas", id: "ideas-" + type, ...(state.open[type] ? {} : { hidden: "" }) }, ...rows.map(idea => {
    const words = [el("b", {}, idea.title), idea.sentence && idea.sentence.replace(/\.$/, "") !== idea.title ? el("span", {}, idea.sentence) : null];
    const foot = [names ? state.shown.find(p => p.id === idea.profile_id)?.name : "", idea.on_hold ? "On hold. Release it in the current Studio" : ""].filter(Boolean).join(", ");
    if (!state.can.has(idea.profile_id) || idea.on_hold) return el("li", { class: "idea" }, ...words, foot ? el("small", {}, foot) : null);
    const box = el("input", { type: "checkbox", ...(state.ticked.has(idea.id) ? { checked: "" } : {}) });
    box.addEventListener("change", () => act.tick([idea.id], box.checked));
    return el("li", { class: "idea pick" }, el("label", { class: "tick" }, box, el("span", {}, ...words, foot ? el("small", {}, foot) : null)),
      type === "own" || type === "script" ? el("button", { type: "button", class: "link", "aria-label": "Edit " + idea.title, on: () => type === "own" ? act.write(idea) : act.script(idea) }, "Edit") : null);
  }));
  const flip = el("button", { type: "button", class: "flip", "aria-expanded": String(!list.hidden), "aria-controls": list.id, on: () => {
    list.hidden = !list.hidden; state.open[type] = !list.hidden; flip.setAttribute("aria-expanded", String(!list.hidden)); } },
    el("span", { class: "num " + type }, String(rows.length)), el("span", { class: "what" }, el("b", {}, name), el("small", {}, hint)), arrow());
  // With several profiles, each has its own switch on its own page.
  const own = state.shown.filter(p => p.can_edit && p.can_refresh);
  const auto = type === "refresh" && (own.length < 2 || !state.pro) ? autoApprove(own[0], state, act) : null;
  const pitch = auto && state.offer && !state.pro ? offer("Wake up to finished videos", "Pro approves your refresh ideas and makes them overnight. In the morning, they're waiting for your final approval.", act) : null;
  if (!pickable.length) return el("div", { class: "group" }, auto ? el("div", { class: "row" }, flip, auto) : flip, pitch, list);
  const all = el("input", { type: "checkbox", "aria-label": "Select all " + name });
  all.checked = pickable.every(id => state.ticked.has(id));
  all.addEventListener("change", () => act.tick(pickable, all.checked));
  return el("div", { class: "group" }, el("div", { class: "row" }, flip, auto, el("label", { class: "tick all" }, all, "Select all")), pitch, list);
}

const lock = (size = 16, color = "currentColor") => svg("0 0 24 24", "M7 10V8a5 5 0 0 1 10 0v2h1a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zm3 0h4V8a2 2 0 0 0-4 0z", { width: size, height: size, fill: color });
const badge = () => el("span", { class: "badge" }, "Pro");
const offer = (title, text, act) => el("div", { class: "offer", role: "status" }, el("div", {}, el("b", {}, title), el("span", {}, text)),
  el("button", { type: "button", class: "gold", on: () => act.plan(true) }, "See it in Pro"));

/** Basic shows Pro features locked, with what they do. */
function autoApprove(profile, state, act) {
  if (state.pro && !profile) return null;
  if (state.pro) return el("button", { type: "button", class: "auto" + (profile.auto_approve ? " on" : ""), role: "switch", "aria-checked": String(profile.auto_approve),
    "aria-label": "Auto approve", ...(state.busy ? { disabled: "" } : {}), on: () => act.auto(profile) }, el("i", {}), `Auto approve ${profile.auto_approve ? "on" : "off"}`);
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
  const ask = state.find, profile = act.picked(), can = profile.can_refresh, auto = state.pro && profile.auto_approve, { new: fresh, refresh } = askFor(ask), total = fresh + refresh;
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
    chooser(state, act),
    el("fieldset", {}, el("legend", {}, "What kind?"), ...modes),
    el("div", { class: "counters" }, ask.mode !== "refresh" ? counter("fresh", blend ? "New ideas" : "How many ideas?", 20) : null, ask.mode !== "new" ? counter("refresh", blend ? "Refresh" : "How many ideas?", 50) : null),
    el("div", { class: "tiles", "aria-hidden": "true" }, ...Array.from({ length: total }, (_, i) => el("i", { class: i < refresh ? "have" : "" }))),
    refresh && can ? autoApprove(profile, state, act) : null,
    refresh && state.offer && !state.pro ? offer("Wake up to finished videos", "Pro approves your refresh ideas and starts making them right away. Every video still waits for your final approval.", act) : null,
    el("p", {}, promise(fresh, refresh, auto)),
    el("div", { class: "acts" }, el("button", { type: "button", class: "solid", on: act.search, ...(state.busy ? { disabled: "" } : {}) }, state.busy ? "Starting\u2026" : `Find ${plural(total, "idea")}`),
      el("button", { type: "button", class: "link", on: act.home }, "Cancel")))];
}

/** What happens to the ideas, said before the button is pressed. */
export function promise(fresh, refresh, auto) {
  if (!auto || !refresh) return "They'll wait in Ideas to approve. Nothing is made until you tick it.";
  return (fresh ? "Refresh ideas go" : "They'll go") + " straight into production without a tick." + (fresh ? " New ideas wait for your tick." : "") + " Every post still needs your final approval.";
}
/** Which profile the ideas are for. With one there is nothing to choose, so its name just shows. */
function chooser(state, act) {
  const open = state.shown.filter(p => p.can_edit);
  if (open.length === 1) return el("p", { class: "for" }, "For ", el("strong", {}, open[0].name));
  const list = el("select", { id: "for-profile", ...(state.draft?.id ? { disabled: "" } : {}) }, ...open.map(p => el("option", { value: p.id, ...(p.id === act.picked().id ? { selected: "" } : {}) }, p.name)));
  list.addEventListener("change", () => act.pick(list.value));
  return el("p", { class: "for" }, el("label", { for: "for-profile" }, "For"), list);
}

// A spark for Studio, a person for the user: shape as well as color tells them apart.
const maker = by => svg("0 0 24 24", by === "studio" ? "M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z" : "M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM2 22a10 9 0 0 1 20 0z", { width: 20, height: 20, fill: "currentColor" });

function goal(profile, state, act) {
  const named = state.shown.length > 1 ? " for " + profile.name : "";
  const step = (by, sign, label) => el("button", { type: "button", "aria-label": label + named, on: () => act.target(profile.id, profile.target + by),
    ...(state.busy || profile.target + by < 50 || profile.target + by > 1000 ? { disabled: "" } : {}) }, sign);
  return el("div", { class: "goal-set", role: "group", "aria-label": "Target" + named }, el("span", {}, "Target"),
    step(-50, "\u2212", "Lower the target by 50"), el("b", { "aria-live": "polite" }, String(profile.target)), step(50, "+", "Raise the target by 50"),
    profile.can_refresh ? el("button", { type: "button", class: "refill", "aria-label": "Refresh pipeline" + named, on: () => act.open(profile), ...(state.searches[profile.id]?.searching || state.busy ? { disabled: "" } : {}) }, state.searches[profile.id]?.searching ? "Finding ideas" : "Refresh pipeline") : null);
}

function writer(state, act) {
  const area = el("textarea", { id: "idea-text", maxlength: 2000, placeholder: "For example: three ways to score sourdough" });
  area.value = state.draft.text;
  const save = el("button", { type: "submit", class: "solid", ...(state.busy ? { disabled: "" } : {}) }, state.busy ? "Saving\u2026" : "Save idea");
  area.addEventListener("input", () => { state.draft.text = area.value; });
  const form = el("form", { class: "write" }, el("h1", {}, state.draft.id ? "Edit my idea" : "Use my own idea"),
    state.note ? el("p", { class: "note" + (state.note.bad ? " bad" : ""), role: state.note.bad ? "alert" : "status" }, state.note.text) : null,
    chooser(state, act),
    el("label", { for: "idea-text" }, "What's the idea?"), area,
    el("div", { class: "acts" }, save, el("button", { type: "button", class: "link", on: act.home }, "Cancel")));
  form.addEventListener("submit", event => { event.preventDefault(); act.save(); });
  return [form];
}

const views = homeViews({ el, svg, jarView });

function show(state, act) {
  if (state.draft) return writer(state, act);
  if (state.find) return finder(state, act);
  if (state.page === "ready") return views.ready(state, act);
  const { data, shown, practice } = state, open = shown.filter(p => p.can_edit), at = new Date(data.generated_at);
  const tab = (name, on) => el("button", { type: "button", ...(on === practice ? { "aria-current": "page" } : {}), on: () => act.view(on) }, name);
  const swap = data.profiles.some(p => p.practice) ? el("nav", { class: "swap", "aria-label": "Which pipeline" }, tab("My profiles", false), tab("Test brand", true), practice ? el("span", { class: "tag" }, "Practice") : null) : null;
  const update = el("span", { class: "fresh" }, Number.isNaN(+at) ? null : "As of " + at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
    el("button", { type: "button", class: "link", on: act.reload, ...(state.busy ? { disabled: "" } : {}) }, state.loading ? "Updating\u2026" : "Update"));
  const said = state.note ? el("p", { class: "note" + (state.note.bad ? " bad" : ""), role: state.note.bad ? "alert" : "status" }, state.note.text, state.note.home ? el("button", { type: "button", class: "link", on: () => act.go("home") }, "See it on Home") : null) : null;
  if (state.page === "video") { const [back, ...rest] = views.video(state, act); return [back, said, ...rest].filter(Boolean); }
  if (state.page === "ideas") return ideasPage(state, act, { swap, update, said });
  if (state.page === "profile") {
    const p = shown.find(row => row.id === state.at);
    if (p) return [views.back(act), said, el("section", { "aria-label": p.name }, el("div", { class: "jars single" }, jar(p, p.can_edit ? el("div", { class: "settings" }, goal(p, state, act), state.pro && p.can_refresh ? autoApprove(p, state, act) : null) : open.length ? el("p", { class: "goal-set" }, "View only for now") : null)))].filter(Boolean);
  }
  return [
    views.needs(state, act), swap, said,
    el("section", { "aria-labelledby": "pipeline" }, el("div", { class: "head" }, el("h1", { id: "pipeline" }, "Your pipeline"), update),
      shown.length ? el("div", { class: "small-jars" + (shown.length === 1 ? " lone" : "") }, ...shown.map(p => views.smallJar(p, act))) : el("p", { class: "card" }, "No active profiles yet.")),
    views.works(state, act),
  ].filter(Boolean);
}

function ideasPage(state, act, { swap, update, said }) {
  const { data, shown } = state, open = shown.filter(p => p.can_edit), hunts = open.filter(p => state.searches[p.id]?.searching), closed = shown.length - open.length, groups = groupIdeas(state.ideas).filter(g => g.rows.length);
  const more = data.ideas_total - data.ideas.length;
  return [
    views.back(act), swap,
    el("section", { "aria-labelledby": "approve" }, el("div", { class: "head" }, el("h1", { id: "approve" }, "Ideas to approve"), update),
      said,
      ...hunts.map(p => { const s = state.searches[p.id]; return el("div", { class: "card hunt", role: "status" }, el("b", {}, `Studio is finding ${plural(s.requested, "idea")}${shown.length > 1 ? " for " + p.name : ""}`),
        el("progress", { max: s.requested, value: s.found, "aria-label": "Ideas found" }), el("span", {}, `${s.found} so far. You can leave this page.`)); }),
      ...(groups.length ? [["studio", "Studio generated"], ["you", "Your own"]].flatMap(([by, name]) => {
        const mine = groups.filter(g => g.by === by);
        return mine.length ? [el("div", { class: "maker " + by }, el("h2", {}, maker(by), name), ...mine.map(g => group(g, state, act)))] : [];
      }) : hunts.length ? [] : [el("p", { class: "card" }, open.length ? "Nothing is waiting. Add an idea below." : "Nothing is waiting.")]),
      more > 0 ? el("p", { class: "card" }, `Showing the newest ${data.ideas.length} of ${data.ideas_total} ideas.`) : null),
    el("section", { "aria-labelledby": "add" }, el("h1", { id: "add" }, "Add ideas"),
      el("div", { class: "next" }, open.length
        ? el("button", { type: "button", class: "soon ai go", on: () => act.open(null), ...(hunts.length === open.length ? { disabled: "" } : {}) }, el("b", {}, "Let Studio find ideas"), el("span", {}, hunts.length === open.length ? "Finding ideas now." : "Choose how many. Studio does the work."))
        : el("div", { class: "soon ai" }, el("b", {}, "Let Studio find ideas"), el("span", {}, "These profiles are view only for now.")),
        open.length ? el("button", { type: "button", class: "soon me go", on: () => act.write(null) }, el("b", {}, "Use my own idea"), el("span", {}, "Type it in and save it."))
          : el("div", { class: "soon me" }, el("b", {}, "Use my own idea"), el("span", {}, "These profiles are view only for now.")),
        el("button", { type: "button", class: "soon sc go", ...(open.length ? {} : { disabled: "" }), on: () => act.script(null) },
          el("span", { class: "film", "aria-hidden": "true" }, ...["train", "canyon", "gold", "night"].map(name => el("i", { css: { backgroundImage: `url("demo-${name}.svg")` } }))),
          el("b", {}, "Script a short"), el("span", {}, "Write it line by line, or paste your own."), state.pro ? null : lock(18), badge())),
      open.length && closed ? el("p", { class: "aside" }, `Works for ${open.map(p => p.name).join(" and ")} so far. The others are view only.`) : null),
  ].filter(Boolean);
}

function pickBar(state, act) {
  const n = state.ticked.size, off = state.busy ? { disabled: "" } : {};
  const button = (text, on, yes) => el("button", { type: "button", ...(yes ? { class: "yes" } : {}), ...off, on }, text);
  return state.asking
    ? [el("span", { role: "status" }, `Delete ${plural(n, "idea")} for good?`), button("Keep", () => act.ask(false)), button(state.busy ? "Deleting\u2026" : "Yes, delete", act.remove, true)]
    : [el("span", { role: "status" }, `${n} selected`), button("Delete", () => act.ask(true)), button(state.busy ? "Approving\u2026" : `Approve ${plural(n, "idea")}`, act.approve, true)];
}

async function call(path, options = {}, fetcher = fetch, ms = 45000) {
  const response = await fetcher(path, { credentials: "same-origin", cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(ms), ...options }).catch(error => { throw error?.name === "TimeoutError" ? new Error("This is taking longer than usual. Update in a minute to check on it") : error; });
  // The sign-in service answers an expired session with a redirect.
  if (response.type === "opaqueredirect" || response.status === 401) throw Object.assign(new Error("Your sign-in has expired. Reload this page to sign in"), { signIn: true });
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.ok !== true) throw new Error(typeof data?.error === "string" ? data.error : "That didn't work. Try again");
  return data;
}
export const getWorks = fetcher => call("/api/next/works", {}, fetcher);
export const getHome = fetcher => call("/api/next/home", {}, fetcher);
export const send = (method, path, body, fetcher, ms) => call("/api/next/" + path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, fetcher, ms);

/** True when a newer page has been released than the one that is open. Any doubt means no. */
export async function isOutdated(mine, fetcher = fetch) {
  try {
    const response = await fetcher("./", { credentials: "same-origin", cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(8000) });
    const live = response.ok && /app\.js\?v=([\d.]+)"/.exec(await response.text())?.[1];
    return Boolean(mine && live && live !== mine);
  } catch { return false; }
}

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
export function searchResult({ requested, found, unfinished, auto = 0 }) {
  const sent = auto ? `${auto === found ? "They" : auto} went straight into production.` : "", next = [sent, auto < found ? "Tick the ones you want." : ""].filter(Boolean).join(" ");
  if (found >= requested && requested) return { text: `Studio found ${plural(found, "idea")}. ${next}` };
  const why = unfinished ? "It's taking longer than usual. Check back later." : "Try again for more.";
  return { bad: true, text: found ? `Studio found ${found} of ${requested} ideas. ${sent ? sent + " " : ""}${why}` : `Studio couldn't find any ideas. ${unfinished ? why : "Try again in a few minutes."}` };
}

if (typeof document !== "undefined") {
  const main = document.getElementById("main"), plan = document.getElementById("plan");
  const bar = el("div", { class: "bar-pick", hidden: "" });
  main.after(bar);
  const state = { data: null, practice: false, ticked: new Set(), open: {}, draft: null, note: null, asking: false, busy: false, loading: false, pro: false, script: null, offer: false, find: null, searches: {}, page: "home", at: "", works: null, posts: null, watch: "", player: null, upload: null, can: new Set(), shown: [], pick: "" };
  // A preview of each plan on this device only. Private windows can refuse storage.
  try { state.pro = localStorage.getItem("studio-plan") === "pro"; } catch {}
  const frame = () => {
    plan.replaceChildren(...[["Basic", false], ["Pro", true]].map(([name, on]) => el("button", { type: "button", class: on ? "pro" : "basic", "aria-pressed": String(state.pro === on), on: () => act.plan(on) }, name)));
  };
  const draw = () => {
    state.shown = state.data.profiles.filter(p => Boolean(p.practice) === state.practice);
    const ids = new Set(state.shown.map(p => p.id));
    state.ideas = state.data.ideas.filter(idea => ids.has(idea.profile_id));
    state.can = new Set(state.shown.filter(p => p.can_edit).map(p => p.id));
    state.ticked = new Set(state.ideas.filter(idea => state.can.has(idea.profile_id) && state.ticked.has(idea.id)).map(idea => idea.id));
    frame();
    document.body.classList.toggle("on-stage", Boolean(state.script));
    document.body.classList.toggle("on-home", state.page === "home" && !state.script && !state.draft && !state.find);
    if (state.script) { bar.hidden = true; if (!main.contains(state.script.root)) { main.replaceChildren(state.script.root); state.script.open(); } return main.setAttribute("aria-busy", "false"); }
    // Redrawing must not lose a keyboard user's place.
    const named = node => node?.getAttribute?.("aria-label") || node?.closest?.("label")?.textContent || node?.textContent || "";
    if (main.contains(document.activeElement)) state.kept = named(document.activeElement);
    main.replaceChildren(...show(state, act));
    if (state.kept) [...main.querySelectorAll("button,input,select,textarea")].find(node => named(node) === state.kept)?.focus({ preventScroll: true });
    if (!state.busy) state.kept = "";
    bar.hidden = !state.ticked.size || Boolean(state.draft || state.find) || state.page !== "ideas";
    bar.replaceChildren(...(bar.hidden ? [] : pickBar(state, act)));
    main.setAttribute("aria-busy", String(state.busy));
  };
  const fail = error => {
    bar.hidden = true;
    main.replaceChildren(el("div", { class: "card alert", role: "alert" }, el("p", { css: { margin: 0 } }, error.message.replace(/\.?$/, ".")),
      el("button", { type: "button", class: "link", on: () => error.signIn ? location.reload() : load() }, error.signIn ? "Sign in again" : "Try again")));
    main.setAttribute("aria-busy", "false");
  };
  // Progress is a separate small read. If it fails, the rest of the page still works.
  const readWorks = async () => { const seen = await getWorks().catch(() => null); state.works = seen || (state.works && Date.now() - Date.parse(state.works.generated_at) < 300000 ? state.works : null); };
  // The posts of the video on screen. A failed read keeps what was known.
  const readPosts = async () => {
    const id = state.at, row = state.page === "video" && [...(state.works?.works || []), ...(state.works?.ready || [])].find(item => item.id === id && item.posts);
    if (!row) return;
    const seen = await call(`/api/next/works/${id}/posts`).catch(() => null);
    if (seen && state.at === id) state.posts = { id, rows: seen.posts };
  };
  const playing = () => Boolean(state.player?.isConnected && !state.player.paused && !state.player.ended);
  const load = async () => { try { [state.data] = await Promise.all([getHome(), readWorks()]); await readPosts(); draw(); return true; } catch (error) { fail(error); return false; } };
  const work = async run => {
    if (state.busy) return;
    state.busy = true; draw();
    try { await run(); } catch (error) { state.note = { bad: true, text: error.message.replace(/\.?$/, ".") }; }
    state.busy = false; state.loading = false;
    draw();
  };
  const fresh = async () => { [state.data] = await Promise.all([getHome(), readWorks()]); };
  const open = () => state.shown.filter(p => p.can_edit);
  // The chosen profile, or the emptiest open one.
  const picked = () => open().find(p => p.id === state.pick) || open().sort((a, b) => a.count / a.target - b.count / b.target)[0];
  const batch = (verb, run) => work(async () => {
    const chosen = state.ideas.filter(idea => state.ticked.has(idea.id));
    const failed = await each(chosen, run);
    state.ticked = new Set(failed.map(f => f.item.id)); state.asking = false;
    state.note = { ...outcome(verb, chosen.length, failed), home: verb === "Approved" && failed.length < chosen.length };
    await fresh();
  });
  // Progress is read only while a search is running and this page is on screen.
  let watching = 0;
  const running = () => state.data.profiles.filter(p => state.searches[p.id]?.searching);
  const watch = async first => {
    clearTimeout(watching);
    if (!document.hidden) {
      let moved = false, live = false;
      await Promise.all((first ? state.data.profiles.filter(p => p.can_edit) : running()).map(async ({ id }) => {
        const before = state.searches[id], seen = await call("/api/next/find?profile_id=" + id).catch(() => null);
        if (!seen) return;
        state.searches[id] = seen; live ||= Boolean(before?.searching || seen.searching);
        if (before?.searching && (seen.found !== before.found || !seen.searching)) moved = true;
        if (before?.searching && !seen.searching) state.note = searchResult(seen);
      }));
      if (moved) await fresh().catch(() => {});
      if (!state.draft && !state.find && !state.script && !state.busy && live && state.page === "ideas") draw();
    }
    if (running().length) watching = setTimeout(() => watch(false), 6000);
  };
  // While something is moving and this page is on screen, ask for progress again.
  let following = 0;
  const follow = () => {
    clearTimeout(following);
    following = setTimeout(async () => {
      const seen = ["home", "video", "ready"].includes(state.page) && !document.hidden && !state.script && !state.draft && !state.find && !state.busy;
      if (seen && state.works?.works.some(row => !row.problem)) { await readWorks(); await readPosts(); if (!playing() && !state.busy && !state.script && !state.draft && !state.find) draw(); }
      follow();
    }, 30000);
  };
  // The address holds the page, so Back works and a page can be kept or shared.
  const readPage = () => { const [, page, at] = /^#(ideas|ready|video|profile)(?:-(rec[A-Za-z0-9]+))?$/.exec(location.hash) || []; state.page = page || "home"; state.at = at || ""; };
  readPage();
  addEventListener("hashchange", () => {
    readPage();
    if (!state.data) return;
    state.script?.close(); state.script = null; state.draft = null; state.find = null; state.asking = false; if (state.moving) state.moving = false; else state.note = null;
    if (state.page !== "video") { state.player?.pause(); state.player = null; state.watch = ""; }
    draw(); scrollTo(0, 0);
    if (state.page === "video") readPosts().then(() => { if (state.page === "video" && idle()) draw(); });
  });
  addEventListener("popstate", () => { if (state.script) { state.script.close(); state.script = null; draw(); } });
  // A page left open, or kept by the iPhone home screen, would miss new releases.
  // It reloads when the user comes back, but never over something in progress.
  const mine = new URL(import.meta.url).searchParams.get("v");
  let checked = Date.now();
  const idle = () => !playing() && !(state.upload && !state.upload.error) && !state.draft && !state.script && !state.find && !state.ticked.size && !state.busy;
  document.addEventListener("visibilitychange", async () => {
    if (document.hidden || !state.data) return;
    if (running().length) watch(false);
    if (!state.draft && !state.script && !state.find && !state.busy && state.works && Date.now() - Date.parse(state.works.generated_at) > 30000) readWorks().then(readPosts).then(() => { if (idle()) draw(); });
    if (Date.now() - checked < 60000 || !idle()) return;
    checked = Date.now();
    if (await isOutdated(mine) && idle()) location.reload();
  });
  // Shows a page. Moving there never loses what was just said, such as "Script saved".
  const go = (page, at = "") => { const hash = page === "home" ? "" : `#${page}${at ? "-" + at : ""}`; if (location.hash === hash) { draw(); scrollTo(0, 0); return; } state.moving = Boolean(state.note); if (hash) location.hash = hash; else { history.pushState(null, "", location.pathname + location.search); dispatchEvent(new Event("hashchange")); } };
  const act = {
    picked,
    watch(id) { state.player?.pause(); if (state.player?.error) state.player = null; state.watch = id; draw(); state.player?.play().catch(() => {}); },
    go(page, at) { state.note = null; go(page, at); },
    /** Opens the current Studio on the right page and profile. */
    current(page, profile, idea = "") { try { if (profile) localStorage.setItem("studio.content_profile_id", profile); } catch {} location.href = "/?open=" + page + (idea ? "&idea=" + idea : ""); },
    /** Sends the owner's video to the piece waiting for it. It carries on while other pages here are open. */
    async upload(row, file) {
      if (state.upload && !state.upload.error) return;
      const up = state.upload = { id: row.id, part: 0, error: "" }, leaving = event => event.preventDefault();
      state.note = null; draw(); addEventListener("beforeunload", leaving);
      const awake = await navigator.wakeLock?.request("screen").catch(() => null);
      try {
        await sendVideo({ file, request: row.request_id, profile: row.profile_id, size: await measure(file), call: (path, options, ms) => call(path, options, fetch, ms), put: putPart,
          progress(part) { up.part = part; const meter = document.getElementById("meter"), sent = document.getElementById("sent"); if (meter) { meter.style.width = part * 100 + "%"; sent.textContent = sentWords(up); } } });
        state.upload = null; await readWorks();
        state.note = { text: `Got your video for ${row.title}. Studio is getting it ready now.` };
      } catch (error) { up.error = error.message.replace(/\.?$/, "."); }
      removeEventListener("beforeunload", leaving); awake?.release().catch(() => {});
      if (!state.draft && !state.find && !state.script) draw();
    },
    pick(id) { state.pick = id; if (state.find && !picked().can_refresh) state.find.mode = "new"; draw(); },
    open(profile) { state.pick = profile?.id || ""; state.find = { mode: profile ? "refresh" : "new", fresh: 10, refresh: profile ? needed(profile) : 20 }; state.offer = false; state.note = null; draw(); scrollTo(0, 0); main.querySelector("input").focus({ preventScroll: true }); },
    find(change) { Object.assign(state.find, change); state.note = null; draw(); },
    async search() { await work(async () => {
      const ask = askFor(state.find), to = picked(), sent = await send("POST", "find", { profile_id: to.id, ...ask, auto_approve: state.pro && to.auto_approve });
      state.find = null; state.open.new = state.open.refresh = true; state.searches[to.id] = { searching: true, requested: sent.requested, found: 0 };
      if (sent.requested < sent.asked) state.note = { bad: true, text: `Only ${sent.requested} of ${sent.asked} ideas could be started.` };
      watching = setTimeout(() => watch(false), 4000);
    }); if (!state.find) go("ideas"); },
    plan(pro) { state.pro = pro; state.offer = false; try { localStorage.setItem("studio-plan", pro ? "pro" : "basic"); } catch {} if (state.script) { frame(); state.script.setPro(pro); } else draw(); plan.querySelector("[aria-pressed=true]").focus({ preventScroll: true }); },
    /** Opens the script writer, new or for a saved script. It draws itself until it is left. */
    script(idea) {
      state.pick = idea?.profile_id || state.pick; state.note = null; state.offer = false;
      const leave = note => { state.script?.close(); state.script = null; state.note = note || null; go("ideas"); };
      state.script = scriptStudio({ el, svg, send, get: path => call(path), profiles: open, picked, pick: id => { state.pick = id; }, pro: state.pro, saved: idea, plan: on => act.plan(on), leave: () => leave(),
        done: async note => { leave(note); state.open.script = true; await fresh().catch(() => {}); draw(); } });
      // Back leaves the writer before it leaves the page. An unsaved new script is kept on this device.
      history.pushState(null, "", location.href);
      draw(); scrollTo(0, 0);
    },
    offer() { state.offer = !state.offer; draw(); },
    view(practice) { state.practice = practice; state.find = null; state.ticked.clear(); state.note = null; state.asking = false; draw(); },
    reload: () => work(async () => { state.loading = true; state.note = null; draw(); if (await isOutdated(mine)) return location.reload(); await fresh(); }),
    tick(ids, on) { for (const id of ids) on ? state.ticked.add(id) : state.ticked.delete(id); state.asking = false; state.note = null; draw(); },
    ask(on) { state.asking = on; draw(); },
    write(idea) { state.pick = idea?.profile_id || ""; state.draft = { id: idea?.id || null, text: idea?.text || "" }; state.note = null; draw(); scrollTo(0, 0); main.querySelector("textarea").focus(); },
    home() { state.draft = null; state.find = null; state.note = null; draw(); scrollTo(0, 0); },
    save: () => work(async () => {
      const { id, text } = state.draft;
      if (!text.trim()) throw new Error("Type your idea first");
      const saved = await send(id ? "PATCH" : "POST", id ? "ideas/" + id : "ideas", { profile_id: picked().id, text });
      state.draft = null; state.open.own = true;
      state.note = { text: (id ? "Changes saved." : "Idea saved. Tick it when you're ready to make it.") + (saved.title_used_recently ? " You also used this name in the last two weeks." : "") };
      await fresh();
    }),
    approve: () => batch("Approved", idea => send("POST", `${idea.type === "script" ? "scripts" : "ideas"}/${idea.id}/approve`, { profile_id: idea.profile_id, text: idea.text }, undefined, 120000)),
    remove: () => batch("Deleted", idea => send("DELETE", "ideas/" + idea.id, { profile_id: idea.profile_id })),
    target: (id, target) => work(async () => { state.note = null; await send("PUT", "target", { profile_id: id, target }); await fresh(); }),
    auto: profile => work(async () => { state.note = null; await send("PUT", "auto-approve", { profile_id: profile.id, on: !profile.auto_approve }); await fresh(); }),
  };
  load().then(ok => { if (ok) { watch(true); follow(); } });
}
