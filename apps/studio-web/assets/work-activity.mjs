// The first render has no free-memory threshold. Only parallel slots have floors.
// This estimate describes memory alone. Physical admission remains renderer-owned.
const floors = [8, 10];
export function memoryReading(bytes) {
  if (!Number.isSafeInteger(bytes) || bytes < 0) return null;
  const gib = bytes / 1024 ** 3;
  return {gib, supported:1 + floors.filter(floor => gib >= floor).length};
}

function memoryChart(root, history, bucket) {
  const current = history.at(-1).ram;
  const chart = root.querySelector(".wa-memory");
  chart.querySelector("b").textContent = current
    ? (Math.floor(current.gib * 100) / 100).toFixed(2) + " GiB" : "Unavailable";
  const n = current?.supported;
  chart.querySelector(".wa-budget").textContent = current
    ? "RAM limit allows " + n + (n === 1 ? " render" : " renders") +
      (n < 3 ? " · " + (Math.ceil((floors[n-1]-current.gib)*100)/100).toFixed(2) + " GiB to next level" : "")
    : "Waiting for host memory data";
  // Keep thresholds legible even on hosts with very large amounts of free RAM.
  const top = Math.max(12, ...history.map(row=>Math.ceil(row.ram?.gib || 0)));
  const y = value => 100 - 100 * (value <= 10 ? value/12 : (10 + 2*(value-10)/(top-10))/12);
  const plot = chart.querySelector(".wa-plot");
  chart.querySelector(".wa-scale").textContent = top > 12 ? "Scale compressed above 10 GiB" : "";
  chart.querySelectorAll(".wa-level").forEach((line,i)=>{
    line.classList.toggle("met",n >= i+2);
  });
  let previous, path = "";
  const dots = [];
  for (const row of history) {
    if (!row.ram) continue;
    const x = (19 + row.bucket - bucket) * 100 / 19, height = y(row.ram.gib);
    path += (previous === row.bucket-1 ? "L" : "M") + x + " " + height;
    previous = row.bucket;
    const dot = document.createElement("i");
    dot.style.left = x+"%";
    dot.style.top = height+"%";
    dot.className = row.bucket===bucket ? "current" : "";
    dot.title = new Date(row.bucket*15000).toLocaleTimeString()+" · "+row.ram.gib.toFixed(2)+" GiB available";
    dots.push(dot);
  }
  plot.querySelector("path").setAttribute("d",path);
  plot.querySelector(".wa-points").replaceChildren(...dots);
}

// This panel is mounted only after the Studio session grants tenant_admin.
const number = n => Number.isSafeInteger(n) && n >= 0 ? n : "—";
const lanes = [
  ["render", "Remotion", "Rendering", "Render queue", "Available slots"],
  ["runner", "Runner", "Running", "Job queue", "Paused jobs"]
];

function laneMarkup([key,title,active,queued,last]) {
  return `<section class="wa-lane wa-${key}" aria-label="${title}">
    <div class="wa-dial">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="44"/><circle cx="50" cy="50" r="44" pathLength="100" stroke-dasharray="0 100"/>
      </svg>
      <div><b data-active>—</b><small>${active}</small></div>
    </div>
    <div class="wa-data"><div class="wa-title">${title}</div>
      <div class="wa-counts"><div><b data-queue>—</b>${queued}</div><div><b data-last>—</b>${last}</div></div>
      <div class="wa-note"></div>
    </div>
  </section>`;
}

export function mountActivity(root) {
  root.innerHTML = `<div class="wa-head">
    <div><div class="wa-kicker">SYSTEM METRICS</div><h3>Work in progress</h3></div>
    <button type="button">Pause live updates</button>
  </div>
  <div class="wa-status" role="status">Connecting…</div>
  <div class="wa-grid">${lanes.map(laneMarkup).join("")}</div>
  <div class="wa-foot">
    <section class="wa-memory" aria-label="Available memory and thresholds for concurrent rendering">
      <div class="wa-caption"><strong>Available memory <b>—</b></strong><span class="wa-budget"></span></div>
      <div class="wa-plot">
        ${floors.map((floor,i)=>`<div class="wa-level" style="top:${100-floor*100/12}%"><span>${floor} GiB · ${i+2} renders</span></div>`).join("")}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path vector-effect="non-scaling-stroke"/></svg>
        <div class="wa-points"></div>
      </div>
      <div class="wa-time"><span>5 min ago</span><span>Now</span></div>
      <div class="wa-note">No RAM minimum for the first render. CPU, disk and reservations can reduce available slots. <span class="wa-scale"></span></div>
    </section>
    <div class="wa-caption"><strong>Queue history</strong><span>Last 5 min · 15s intervals</span></div>
    ${lanes.map(([key,label])=>`<div class="wa-row wa-${key}"><span>${label}</span><div class="wa-bars"></div></div>`).join("")}
    <div class="wa-meta">Local queues only. Runner jobs can also use Remotion. Counts may overlap.</div>
  </div>`;
  const status = root.querySelector(".wa-status"), button = root.querySelector("button");
  const history = [];
  let visible = false, paused = false, connection, timer, watchdog, failures = 0;
  function state(kind, message) {
    root.dataset.state = kind;
    status.textContent = message;
  }
  function draw(data) {
    const render = data.render, runner = data.runner;
    const now = Date.now();
    const bucket = Math.floor(now/15000);
    if (history.at(-1)?.bucket === bucket) history.pop();
    history.push({bucket, ram:memoryReading(runner?.availableBytes), render:render?.queued, runner:runner?.queued});
    while (history[0].bucket < bucket-19) history.shift();
    memoryChart(root,history,bucket);
    const peak = Math.max(1,...history.flatMap(p=>[p.render||0,p.runner||0]));
    for (const [key] of lanes) {
      const lane = root.querySelector(".wa-lane.wa-"+key);
      const v = data[key], rendering = key === "render";
      const label = (selector,value) => { lane.querySelector(selector).textContent = value; };
      label("[data-active]",number(v?.active));
      label("[data-queue]",number(v?.queued));
      label("[data-last]",number(rendering ? v?.free : v?.paused));
      const total = rendering ? v?.max : v?.active + v?.queued + v?.paused;
      const known = v?.active != null && total > 0 && (rendering || (v?.queued != null && v?.paused != null));
      const used = known ? Math.min(100,100*v.active/total) : 0;
      lane.querySelector("circle:last-child").setAttribute("stroke-dasharray",used+" 100");
      const note = !v ? "Source unavailable" : rendering
        ? [number(v.max)+" configured slots",v.closed ? "New renders blocked" : ""]
        : [number(v.ready)+" ready in queue",number(v.groups)+" photo groups",number(v.heavy)+"/"+number(v.limit)+" heavy slots",v.held ? "Admission paused" : ""];
      label(".wa-note",Array.isArray(note) ? note.filter(Boolean).join(" · ") : note);
      lane.querySelector(".wa-dial").title = rendering ? "Active renders / configured slots" : "Running share of local jobs, including queued and paused";
      const bars = root.querySelector(".wa-row.wa-"+key+" .wa-bars");
      bars.replaceChildren(...Array.from({length:20},(_,i)=>{
        const bar = document.createElement("i"), t = bucket-19+i;
        const n = history.find(row=>row.bucket===t)?.[key];
        if (n != null) {
          bar.style.height = Math.max(3,100*n/peak)+"%";
          bar.dataset.sample = n ? "positive" : "zero";
          bar.title = new Date(t*15000).toLocaleTimeString()+" · "+n+" queued";
        }
        return bar;
      }));
    }
    const complete = render?.active != null && runner?.active != null && render.queued != null && runner.queued != null;
    state(complete?"live":"partial",(complete?"Live":"Partial data")+" · Updated "+new Date(data.at).toLocaleTimeString());
  }
  function stop() {
    clearTimeout(timer);
    clearTimeout(watchdog);
    connection?.abort();
    connection = null;
  }
  const enabled = () => visible && !paused && !document.hidden && !root.hidden;
  async function connect() {
    if (!enabled() || connection) return;
    const current = connection = new AbortController();
    const arm = () => {
      clearTimeout(watchdog);
      watchdog = setTimeout(()=>current.abort(),26000);
    };
    let delay = 15000, received = 0;
    try {
      arm();
      const response = await fetch("/api/admin/qa/activity", {
        credentials:"same-origin", cache:"no-store", signal:current.signal
      });
      if (connection !== current) return;
      if ([401,403].includes(response.status)) {
        root.hidden = true;
        state("stale","Administrator access required");
        stop();
        return;
      }
      if (!response.ok || !response.headers.get("content-type")?.includes("application/x-ndjson")) throw Error();
      const lines = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      while (connection === current) {
        const {done,value} = await lines.read();
        if (connection !== current) return;
        if (done) break;
        buffer += value;
        const records = buffer.split("\n");
        buffer = records.pop();
        for (const line of records) {
          const sample = JSON.parse(line);
          if (!Number.isFinite(sample.at) || (!sample.render && !sample.runner)) throw Error();
          draw(sample);
          received++;
          failures = 0;
          arm();
        }
      }
      if (received !== 12) throw Error();
    } catch {
      if (connection !== current) return;
      current.abort();
      delay = Math.min(120000,15000*2**Math.min(3,failures++));
      state("stale","Updates interrupted · Values may be stale · Retrying in "+delay/1000+"s");
    } finally {
      if (connection === current) {
        connection = null;
        clearTimeout(watchdog);
        if (enabled()) timer = setTimeout(connect,delay);
      }
    }
  }
  function sync() {
    if (!enabled()) {
      stop();
      state("stale",paused ? "Paused · Showing last observation" : "Updates stopped");
    } else if (!connection) {
      clearTimeout(timer);
      state("waiting","Connecting…");
      connect();
    }
  }
  button.onclick = () => {
    paused = !paused;
    button.textContent = paused ? "Resume live updates" : "Pause live updates";
    sync();
  };
  const observer = new IntersectionObserver(entries=>{
    visible = entries.at(-1).isIntersecting;
    sync();
  });
  observer.observe(root);
  new MutationObserver(sync).observe(root,{attributes:true,attributeFilter:["hidden"]});
  document.addEventListener("visibilitychange",sync);
  window.addEventListener("pagehide",stop);
  window.addEventListener("pageshow",sync);
}
if (typeof document !== "undefined") document.querySelectorAll("[data-work-activity]").forEach(mountActivity);
