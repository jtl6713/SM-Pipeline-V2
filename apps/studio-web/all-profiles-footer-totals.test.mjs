import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("./assets/all-profiles-overview-1007.js", import.meta.url), "utf8");
const platforms = ["Facebook", "Instagram", "TikTok", "YouTube"];

function overviewRow(index, city, { ideas, production, approval, manual, failed, missingDate = 0 }) {
  const zeroPlatforms = () => Object.fromEntries(platforms.map((name) => [name, 0]));
  return {
    id: "rec" + String(index + 1).repeat(14),
    city_label: city,
    name: city,
    scheduled: zeroPlatforms(),
    ready_by_platform: zeroPlatforms(),
    approved_future_by_platform: zeroPlatforms(),
    awaiting_final_by_platform: zeroPlatforms(),
    pipeline_by_platform: zeroPlatforms(),
    approved_calendar_slots: Object.fromEntries(platforms.map((name) => [name, []])),
    manual, failed, approval, production, ideas,
    approved_unpublished: 0,
    overdue_unpublished: 0,
    approved_future: 0,
    approved_past_due: 0,
    approved_missing_date: missingDate,
    pipeline_total: ideas + production + approval,
  };
}

function renderFromCachedRows(rows, counts = rows.map(r=>r.production)) {
  const host = {
    innerHTML: "",
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
  };
  const data = JSON.stringify({ rows, at: Date.now(), summaryVersion: 1 });
  const storage = {
    getItem: (key) => key === "studio.allProfilesOverview.v8" ? data : null,
    setItem: () => {},
    removeItem: () => {},
  };
  const document = {
    hidden: false,
    getElementById: (id) => id === "allProfilesOverview" ? host
      : id === "page-dashboard" ? { classList: { contains: () => false } } : null,
    addEventListener: () => {},
  };
  const inventory = counts === null ? undefined : {
    generation: "test-generation", observedAt: Date.now(), profiles: rows.map(r=>({id:r.id,name:r.name})),
    records: rows.flatMap((r,i)=>Array.from({length:counts[i]},(_,n)=>({id:r.id+"-"+n,profileId:r.id,entity:"output"}))),
  };
  const window = {
    StudioHomeProductionSnapshot: inventory,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
  };
  vm.runInNewContext(source, {
    document, window, localStorage: storage, sessionStorage: storage,
    fetch: async () => ({ ok: true, json: async () => ({ status: "idle" }) }),
  });
  return host.innerHTML;
}

function totalsForSection(html, section) {
  const start = html.indexOf(`aria-label="${section}"`);
  assert.ok(start >= 0, `Missing ${section} section`);
  const sectionMarkup = html.slice(start, html.indexOf("</section>", start));
  const match = sectionMarkup.match(/<tr class="all-profiles-total">([\s\S]*?)<\/tr>/);
  assert.ok(match, `Missing ${section} total row`);
  return {
    values: [...match[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)]
      .map((cell) => cell[1].replace(/<[^>]+>/g, "").trim()),
    markup: match[1],
  };
}

const html = renderFromCachedRows([
  overviewRow(0, "Chicago", { ideas: 5, production: 3, approval: 36, manual: 2, failed: 1, missingDate: 1 }),
  overviewRow(1, "Los Angeles", { ideas: 2, production: 3, approval: 3, manual: 1, failed: 0 }),
  overviewRow(2, "Miami", { ideas: 0, production: 8, approval: 19, manual: 0, failed: 0 }),
  overviewRow(3, "New York", { ideas: 1, production: 28, approval: 70, manual: 3, failed: 4 }),
]);

test("production footer sums the four city rows instead of rendering zero", () => {
  const footer = totalsForSection(html, "Production pipeline");
  assert.deepEqual(footer.values, ["8", "42", "128", "178"]);
  assert.equal((footer.markup.match(/<button\b/g) || []).length, 1, "Only the unfinished production total is clickable");
  assert.match(footer.markup, /data-overview-profile="" data-overview-action="production"/);
});

test("issues footer preserves totals and provides the all-profile owner action link", () => {
  const footer = totalsForSection(html, "Issues requiring attention");
  assert.deepEqual(footer.values, ["0", "1", "6", "5", "12", "—", "—"], "Total stays the sum of the four issue columns; parked counts are separate");
  assert.equal((footer.markup.match(/<button\b/g) || []).length, 1, "Only owner-action total is clickable");
});

test("owner incident: Chicago four, Los Angeles two, all six; empty cities are not links", () => {
  const markup = renderFromCachedRows([
    overviewRow(0, "Chicago", {ideas:9,production:4,approval:0,manual:0,failed:0}),
    overviewRow(1, "Los Angeles", {ideas:11,production:2,approval:0,manual:0,failed:0}),
    overviewRow(2, "Miami", {ideas:12,production:0,approval:0,manual:0,failed:0}),
    overviewRow(3, "New York", {ideas:11,production:0,approval:0,manual:0,failed:0}),
  ]);
  const links=[...markup.matchAll(/data-overview-profile="([^"]*)" data-overview-action="production"[^>]*>(\d+)<\/button>/g)].map(m=>[m[1],Number(m[2])]);
  assert.deepEqual(links,[["rec"+"1".repeat(14),4],["rec"+"2".repeat(14),2],["",6]]);
  assert.match(source,/window\.StudioOpenHomeProductionInventory\(profileId, displayedCount, renderedProductionSnapshot\)/);
});

test("production counts derive exclusively from drilldown members, not independently refreshed table values",()=>{
 const rows=[
  overviewRow(0,"Chicago",{ideas:10,production:5,approval:0,manual:0,failed:0}),
  overviewRow(1,"Los Angeles",{ideas:11,production:2,approval:0,manual:0,failed:0}),
  overviewRow(2,"Miami",{ideas:12,production:4,approval:0,manual:0,failed:0}),
  overviewRow(3,"New York",{ideas:11,production:0,approval:0,manual:0,failed:0}),
 ];
 const markup=renderFromCachedRows(rows,[6,2,5,0]);
 const links=[...markup.matchAll(/data-overview-profile="([^"]*)" data-overview-action="production"[^>]*>(\d+)<\/button>/g)].map(m=>[m[1],Number(m[2])]);
 assert.deepEqual(links,[[rows[0].id,6],[rows[1].id,2],[rows[2].id,5],["",13]]);
 assert.deepEqual(totalsForSection(markup,"Production pipeline").values,["44","13","0","57"]);
 const unavailable=renderFromCachedRows(rows,null);
 assert.deepEqual(totalsForSection(unavailable,"Production pipeline").values,["44","—","0","—"]);
 assert.doesNotMatch(unavailable,/data-overview-action="production"/);
});

test("cached all-zero NYC approved inventory is unknown, never a false zero or complete total",()=>{
  const rows=[
    overviewRow(0,"Chicago",{ideas:0,production:0,approval:0,manual:0,failed:0}),
    overviewRow(1,"Los Angeles",{ideas:0,production:0,approval:0,manual:0,failed:0}),
    overviewRow(2,"Miami",{ideas:0,production:0,approval:0,manual:0,failed:0}),
    overviewRow(3,"New York",{ideas:0,production:0,approval:0,manual:0,failed:0}),
  ];
  for(const row of rows.slice(0,3))row.ready_by_platform.Facebook=1;
  const markup=renderFromCachedRows(rows);
  const section=markup.slice(markup.indexOf('aria-label="Scheduled content"'),markup.indexOf('</section>',markup.indexOf('aria-label="Scheduled content"')));
  const nyc=section.match(/<tr[^>]*><th scope="row">New York<\/th>([\s\S]*?)<\/tr>/)?.[1];
  assert.ok(nyc);
  assert.equal((nyc.match(/—/g)||[]).length,5);
  assert.deepEqual(totalsForSection(markup,"Scheduled content").values,["—","—","—","—","—"]);
  assert.match(markup,/Inventory unverified for New York; — means unknown, not zero/);
});
