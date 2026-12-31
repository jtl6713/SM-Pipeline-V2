import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const sql=readFileSync(new URL("../sql/efficiency-6091-media-assets-shadow.sql",import.meta.url),"utf8");
const manifest=JSON.parse(readFileSync(new URL("../manifests/efficiency-6091-intake-candidates.json",import.meta.url)));
test("shadow allowlist and prefilter exactly match 29 candidate IDs, not survivors",()=>{
 const ids=manifest.groups.flatMap(g=>g.ids.filter(id=>id!==g.survivor)).sort();
 const seed=sql.match(/INSERT INTO efficiency_6091_shadow.candidate_only\(file_id\) VALUES([\s\S]*?);/)[1];
 const actual=[...seed.matchAll(/\('([A-Za-z0-9_-]+)'\)/g)].map(x=>x[1]).sort();
 const filter=sql.match(/projection !~ '([^']+)'/)[1].split("|").sort();
 assert.equal(ids.length,29);assert.deepEqual(actual,ids);assert.deepEqual(filter,ids);
 assert.ok(!/SECURITY DEFINER|GRANT\s+ALL|DELETE FROM|TRUNCATE|DROP TABLE/i.test(sql));
});
