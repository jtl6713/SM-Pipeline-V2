import test from "node:test";
import assert from "node:assert/strict";
import { acquisitionPhotoLocationMatches } from "./idea-photo-wait.mjs";
import {readStudioWorkerSource} from "./worker-source-reader.mjs";
const idea=Primary_Location=>({Initiative:"Shining Beyond Downtown",Primary_Location});
test("named initiative photos require exact geographic metadata, not a neighboring suburb",()=>{
  assert.equal(acquisitionPhotoLocationMatches(idea("Woodstock"),{Location:"Woodstock, Illinois"}),true);
  assert.equal(acquisitionPhotoLocationMatches(idea("Woodstock"),{Location:"Lockport, Illinois","Asset Name":"Woodstock clock"}),false);
  assert.equal(acquisitionPhotoLocationMatches(idea("Libertyville"),{Location:"Woodstock, Illinois"}),false);
  assert.equal(acquisitionPhotoLocationMatches(idea("Long Grove"),{Location:"Frankfort, Illinois"}),false);
  assert.equal(acquisitionPhotoLocationMatches(idea("Long Grove"),{Location:"Long Grove, Illinois"}),true);
  assert.equal(acquisitionPhotoLocationMatches(idea("City Island"),{Location:"City Island, Bronx, New York City"}),true);
  assert.equal(acquisitionPhotoLocationMatches(idea("Forest Hills Gardens"),{Location:"Forest Hills, Queens"}),false);
  assert.equal(acquisitionPhotoLocationMatches(idea("Opa-locka"),{Location:"Opa Locka, Florida"}),true);
  assert.equal(acquisitionPhotoLocationMatches(idea("Woodstock"),{}),false);
  assert.equal(acquisitionPhotoLocationMatches({Primary_Location:"Chicago"},{}),true);
});
test("shared ranker enforces location before either candidate or production photo matching",()=>{
  const source=readStudioWorkerSource();
  const rank=source.slice(source.indexOf("async function rankStillsForIdeaPhotoWait("),source.indexOf("async function rankVideosForScriptedShortProposal("));
  assert.match(rank,/acquisitionPhotoLocationMatches\(idea.fields, record.fields\)/);
  assert.ok(rank.indexOf("acquisitionPhotoLocationMatches(")<rank.indexOf("ideaLibraryRankAsset(record"));
});
