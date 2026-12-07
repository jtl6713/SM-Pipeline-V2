import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const ui=read("./assets/app-item4-1008.js");
const html=read("./index.html");
const worker=read("../studio-api/worker-functions-03.mjs");
const requests=read("../studio-api/worker-functions-02.mjs");
const between=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x+1);assert.ok(x>=0&&y>x);return s.slice(x,y);};
test("ordinary Production polls only the authoritative manual request list",()=>{
  const route=between(ui,"async function refreshProductionPage(","async function loadContent(");
  assert.match(route,/await loadProductionRequests\(\{ silent \}\)/);
  assert.doesNotMatch(route,/refreshProductionContent|\/api\/content/);
  const list=between(ui,"async function loadProductionRequests(","function productionPageActive(");
  assert.match(list,/result\?\.production_mode_scope !== "manual"/);
  assert.match(list,/record\.production_mode === "manual" && record\.production_source === "idea"/);
});
test("stale client feed cannot retrieve automatic work; operational scope has separate cache",()=>{
  const route=between(worker,"export async function listContent(","/*__STUDIO_WORKER_END:listContent__*/");
  const gate=route.indexOf('url.searchParams.get("scope") !== "operations"');
  assert.ok(gate>=0 && gate<route.indexOf("studioReadCoalesce"));
  assert.match(route,/records: \[\], production_mode_scope: "manual_requests_only"/);
  assert.match(route,/content-operations:/);
  assert.match(route,/homeOutputInProduction\(mapped\)/);
  const manual=between(requests,"export async function listProductionRequests(","/*__STUDIO_WORKER_END:listProductionRequests__*/");
  assert.match(manual,/if \(!productionModeRoutingEnabled\(env\)\)\s*\{\s*throw new HttpError\(503/);
});
test("operational work is outside the Production page and has no editor entry",()=>{
  const production=between(html,'id="promotedContentPanel"','<section id="page-outputs"');
  assert.doesNotMatch(production,/id="contentList"/);
  const operations=between(html,'id="pipelineProductionDiagnostics"','id="pipelineContentListPanel"');
  assert.match(operations,/id="contentList"/);
  const table=between(ui,"function renderContentItemsTable(","async function loadIdeas(");
  assert.match(table,/data-content-pipeline/);
  assert.doesNotMatch(table,/data-content-request|populateProductionRequestForm|loadItem4Workspace/);
  const refresh=between(ui,"async function refreshProductionContent(","async function refreshProductionPage(");
  assert.match(refresh,/\/api\/content\?scope=operations&limit=100/);
  assert.match(refresh,/studioPage !== "outputs"/);
});
