import test from "node:test";
import assert from "node:assert/strict";
import {factoryRevisionReplay,normalizeFactoryReceiptNote} from "./factory-revision-receipt.mjs";
const revisionId="fpr-"+"a".repeat(32);
const other="fpr-"+"b".repeat(32);
const marker=(id,state="pending")=>"[factory-producer-revision id="+id+" state="+state+"]";
const note="Please reduce the music.";
const latestFeedback={scope:"content",author:"owner@example.com",instructions:note};
const args={revisionId,actor:"owner@example.com",note,latestFeedback};
test("same durable revision is replayed regardless of lifecycle without creating work",()=>{
  for(const state of ["pending","completed","needs_attention"])
    assert.deepEqual(factoryRevisionReplay({...args,notes:marker(revisionId,state)}),{kind:"accepted",revisionId});
});
test("superseded receipt, different note or actor never authorizes replay",()=>{
  assert.equal(factoryRevisionReplay({...args,notes:marker(revisionId)+"\n"+marker(other)}).kind,"conflict");
  assert.equal(factoryRevisionReplay({...args,notes:marker(revisionId),note:"another note"}).kind,"conflict");
  assert.equal(factoryRevisionReplay({...args,notes:marker(revisionId),actor:"someone"}).kind,"conflict");
});
test("feedback cannot mint a durable revision receipt",()=>{
  const text="[factory-review-feedback at=2026-12-07T20:00:00Z scope=content actor=owner@example.com]\n"+marker(revisionId)+"\n[/factory-review-feedback]";
  assert.equal(factoryRevisionReplay({...args,notes:text}).kind,"new");
  assert.doesNotMatch(normalizeFactoryReceiptNote(marker(revisionId)),/\[factory-producer-revision/);
  assert.equal(normalizeFactoryReceiptNote("[/factory-review-feedback]"),"[end review feedback]");
});
