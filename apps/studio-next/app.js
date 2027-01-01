// New Studio home (#6221). Read only: one request per open or refresh, no polling.
export const TYPES = [
  ["refresh", "Refresh pipeline", "Photos are ready"],
  ["new", "New ideas", "These will need your photos"],
  ["own", "My own ideas", "Studio looks for photos first"],
  ["script", "Scripts", "Written and checked by you"],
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

export const groupIdeas = ideas => TYPES.map(([type, name, hint]) => ({ type, name, hint, rows: ideas.filter(i => i.type === type) }));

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

function jar(profile) {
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
    el("ul", { class: "parts" }, ...view.parts.map(p => el("li", {}, el("i", { css: { background: p.color } }), el("span", {}, p.label), el("b", {}, String(p.n))))));
}

function group({ type, name, hint, rows }, profiles) {
  const list = el("ul", { class: "ideas", id: "ideas-" + type, hidden: "" }, ...rows.map(idea => el("li", { class: "idea" },
    el("b", {}, idea.title), idea.sentence ? el("span", {}, idea.sentence) : null,
    el("small", {}, [profiles.length > 1 ? profiles.find(p => p.id === idea.profile_id)?.name : "", idea.on_hold ? "On hold" : ""].filter(Boolean).join(", ")))));
  const flip = el("button", { type: "button", class: "flip", "aria-expanded": "false", "aria-controls": list.id, on: () => {
    list.hidden = !list.hidden; flip.setAttribute("aria-expanded", String(!list.hidden)); } },
    el("span", { class: "num " + type }, String(rows.length)), el("span", { class: "what" }, el("b", {}, name), el("small", {}, hint)),
    svg("0 0 24 24", "M6 9l6 6 6-6", { width: 24, height: 24, fill: "none", stroke: "currentColor", "stroke-width": 2.6, "stroke-linecap": "round", "stroke-linejoin": "round" }));
  return el("div", { class: "group" }, flip, list);
}

function show(data, load) {
  const at = new Date(data.generated_at), groups = groupIdeas(data.ideas).filter(g => g.rows.length);
  const more = data.ideas_total - data.ideas.length;
  return [
    el("section", { "aria-labelledby": "pipeline" },
      el("div", { class: "head" }, el("h1", { id: "pipeline" }, "Your pipeline"),
        el("span", { class: "fresh" }, Number.isNaN(+at) ? null : "As of " + at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
          el("button", { type: "button", class: "link", on: load }, "Update"))),
      data.profiles.length ? el("div", { class: "jars" + (data.profiles.length === 1 ? " single" : "") }, ...data.profiles.map(jar))
        : el("p", { class: "card" }, "No active profiles yet.")),
    el("section", { "aria-labelledby": "approve" }, el("h1", { id: "approve" }, "Ideas to approve"),
      ...(groups.length ? groups.map(g => group(g, data.profiles)) : [el("p", { class: "card" }, "Nothing is waiting.")]),
      more > 0 ? el("p", { class: "card" }, `Showing the newest ${data.ideas.length} of ${data.ideas_total} ideas.`) : null),
    el("section", { "aria-labelledby": "add" }, el("h1", { id: "add" }, "Add ideas"),
      el("div", { class: "next" }, el("div", { class: "soon ai" }, el("b", {}, "Let Studio find ideas"), el("span", {}, "Coming next.")),
        el("div", { class: "soon me" }, el("b", {}, "Use my own idea"), el("span", {}, "Coming next.")))),
  ];
}

export async function getHome(fetcher = fetch) {
  const response = await fetcher("/api/next/home", { credentials: "same-origin", cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(20000) });
  // The sign-in service answers an expired session with a redirect.
  if (response.type === "opaqueredirect" || response.status === 401) throw Object.assign(new Error("Your sign-in has expired."), { signIn: true });
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.ok !== true) throw new Error(typeof data?.error === "string" ? data.error : "Your pipeline numbers can't be loaded right now");
  return data;
}

if (typeof document !== "undefined") {
  const main = document.getElementById("main");
  let busy = false;
  const load = async () => {
    if (busy) return;
    busy = true; main.setAttribute("aria-busy", "true");
    const button = main.querySelector(".fresh .link");
    if (button) { button.disabled = true; button.textContent = "Updating…"; }
    try { main.replaceChildren(...show(await getHome(), load)); }
    catch (error) {
      main.replaceChildren(el("div", { class: "card alert", role: "alert" }, el("p", { css: { margin: 0 } }, error.signIn ? error.message : error.message.replace(/\.?$/, ".")),
        el("button", { type: "button", class: "link", on: () => error.signIn ? location.reload() : load() }, error.signIn ? "Sign in again" : "Try again")));
    } finally { busy = false; main.setAttribute("aria-busy", "false"); }
  };
  load();
}
