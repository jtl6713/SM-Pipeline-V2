import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {secureProductionIdSuffix} from "./secure-production-id.mjs";

test("secure production identifiers preserve the fixed base-36 suffix", () => {
  for (const length of [5,6,14]) {
    for (let i=0;i<32;i++) {
      const value=secureProductionIdSuffix(length);
      assert.equal(value.length,length);
      assert.match(value,/^[0-9a-z]+$/);
    }
  }
  for (const bad of [0,-1,1.5,65]) assert.throws(()=>secureProductionIdSuffix(bad),RangeError);
});

test("request and output ID generation uses Web Crypto and retains existing format", () => {
  const helper=readFileSync(new URL("./secure-production-id.mjs",import.meta.url),"utf8");
  assert.match(helper,/crypto\.getRandomValues\(bytes\)/);
  for (const [file,fn,prefix] of [
    ["worker-functions-02.mjs","makeProductionRequestId","PR"],
    ["worker-functions-01.mjs","makeProductionRequestOutputId","PRO"],
  ]) {
    const source=readFileSync(new URL("./"+file,import.meta.url),"utf8");
    const start=source.indexOf("export function "+fn+"()");
    const end=source.indexOf("/*__STUDIO_WORKER_END:"+fn+"__*/",start);
    assert.ok(start>=0&&end>start);
    const body=source.slice(start,end);
    assert.match(body,/secureProductionIdSuffix\(6\)\.toUpperCase\(\)/);
    assert.ok(!body.includes("Math.random"));
    assert.ok(body.includes("return `"+prefix+"-${stamp}-${random}`;"));
  }
});
