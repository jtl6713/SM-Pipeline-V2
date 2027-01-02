// New Studio home (#6221): what needs the owner, the jars, and everything in the works.
// Home only shows and links. Every action lives on the page it belongs to.
export const STOPS = ["Photos", "Voice", "Video", "Ready"];
const DONE = ["Photos are in", "Voice recorded", "Video made", "Ready for your approval"];
const plural = (n, word) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;

/** "18 minutes", "3 hours", "11 days". Null when the time is unknown. */
export function span(from, now = Date.now()) {
  const minutes = Math.floor((now - Date.parse(from)) / 60000);
  if (!Number.isFinite(minutes)) return null;
  return minutes < 1 ? "less than a minute" : minutes < 60 ? plural(minutes, "minute") : minutes < 1440 ? plural(Math.floor(minutes / 60), "hour") : plural(Math.floor(minutes / 1440), "day");
}
/** What is happening now, in one line. */
export function doingWords(row, now) {
  if (row.problem === "photos") return "Needs photos";
  if (row.problem === "video") return "Needs your video";
  if (row.doing === "video_setup" && !row.problem) return "Getting your video ready";
  if (row.problem === "failed") return "Something went wrong here";
  if (row.problem === "quiet") return `No progress for ${span(row.moved_at, now)}`;
  const what = row.doing === "changes" ? "Making your changes" : row.stage === 1 ? "Recording the voice" : row.stage === 2 ? "Making the video" + (row.made && row.posts ? `, ${row.made} of ${row.posts} done` : "")
    : row.doing === "cropping" ? "Fitting the photos to each platform" : row.doing === "setup" ? "Getting the photos ready" : "Looking for photos";
  const since = span(row.started_at, now);
  return what + (since ? `, started ${since} ago` : "");
}
export const sentWords = ({ part }) => part >= 1 ? "All sent. Checking it arrived" : `${Math.floor(part * 100)}% sent`;
/** Anything that needs the owner comes first, then what is closest to done. */
export const inOrder = rows => [...rows].sort((a, b) => Boolean(b.problem) - Boolean(a.problem) || b.stage - a.stage || Date.parse(a.started_at) - Date.parse(b.started_at));
/** Where each problem is solved. A video is added right here; the rest open the exact item in the current Studio until their pages move. */
export function fixFor(row) {
  return row.problem === "video" && row.request_id ? ["Add your video", "here"] : row.problem === "photos" ? ["Add photos", "ideas"] : row.problem ? ["Open in the current Studio", row.posts ? "pipeline" : "ideas"] : null;
}

const ICONS = ["M3 5h18v14H3zM5.5 16.5h13l-4.2-6-3.3 4.3-2-2.3z", "M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.5 11h2a4.5 4.5 0 0 0 9 0h2a6.5 6.5 0 0 1-5.5 6.4V21h-2v-3.6A6.5 6.5 0 0 1 5.5 11z", "M7 4v16l13-8z", "M9.5 18.5l-6-6 2-2 4 4 9-9 2 2z"], BANG = "M10.5 4h3v10h-3zM10.5 16.5h3v3h-3z";

export function homeViews({ el, svg, jarView }) {
  const icon = d => svg("0 0 24 24", d, { width: 24, height: 24, fill: "currentColor" });
  const face = (row, size = "small") => el("i", { class: "face" + (row.photo ? "" : " blank"), css: row.photo ? { backgroundImage: `url("/api/media-assets/${row.photo}/preview?size=${size}")` } : {} });
  const nameOf = (state, row) => state.shown.find(p => p.id === row.profile_id)?.name || "";
  const mine = (state, rows) => rows.filter(row => state.shown.some(p => p.id === row.profile_id));

  function smallJar(p, act) {
    const view = jarView(p);
    return el("button", { type: "button", class: "small-jar", "aria-label": `${p.name}: ${p.count} of ${p.target}, ${view.state}${p.days ? `, about ${p.days} days of posts` : ""}`, on: () => act.go("profile", p.id) },
      el("span", { class: "cup" }, el("span", { class: "glass" }, ...view.parts.filter(part => part.n).map(part => el("i", { css: { bottom: part.bottom + "%", height: part.height + 0.4 + "%", background: part.color } })), el("em", {}))),
      el("span", { class: "about" }, el("strong", {}, p.name), el("span", { class: "of" }, el("b", {}, String(p.count)), `of ${p.target}`), el("span", {}, p.days ? `About ${p.days} days` : view.state)));
  }
  function ride(row, state, act) {
    const sending = state.upload?.id === row.id && !state.upload.error;
    const line = el("span", { class: "line", "aria-hidden": "true" }, el("u", { css: { width: row.stage * 25 + "%" } }),
      ...STOPS.map((_, i) => i === row.stage ? el("i", { class: row.problem ? "now stuck" : "now" }, icon(row.problem ? BANG : ICONS[i])) : el("i", { class: i < row.stage ? "ok" : "" })));
    return el("li", {}, el("button", { type: "button", class: "ride" + (row.problem ? " held" : ""), on: () => act.go("video", row.id) },
      el("span", { class: "who" }, face(row), el("span", {}, el("strong", {}, row.title), state.shown.length > 1 ? el("span", {}, nameOf(state, row)) : null)), line,
      el("span", { class: "say" }, sending ? `Sending your video, ${sentWords(state.upload)}` : doingWords(row) + (row.problem ? ". Tap to see what to do." : ""))));
  }
  const count = (n, kind, what, go, on) => el("button", { type: "button", class: kind + (n ? "" : " zero"), on }, el("b", {}, n.toLocaleString("en-US")), el("strong", {}, what), n ? el("small", {}, go) : null);

  function needs(state, act) {
    const works = state.works && mine(state, state.works.works), ready = state.works && mine(state, state.works.ready);
    const waiting = ready ? ready.length : state.shown.reduce((sum, p) => sum + p.ready_for_approval, 0), ideas = state.ideas.filter(i => state.can.has(i.profile_id) && !i.on_hold).length, stuck = works ? works.filter(row => row.problem) : [];
    const first = count(waiting, "first", `${waiting === 1 ? "video is" : "videos are"} ready for your approval`, "Watch and approve", () => act.go("ready"));
    if (ready?.length) first.append(el("span", { class: "fan", "aria-hidden": "true" }, ...ready.filter(row => row.photo).slice(0, 3).map(row => face(row))));
    return el("section", { class: "needs", "aria-label": "What needs you" }, first,
      count(ideas, "other", `${ideas === 1 ? "idea" : "ideas"} to approve`, "Open ideas", () => act.go("ideas")),
      // Unknown is never shown as zero.
      !works ? el("button", { type: "button", class: "other zero", on: act.reload }, el("b", {}, "?"), el("strong", {}, "Progress can't be loaded"), el("small", {}, "Try again"))
        : count(stuck.length, "other", stuck.length === 1 ? "video needs a look" : "videos need a look", "See why", () => stuck.length === 1 ? act.go("video", stuck[0].id) : document.getElementById("works")?.scrollIntoView({ behavior: "smooth" })));
  }
  function works(state, act) {
    const rows = state.works && inOrder(mine(state, state.works.works));
    return el("section", { "aria-labelledby": "works" }, el("div", { class: "head" }, el("h1", { id: "works" }, "In the works"), rows?.length ? el("span", { class: "fresh" }, `${plural(rows.length, "video")} on the way to you`) : null),
      !rows ? el("p", { class: "card", role: "status" }, "Progress can't be loaded right now. Tap Update to try again.")
        : !rows.length ? el("div", { class: "card quiet" }, el("h2", {}, "Nothing in the works"), el("p", {}, "Approve an idea and watch it move along here."), el("button", { type: "button", class: "solid", on: () => act.go("ideas") }, "Open ideas"))
        : el("div", { class: "works" }, el("div", { class: "stops", "aria-hidden": "true" }, el("span", {}), el("ol", {}, ...STOPS.map(stop => el("li", {}, stop)))), el("ol", {}, ...rows.map(row => ride(row, state, act)))));
  }
  const back = (act, to = "home") => el("button", { type: "button", class: "link", on: () => act.go(to) }, to === "ideas" ? "Back to ideas" : "Back to home");

  // The upload redraws only its own numbers, so a refresh of the page never interrupts it.
  function adder(row, state, act) {
    const up = state.upload, mine = up?.id === row.id ? up : null, busy = up && !up.error;
    if (mine && busy) return el("div", { class: "send", role: "status" }, el("strong", {}, "Sending your video"), el("span", { id: "sent" }, sentWords(up)), el("div", { class: "meter" }, el("u", { id: "meter", css: { width: up.part * 100 + "%" } })), el("span", {}, "Keep this page open until it's done."));
    const input = el("input", { type: "file", accept: "video/*,.mp4,.mov,.m4v,.webm", hidden: "" });
    input.addEventListener("change", () => input.files[0] && act.upload(row, input.files[0]));
    return el("div", { class: "send" }, mine ? el("p", { class: "bad", role: "alert" }, mine.error) : null, input,
      el("button", { type: "button", class: "solid", ...(busy ? { disabled: "" } : {}), on: () => input.click() }, mine ? "Choose the video again" : "Choose your video"),
      el("span", {}, busy ? "Another video is being sent. This one can go next." : "Pick one video. Studio cuts it, adds music and brings it back for your approval."));
  }
  // Finished posts can be watched as soon as each is made. The player is kept between redraws so it never restarts.
  const SAYS = { making: "Being made now", waiting: "Waiting its turn", failed: "Something went wrong" };
  function screen(row, state) {
    const posts = state.posts?.id === row.id ? state.posts.rows : [], on = posts.find(post => post.id === state.watch && post.video) || posts.find(post => post.video);
    if (!on) return [face(row, "medium"), null];
    if (state.player?.dataset.post !== on.id) {
      state.player = el("video", { controls: "", playsinline: "", preload: "metadata", src: `/api/outputs/${on.id}/preview`, "data-post": on.id, "aria-label": `${row.title}, ${on.name}` });
      const shown = state.player;
      // A slow connection says so, with how much has arrived, instead of looking broken.
      const wait = () => { const line = shown.parentNode?.querySelector(".slow"); if (!line || shown.paused || shown.error || shown.readyState > 2) { line?.setAttribute("hidden", ""); return; }
        const end = shown.buffered.length ? shown.buffered.end(shown.buffered.length - 1) : 0; line.textContent = `Loading your video${shown.duration && end ? `, ${Math.floor(end / shown.duration * 100)}% here` : ""}`; line.removeAttribute("hidden"); };
      for (const type of ["play", "waiting", "progress", "playing", "pause", "canplay", "error"]) shown.addEventListener(type, wait);
      shown.addEventListener("error", () => shown.parentNode?.querySelector(".nope")?.removeAttribute("hidden"));
    }
    return [el("div", { class: "face watch" }, state.player, el("p", { class: "slow", hidden: "", role: "status" }), el("p", { class: "nope", hidden: "", role: "alert" }, "This one won't play here. Check your connection, then tap it again in the list.")), on];
  }
  function postList(row, state, act, on) {
    if (state.posts?.id !== row.id || !state.posts.rows.length) return null;
    return el("section", { class: "posts", "aria-label": "Posts" }, el("h2", {}, "Watch what's finished"), el("ul", {}, ...state.posts.rows.map(post => el("li", {}, post.video
      ? el("button", { type: "button", "aria-pressed": String(post === on), on: () => act.watch(post.id) }, el("strong", {}, post.name), el("span", {}, post === on ? "Showing now" : "Watch"))
      : el("div", {}, el("strong", {}, post.name), el("span", {}, post.state === "made" ? "Made" : SAYS[post.state]))))));
  }
  function video(state, act) {
    const id = state.at, done = state.works?.ready.find(row => row.id === id), row = state.works?.works.find(item => item.id === id) || (done && { ...done, stage: 3 });
    if (!row) return [back(act), el("p", { class: "card" }, state.works ? "This one has moved on. It may be approved already." : "Progress can't be loaded right now.")];
    const fix = fixFor(row), words = i => i < row.stage || row.stage === 3 ? (i === 0 && row.photos ? `${plural(row.photos, "photo")} chosen` : i === 2 && row.posts ? `Made for ${plural(row.posts, "post")}` : DONE[i]) : i === row.stage ? doingWords(row) : "Not started", [frame, on] = screen(row, state);
    return [back(act), el("section", { class: "one" }, frame, el("div", {}, el("p", {}, [nameOf(state, row), row.number ? `number ${row.number}` : ""].filter(Boolean).join(", ")), el("h1", {}, row.title), on ? postList(row, state, act, on) : null,
      el("ol", { class: "steps" }, ...STOPS.map((stop, i) => { const ok = i < row.stage || row.stage === 3, now = i === row.stage && !ok;
        return el("li", { class: ok ? "ok" : now ? (row.problem ? "stuck" : "now") : "" }, el("i", {}, ok ? icon(ICONS[3]) : now ? icon(row.problem ? BANG : ICONS[i]) : null), el("div", {}, el("strong", {}, i === 0 && ["video_needed", "video_setup"].includes(row.doing) ? "Your video" : stop), el("span", {}, words(i)),
          now && fix?.[1] === "here" ? adder(row, state, act) : now && fix ? el("button", { type: "button", class: "solid", on: () => act.current(fix[1], row.profile_id, fix[1] === "ideas" ? row.id : "") }, fix[0]) : null,
          i === 3 && row.stage === 3 ? el("button", { type: "button", class: "solid", on: () => act.current("factory", row.profile_id) }, "Watch and approve") : null)); })),
      fix && fix[1] !== "here" ? el("p", { class: "aside" }, "This opens in the current Studio for now.") : null))];
  }
  function ready(state, act) {
    const rows = state.works ? mine(state, state.works.ready) : [];
    return [back(act), el("section", {}, el("h1", {}, "Ready for your approval"), !state.works ? el("p", { class: "card" }, "This can't be loaded right now.") : !rows.length ? el("p", { class: "card" }, "Nothing is waiting for you.")
      : el("p", { class: "aside" }, "Tap one to watch and approve it. It opens in the current Studio for now."),
      el("div", { class: "shelf" }, ...rows.map(row => el("button", { type: "button", on: () => act.current("factory", row.profile_id) }, face(row, "medium"), el("strong", {}, row.title), el("span", {}, [nameOf(state, row), plural(row.posts, "post")].filter(Boolean).join(", "))))))];
  }
  return { needs, works, video, ready, smallJar, back };
}
