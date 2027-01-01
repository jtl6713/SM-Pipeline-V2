import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const load=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const m=JSON.parse(load("../manifests/efficiency-6091-writer-projections.json"));
const ids=JSON.parse(load("../manifests/efficiency-6091-intake-candidates.json")).groups.flatMap(g=>g.ids.filter(x=>x!==g.survivor)).sort();
const stages=[2,3,4,5].map(i=>load("../sql/efficiency-6091-writer-shadow-stage-"+i+".sql"));
test("exact 23 remaining writer triggers, four bounded transactions, pure positive evidence",()=>{
 const expected=m.relations.filter(x=>x.scope!=="media_assets");
 const actual=stages.flatMap(s=>[...s.matchAll(/CREATE TRIGGER efficiency_6091_writer_shadow AFTER INSERT OR UPDATE OF ([^\n]+)\nON public\."([a-z0-9_]+)"/g)].map(x=>({scope:x[2],columns:x[1].split(",").map(v=>v.replaceAll('"',""))})));
 assert.equal(actual.length,23);
 for(const r of expected)assert.deepEqual(actual.find(x=>x.scope===r.scope)?.columns,[...new Set([...r.primaryKey,...r.columns])]);
 for(const s of stages){
  assert.ok(s.includes("SET LOCAL lock_timeout='100ms'"));
  assert.ok(!/SECURITY DEFINER|DELETE FROM|TRUNCATE|DROP TABLE|UPDATE public\./i.test(s));
  assert.ok([...s.matchAll(/projection !~ '([^']+)'/g)].every(x=>JSON.stringify(x[1].split("|").sort())===JSON.stringify(ids)));
 }
 assert.ok(stages.every(s=>(s.match(/CREATE TRIGGER efficiency_6091_writer_shadow/g)||[]).length<=6));
});
