import test from 'node:test';
import assert from 'node:assert/strict';
import {ideaPriorityTriage} from './recovery-shadow-idea-triage.mjs';
import {productionPriorityTriage} from './recovery-shadow-priority-contract.mjs';
const rid=n=>'rec'+String(n).padStart(14,'0');
const ids=Array.from({length:9},(_,i)=>rid(i+1));
const now=Date.parse('2026-12-17T00:00:00Z');
const base={Candidate_Status:'Generated',Studio_Candidate_Manual_Selection:true,Studio_Matched_Media_Assets:ids,Studio_Photo_Wait_Status:'Not Needed',Production_Config_Notes:'media_asset_ids='+ids.join(','),Content_Profile:[rid(90)]};
const native={...base,Studio_Production_Mode:'automatic',Studio_Production_Source:'idea',Suggested_Format:['Thread'],Suggested_Platforms:['Threads','X'],Asset_Sourcing_Mode:'existing',Asset_Readiness:'Needs new media'};
const narrated={...base,Idea_Summary:'Shining Beyond Downtown',Candidate_Title:'Shining Beyond Downtown',Required_New_Image_Count:8,Primary_Location:'Woodlawn',Create_Date:'2026-12-01T00:00:00Z'};
test('classifies only prefilter candidates from shared native or narrated routes',()=>{
 assert.equal(ideaPriorityTriage(native,now),'native_selection_candidate');
 assert.equal(ideaPriorityTriage(narrated,now),'narrated_selection_candidate');
 assert.equal(ideaPriorityTriage({...native,Studio_Production_Mode:'manual'},now),'manual_or_held');
 assert.equal(ideaPriorityTriage({...native,Studio_Hold_At:'y'},now),'manual_or_held');
 assert.equal(ideaPriorityTriage({...native,'Production Requests':[rid(100)]},now),'existing_handoff_reference');
 assert.equal(ideaPriorityTriage({...narrated,Studio_Selected_VO_Pending:{status:'queued'}},now),'selected_intent_reference');
 assert.equal(ideaPriorityTriage({...native,Studio_Matched_Media_Assets:ids.slice(1)},now),'unsupported_or_unqualified_route');
 assert.equal(ideaPriorityTriage({...narrated,Required_New_Image_Count:10},now),'unsupported_or_unqualified_route');
 assert.equal(ideaPriorityTriage(null,now),'unobserved');
});
test('recorded production stage remains distinct from live progress, readiness and ownership',()=>{
 for(const [state,reason] of [['submitted','renderer_job_recorded'],['queued','queued_capacity_unverified'],['reconcile','reconciliation_indicated'],['blocked','recorded_blocker'],['preparing','recorded_preparation']]){
  assert.equal(productionPriorityTriage({mode:'automatic',productionDiagnostic:{state}}),reason);
 }
 assert.equal(productionPriorityTriage({mode:'manual',productionDiagnostic:{state:'submitted'}}),'manual_owner');
 assert.equal(productionPriorityTriage({mode:'unknown',productionDiagnostic:{state:'submitted'}}),'unverified_owner');
 assert.equal(productionPriorityTriage({mode:'automatic',productionDiagnostic:{state:'blocked',owner:'user'}}),'user_review');
});

test("Judy retains an exact armed linked narrated draft and pending intake until canonical entry",()=>{
 const linked=rid(100),profile=rid(90),rev="11111111-1111-4111-8111-111111111111";
 const fields={...native,Production_Content_Type:"Vertical Short Video",Production_Include_Voiceover:"Yes",Production_Carousel_Slide_Count_Mode:"Target range",Production_Carousel_Slide_Count_Min:5,Production_Carousel_Slide_Count_Max:10,Verified_Library_Asset_IDs:ids,
   "Production Requests":[linked],Studio_Idea_Arming_Receipt:{schema:"studio.idea-arming.1",source:"library_selection_ready",idea_id:rid(99),profile_id:profile,request_id:null,selection_revision:rev,selected_ids:ids,armed_at:"2026-12-16T00:00:00Z"}};
 assert.equal(ideaPriorityTriage(fields,now),"narrated_selection_candidate");
 assert.equal(ideaPriorityTriage({...fields,Studio_Selected_VO_Pending:{selected_ids:ids,empty_draft:{schema:"studio.selected-vo-empty-draft.1",request_id:linked,arming_revision:rev}}},now),"selected_intent_reference");
 assert.equal(ideaPriorityTriage({...fields,Studio_Idea_Arming_Receipt:null},now),"existing_handoff_reference");
 assert.equal(ideaPriorityTriage({...fields,Promoted_Content_Record_ID:rid(200)},now),"existing_handoff_reference");
 assert.equal(ideaPriorityTriage({...fields,Studio_Hold_At:"2026-12-16T00:00:00Z"},now),"manual_or_held");
});
