import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { scanDashboardOutputs } from "./home-dashboard-delta-scan.mjs";
import { ownerVersionSelect } from "./home-dashboard-source.mjs";

// #5098: with ownerVersionPart the Home narrow scan reads link versions, not the
// ownership embed. Results must equal a plain full read after any change on any
// link of the output -> content item -> request -> idea chain.
const P = "11111111-1111-4111-8111-111111111111";
const EMBED = "content_items!fk(content_title,production_requests!fk(job_step,idea_candidates!fk(production_mode)))";
const SELECT = "airtable_record_id,content_profile_id,output_title,content_item_id," + EMBED;
const OWNER = "content_item_id," + EMBED;
const OWNER_V = "studio_owner_versions:content_items!fk(studio_row_version,production_requests!fk(studio_row_version,idea_candidates!fk(studio_row_version)))";
const oid = (n) => "recOUT" + String(n).padStart(11, "0");

function topLevel(select) {
  let d = 0, f = "", out = [];
  for (const ch of select + ",") { if (ch === "," && d === 0) { out.push(f); f = ""; } else { f += ch; if (ch === "(") d++; if (ch === ")") d--; } }
  return out.filter(Boolean);
}
function world() {
  const ideas = new Map([["i1", { v: 1, production_mode: "agent" }], ["i2", { v: 1, production_mode: "agent" }]]);
  const reqs = new Map([["r1", { v: 1, job_step: "render", idea: "i1" }], ["r2", { v: 1, job_step: "done", idea: "i2" }]]);
  const items = new Map([["c1", { v: 1, content_title: "One", req: "r1" }], ["c2", { v: 1, content_title: "Two", req: "r2" }], ["c3", { v: 1, content_title: "Three", req: "r1" }]]);
  const outs = new Map([1, 2, 3, 4].map((n) => [oid(n), { v: 10 + n, output_title: "Out " + n, content_item_id: n === 4 ? null : "c" + (n === 2 ? 2 : n === 3 ? 3 : 1) }]));
  const log = [];
  const embed = (cid) => { const c = items.get(cid); if (!c) return null; const r = reqs.get(c.req), i = ideas.get(r.idea);
    return { content_title: c.content_title, production_requests: { job_step: r.job_step, idea_candidates: { production_mode: i.production_mode } } }; };
  const vembed = (cid) => { const c = items.get(cid); if (!c) return null; const r = reqs.get(c.req), i = ideas.get(r.idea);
    return { studio_row_version: c.v, production_requests: { studio_row_version: r.v, idea_candidates: { studio_row_version: i.v } } }; };
  const get = async (path) => {
    const q = new URLSearchParams(path.split("?")[1]); const sel = q.get("select"); const ids = q.get("airtable_record_id");
    log.push({ sel, ids });
    let rows = [...outs.entries()].sort(([a], [b]) => a.localeCompare(b));
    if (ids) { const want = new Set(ids.slice(4, -1).split(",")); rows = rows.filter(([id]) => want.has(id)); }
    return rows.map(([id, o]) => {
      const row = {};
      for (const f of topLevel(sel)) {
        if (f === "airtable_record_id") row[f] = id;
        else if (f === "content_profile_id") row[f] = P;
        else if (f === "studio_row_version") row[f] = o.v;
        else if (f === "output_title" || f === "content_item_id") row[f] = o[f];
        else if (f.startsWith("studio_owner_versions:")) row.studio_owner_versions = vembed(o.content_item_id);
        else if (f.startsWith("content_items!")) row.content_items = embed(o.content_item_id);
        else throw new Error("unexpected field " + f);
      }
      return row;
    });
  };
  return { ideas, reqs, items, outs, log, get };
}
const memCache = () => { const m = new Map(); return { load: async (k) => m.has(k) ? JSON.parse(m.get(k)) : null, save: async (k, v) => { m.set(k, JSON.stringify(v)); return true; } }; };
const base = "platform_outputs?content_profile_id=eq." + P;
const scanWith = (w, cache, extra = {}) => scanDashboardOutputs({ get: w.get, scan: (get, path) => get(path), basePath: base, select: SELECT, ownerPart: OWNER, ownerVersionPart: OWNER_V, profileUuid: P, cache, ...extra });
const plain = (w) => scanDashboardOutputs({ get: w.get, scan: (get, path) => get(path), basePath: base, select: SELECT, ownerPart: OWNER, profileUuid: P, cache: null }).then((r) => r.rows);
const refetched = (w) => w.log.filter((l) => l.ids).map((l) => l.ids);

test("version-only narrow scan equals a plain full read after a change on every link", async () => {
  const w = world(); const cache = memCache();
  const first = await scanWith(w, cache);
  assert.equal(first.mode, "full_refresh"); assert.equal(first.witnessComplete, true);
  assert.deepEqual(first.rows, await plain(w));
  assert.ok(first.rows.every((r) => !("studio_owner_versions" in r) && !("studio_row_version" in r)));

  w.log.length = 0;
  const same = await scanWith(w, cache);
  assert.equal(same.mode, "delta"); assert.equal(same.fetched, 0); assert.equal(same.witnessComplete, true);
  assert.deepEqual(same.rows, await plain(w));
  const narrowSel = w.log[0].sel;
  assert.doesNotMatch(narrowSel, /content_title|job_step|production_mode|output_title/, "narrow carries versions only");

  const step = async (mutate, expectIds) => {
    mutate(); w.log.length = 0;
    const r = await scanWith(w, cache);
    assert.equal(r.mode, "delta");
    assert.deepEqual(refetched(w), expectIds.length ? ["in.(" + expectIds.join(",") + ")"] : []);
    assert.deepEqual(r.rows, await plain(w));
  };
  // idea i1 feeds r1 -> c1 (outputs 1) and c3 (output 3)
  await step(() => { w.ideas.set("i1", { v: 2, production_mode: "legacy" }); }, [oid(1), oid(3)]);
  await step(() => { w.reqs.set("r2", { ...w.reqs.get("r2"), v: 2, job_step: "blocked" }); }, [oid(2)]);
  await step(() => { w.items.set("c3", { ...w.items.get("c3"), v: 2, content_title: "Three!" }); }, [oid(3)]);
  await step(() => { w.outs.set(oid(4), { ...w.outs.get(oid(4)), v: 99, output_title: "Changed" }); }, [oid(4)]);
  await step(() => { w.outs.set(oid(4), { ...w.outs.get(oid(4)), v: 100, content_item_id: "c2" }); }, [oid(4)]);
  await step(() => {}, []);
});

test("a cache written without owner versions is not reused; invalid parts are rejected", async () => {
  const w = world(); const cache = memCache();
  await scanDashboardOutputs({ get: w.get, scan: (get, path) => get(path), basePath: base, select: SELECT, ownerPart: OWNER, profileUuid: P, cache });
  const r = await scanWith(w, cache);
  assert.equal(r.mode, "full_refresh", "select key differs -> full refresh");
  await assert.rejects(scanWith(w, cache, { ownerPart: "" }), /Invalid owner version part/);
  await assert.rejects(scanWith(w, cache, { ownerVersionPart: OWNER_V + ",x:content_items!fk(id)" }), /Invalid owner version part/);
});

test("Home passes the version embed only with the typed owner chain, and the migration adds both markers", () => {
  const src = readFileSync(new URL("./home-dashboard-source.mjs", import.meta.url), "utf8");
  assert.equal((src.match(/ownerVersionPart:selectedOutputFields===outputSelect\?'':ownerVersionSelect/g) || []).length, 2);
  assert.match(ownerVersionSelect, /^studio_owner_versions:content_items!platform_outputs_content_item_id_fkey\(studio_row_version,production_requests!content_items_production_request_id_fkey\(studio_row_version,idea_candidates!production_requests_idea_candidate_id_fkey\(studio_row_version\)\)\)$/);
  const sql = readFileSync(new URL("./migrations/20261221_owner_row_versions_5098.sql", import.meta.url), "utf8");
  for (const t of ["content_items", "idea_candidates"]) {
    assert.match(sql, new RegExp("function public\\.studio_row_version\\(public\\." + t + "\\)"));
    assert.match(sql, new RegExp("grant execute on function public\\.studio_row_version\\(public\\." + t + "\\) to service_role;"));
    assert.match(sql, new RegExp("revoke all on function public\\.studio_row_version\\(public\\." + t + "\\) from public, anon, authenticated;"));
  }
});
