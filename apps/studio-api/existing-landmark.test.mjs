import test from "node:test";
import assert from "node:assert/strict";
import {existingLandmarkEvidence,acquisitionPhotoLocationMatches} from "./idea-photo-wait.mjs";
const i={Primary_Location:"Echo Park Lake, Los Angeles",Studio_Production_Source:"idea",Studio_Production_Mode:"automatic",Asset_Sourcing_Mode:"existing",Production_Content_Type:"Vertical Short Video"};
const a={Location:"Echo Park, Los Angeles, California",Asset_Description:"White swan pedal boat on Echo Park Lake with city skyline."};
test("city-qualified landmark has exact description and same local area",()=>{
 for(const Location of ["Echo Park, Los Angeles","Echo Park, Los Angeles, CA",a.Location,"Echo Park Lake, Los Angeles"]){
  assert.equal(existingLandmarkEvidence(i,{...a,Location}),true);
  assert.equal(acquisitionPhotoLocationMatches(i,{...a,Location}),true);
 }
});
test("no neighboring street, wrong city or mistaken context",()=>{
 for(const change of [{Location:"Echo Park, Chicago"},{Location:"Echo Park, Los Angeles, FL"},{Location:"Echo Park"},{Location:"Westlake, Los Angeles"},{Asset_Description:"Storefronts in Echo Park"},{Asset_Description:"Street near Echo Park Lake"},{Asset_Description:"Echo Park Lakeside sign"}])
  assert.equal(existingLandmarkEvidence(i,{...a,...change}),false);
 for(const change of [{Asset_Sourcing_Mode:"explore"},{Studio_Production_Mode:"manual"},{Studio_Production_Source:"script_a_short"},{Initiative:"Shining Beyond Downtown"}])
  assert.equal(existingLandmarkEvidence({...i,...change},a),false);
});