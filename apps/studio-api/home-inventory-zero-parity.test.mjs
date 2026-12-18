import test from "node:test";
import assert from "node:assert/strict";
import {auditHomeInventoryZeros} from "./home-inventory-zero-parity.mjs";
const zero={id:"recgtK8Z7eNADNtVy",name:"New York",approved_unpublished:0,ready_by_platform:{Facebook:0,Instagram:0,TikTok:0,YouTube:0}};
const uuid="63c2e81b-0cd1-423d-a033-11366e69bdee";
test("all-zero NYC with approved witness is investigated",async()=>{
  const result=await auditHomeInventoryZeros([zero],async path=>path.startsWith("content_profiles?")?[{id:uuid}]:[{airtable_record_id:"recWitness0000001",platform:"Instagram"}]);
  assert.equal(result.status,"suspected_mismatch");
  assert.equal(result.findings[0].signature,"QA-HOME-PROFILE-ZERO");
  assert.equal(result.findings[0].profile_id,zero.id);
});
test("verified genuinely empty profile is allowed",async()=>{
  const result=await auditHomeInventoryZeros([zero],async path=>path.startsWith("content_profiles?")?[{id:uuid}]:[]);
  assert.equal(result.status,"no_zero_witness");
  assert.deepEqual(result.findings,[]);
});
test("failed or malformed witness never certifies zero",async()=>{
  await assert.rejects(auditHomeInventoryZeros([zero],async path=>path.startsWith("content_profiles?")?[{id:uuid}]:{}),/incomplete/);
  await assert.rejects(auditHomeInventoryZeros([zero],async()=>[]),/resolution incomplete/);
});
test("nonzero profiles incur no additional source probe",async()=>{
  const result=await auditHomeInventoryZeros([{...zero,approved_unpublished:1}],async()=>{throw Error("unexpected query")});
  assert.equal(result.status,"no_zero_witness");
});
