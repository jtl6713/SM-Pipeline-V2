import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {photoSequenceClipFrames,photoSequenceTransitionLimit} from "./src/photo-sequence-frame-contract.ts";

test("Tram exact eight-clip 147-frame contract does not become 240 frames",()=>{
  const frames=[18,18,18,18,18,18,18,21];
  assert.deepEqual(frames.map(n=>photoSequenceClipFrames(n,30)),frames);
  assert.equal(frames.reduce((s,n)=>s+photoSequenceClipFrames(n,30),0),147);
  assert.equal(frames.reduce((s,n)=>s+Math.max(30,n),0),240);
});
test("ordinary Story and standard clip durations remain unchanged",()=>{
  for(const n of [30,60,75,120,300]) assert.equal(photoSequenceClipFrames(n,30),n);
  assert.equal(photoSequenceClipFrames("18",30),18);
  assert.equal(photoSequenceClipFrames(undefined,30),90);
  assert.equal(photoSequenceClipFrames(0,30),30);
  assert.equal(photoSequenceClipFrames(-1,30),30);
});
test("single-frame boundary cannot receive a transition; short clips remain safe",()=>{
  assert.equal(photoSequenceTransitionLimit(1,18),0);
  assert.equal(photoSequenceTransitionLimit(18,1),0);
  assert.equal(photoSequenceTransitionLimit(18,21),17);
  assert.equal(photoSequenceClipFrames(1,30),1);
});
test("metadata, scene layout and narration cursor all use the shared contract",()=>{
  const root=readFileSync(new URL("./src/Root.tsx",import.meta.url),"utf8");
  const seq=readFileSync(new URL("./src/ChicagoShiningPhotoSequence.tsx",import.meta.url),"utf8");
  assert.match(root,/total \+ photoSequenceClipFrames\(clip.durationFrames, fps\)/);
  assert.equal((seq.match(/photoSequenceClipFrames\(clip.durationFrames, fps\)/g)||[]).length,2);
  assert.match(seq,/if \(maxSafeFrames === 0\) return null/);
});
