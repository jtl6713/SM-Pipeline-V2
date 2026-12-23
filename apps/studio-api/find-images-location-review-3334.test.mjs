import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {candidateLocationReviewPhrases,candidateLocationReviewEvidence,candidateWatchPresentation,candidateWatchState} from "./idea-candidate-media.mjs";
import {acquisitionPhotoLocationMatches,effectiveAssetLocation,existingNarratedPhotoLocationMatches} from "./idea-photo-wait.mjs";
const base={Candidate_Status:"Generated",Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Asset_Sourcing_Mode:"existing",Production_Content_Type:"Feed Post"};
const raw=(name,location,description)=>({id:"rec"+"a".repeat(14),fields:{"Asset Name":name,Location:location,Asset_Description:description,Media_Class:"Image",Asset_Role:"Raw Photo",Active:true,Do_Not_Use:false,Asset_Status:"Available",Classification_Status:"Classified",Rights_Status:"Owned","Google Drive File ID":"master"}});
test("Deep Dish is conditional, not an automatically verified River North restaurant",()=>{
 const idea={...base,Candidate_Title:"Deep Dish Order Tips",Primary_Location:"River North pizzeria"};
 const asset=raw("Chicago Style Deep Dish Pizza 1","Chicago, Illinois","a slice being lifted");
 assert.deepEqual(candidateLocationReviewPhrases(idea),["river north pizzeria","deep dish"]);
 assert.equal(candidateLocationReviewEvidence(idea,asset)?.phrase,"deep dish");
 assert.equal(acquisitionPhotoLocationMatches(idea,asset.fields),false);
});
test("Hudson River Park contextual description is visible without asserting exact location",()=>{
 const idea={...base,Candidate_Title:"Hudson River Park Sunset Plan",Primary_Location:"Hudson River Park"};
 const asset=raw("Meatpacking District 4","Meatpacking District, Manhattan, New York City","Night promenade along Hudson River Park");
 assert.equal(candidateLocationReviewEvidence(idea,asset)?.phrase,"hudson river park");
 assert.equal(acquisitionPhotoLocationMatches(idea,asset.fields),false);
 assert.equal(candidateLocationReviewEvidence(idea,raw("Hudson River skyline","Jersey City","View of Hudson River")),null);
});
test("no fuzzy substitute, acquisition fallback, graphic or disallowed source",()=>{
 const idea={...base,Candidate_Title:"Getty Villa Details",Primary_Location:"Getty Villa"};
 assert.equal(candidateLocationReviewEvidence(idea,raw("Getty Center 1","Getty Center","museum")),null);
 const echo={...base,Candidate_Title:"Echo Park Swan Tips",Primary_Location:"Echo Park"};
 assert.equal(candidateLocationReviewEvidence(echo,raw("Griffith Observatory","Griffith Park","city view")),null);
 const good=raw("Getty Villa 1","Los Angeles","museum");
 assert.deepEqual(candidateLocationReviewPhrases({...idea,Asset_Sourcing_Mode:"explore"}),[]);
 assert.deepEqual(candidateLocationReviewPhrases({...idea,Initiative:"Shining Beyond Downtown",Idea_Summary:"Shining Beyond Downtown"}),[]);
 for(const patch of [{Do_Not_Use:true},{Active:false},{Rights_Status:"Unknown"},{Raw_Source_Eligibility:"Ineligible"},{Asset_Role:"Final Output"},{Media_Class:"Graphic"},{Classification_Status:"Needs Classification"}])
  assert.equal(candidateLocationReviewEvidence(idea,{...good,fields:{...good.fields,...patch}}),null);
});
test("stale and production-owned suggestions are not current; persisted watch untouched",()=>{
 const now=Date.parse("2026-12-18T13:00:00Z"),watch={enabled:true,status:"matches",last_scan_at:"2026-12-18T12:55:00Z",match_ids:["recTest"]};const i={...base,Studio_Candidate_Photo_Watch:watch};
 assert.equal(candidateWatchPresentation(i,now).status,"matches");
 assert.deepEqual(candidateWatchPresentation(i,now+31*60000).match_ids,[]);
 assert.equal(candidateWatchPresentation(i,now+31*60000).status,"stale");
 for(const patch of [{"Production Requests":["recExisting"]},{Production_Request:["recExisting"]},{"Content Items":["recParent"]},{Promoted_Content_Record_ID:"recParent"}]){
  const shown=candidateWatchPresentation({...i,...patch},now);
  assert.equal(shown.enabled,false);assert.deepEqual(shown.match_ids,[]);assert.equal(shown.status,"production_owned");
 }
 assert.deepEqual(candidateWatchState(i).match_ids,["recTest"]);
});
test("foreground uses bounded scoped fallback and advisory manual choice, independently of automatic owners",()=>{
 const w=readFileSync(new URL("./worker-functions-01.mjs",import.meta.url),"utf8");
 const span=w.slice(w.indexOf("export async function getIdeaLibrarySuggestions("),w.indexOf("/*__STUDIO_WORKER_END:getIdeaLibrarySuggestions__*/"));
 assert.match(span,/candidateOnly&&!operatorSearch\?candidateLocationReviewPhrases/);
 assert.match(span,/limit:40,searchTokens:reviewPhrases,kind:"photo",profileId,canonicalOnly:true/);
 assert.match(span,/candidateOnly && !acquisitionPhotoLocationMatches/);
 assert.match(span,/confidence:"low",preselected:false,[\s\S]*?location_confirmation_required:true/);
 assert.doesNotMatch(span,/candidate_media_block_reason:row.location_confirmation_required/);
 assert.match(span,/candidate_media_block_reason:photoOnly && mediaClass!=="Image"/);
 assert.match(span,/location_confirmation_required:row.location_confirmation_required===true/);
 assert.match(span,/suggested: operatorSearch \? \[\] : capped.filter\(\(row\) => row.preselected && !row.candidate_media_block_reason\)/);
 const background=readFileSync(new URL("./worker-functions-03.mjs",import.meta.url),"utf8");
 assert.match(background,/if \(!acquisitionPhotoLocationMatches\(idea.fields, record.fields\)\)/);
 assert.doesNotMatch(background,/candidateLocationReviewEvidence/);
 assert.match(w,/candidate_media_watch: candidateWatchPresentation\(record.fields\)/);
});

test("Angels Flight filename evidence remains conditional and manually selectable",()=>{
 const idea={...base,Candidate_Title:"Angels Flight Explained",Primary_Location:"Angels Flight"};
 const asset=raw("Angels Flight 9","Los Angeles","funicular");
 assert.equal(candidateLocationReviewEvidence(idea,asset)?.phrase,"angels flight");
 assert.equal(acquisitionPhotoLocationMatches(idea,asset.fields),false);
});

test("Miami Springs 9 uses saved manual location ahead of stale AI location",()=>{
 const idea={...base,Primary_Location:"Miami Springs",Initiative:"Shining Beyond Downtown"};
 const asset={Location:"Miami, Florida",Manual_Classification_JSON:JSON.stringify({location:"Miami Springs"})};
 assert.equal(effectiveAssetLocation(asset),"Miami Springs");
 assert.equal(acquisitionPhotoLocationMatches(idea,asset),true);
 assert.equal(existingNarratedPhotoLocationMatches(idea,asset),true);
 assert.equal(acquisitionPhotoLocationMatches({...idea,Primary_Location:"Miami Beach"},asset),false);
 assert.equal(effectiveAssetLocation({...asset,Manual_Classification_JSON:'{"location":""}'}),"");
 assert.equal(effectiveAssetLocation({Location:"Miami, Florida"}),"Miami, Florida");
});
