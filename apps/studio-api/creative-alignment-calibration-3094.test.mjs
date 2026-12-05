import test from "node:test";
import assert from "node:assert/strict";
import {buildCreativeAlignmentContext, assessCreativeAlignmentShadow} from "./creative-alignment-shadow.mjs";

// Human-designed contract fixtures, not measurements from a deployed model.
// Broad themes, plausible B-roll, explicit landmark contradictions, unknown
// classification and existing technical failures for every profile.
const cities=[
 {city:"Chicago",landmark:"Buckingham Fountain",other:"Los Angeles",wrong:"Griffith Observatory"},
 {city:"Los Angeles",landmark:"Griffith Observatory",other:"Miami",wrong:"Ocean Drive"},
 {city:"Miami",landmark:"Ocean Drive",other:"New York",wrong:"Brooklyn Bridge"},
 {city:"New York",landmark:"Brooklyn Bridge",other:"Chicago",wrong:"Buckingham Fountain"},
];
for(const row of cities){
 const context=(assets,extra={})=>buildCreativeAlignmentContext({
  profile:{id:row.city,city:row.city,scope:row.city+" city, neighborhoods and architecture"},
  title:row.city+" after dark",caption:"Explore the city lights.",platform:"Instagram",format:"Reel",assets,...extra
 });
 const own={id:"own",classification:{city:row.city,subject:row.landmark,time_of_day:"night"},visual_evidence:{description:row.landmark+" at night"}};
 const mixed={id:"mixed",classification:{city:row.city,subject:"Street scene",time_of_day:"day"}};
 const other={id:"other",classification:{city:row.other,subject:row.wrong},visual_evidence:{description:"Independently verified "+row.wrong}};
 const support=(asset_id,verdict)=>({asset_id,verdict,evidence:[{source:"classification",reason:"In-profile city view supports broad theme"}]});
 const contradict={asset_id:"other",verdict:"material_contradiction",material_to_story:true,
  required_relationship:"Explicit primary scene must depict "+row.landmark,
  reason:"Independently identified landmark in a different city",
  evidence:[{source:"classification",reason:"Different city classification"},{source:"visual",reason:"Wrong landmark independently identified"}]};
 const cases=[
  ["broad landmark",context([own]),{findings:[support("own","supports")]},"pass"],
  ["mixed day/night B-roll",context([own,mixed]),{findings:[support("own","supports"),support("mixed","plausible_b_roll")]},"pass"],
  ["specific wrong landmark",context([other],{title:row.landmark,caption:"Visit "+row.landmark}),{findings:[contradict]},"repair"],
  ["uncorroborated wrong landmark",context([{...other,visual_evidence:null}],{title:row.landmark,caption:"Visit "+row.landmark}),{findings:[contradict]},"warn_pass_through"],
  ["missing classification",context([{id:"unknown"}]),{findings:[{asset_id:"unknown",verdict:"uncertain"}]},"warn_pass_through"],
  ["technical gate",context([own],{technicalFailures:["Rights verification missing"]}),{findings:[support("own","supports")]},"exception"],
 ];
 for(const [label,ctx,review,expected] of cases)test(row.city+": "+label,()=>{
  const outcome=assessCreativeAlignmentShadow(ctx,review);
  assert.equal(outcome.proposed_disposition,expected);
  assert.equal(outcome.repair_authorized,false);
  assert.equal(outcome.creates_publishing_hold,false);
  assert.equal(outcome.requires_manual_production,false);
  assert.deepEqual([outcome.approval_actions,outcome.schedule_actions,outcome.publish_actions],[0,0,0]);
 });
}
