import {test} from "node:test";
import assert from "node:assert/strict";
import {historicalStamp,reserveHistoricalStamp} from "./historical-stamp-4874.mjs";
const profile="recgtK8Z7eNADNtVy";
const videos=[
 {id:"recoBgicOtpMkqioC",idea:"rec4PShjlPBDyEdOM",job:"spj-ceb1eadcb014",stamp:"2026-12-23T23:24:52Z",submitted:"2026-12-23T20:52:26.349Z",
  media:"recFMx3A80kpCcYVZ recZAEfSL4ZLbrPYI reckpv9S2hbyboAPA rec4FbEYOBShzkOal recAlKb3VVhgAymQR recL8LvHIPapGZDH6 recFFowdaaTfRuHmx rectq1J2Y0DOFOAEd reck5tJFqUxvddG3c".split(" ")},
 {id:"recVG66r761XO8yZ9",idea:"recnGKxE37u188WUE",job:"spj-88389f9d22e6",stamp:"2026-12-24T02:50:59Z",submitted:"2026-12-24T00:07:57.531Z",
  media:"reccOVEzExsYSNxGS rec4OHgIFq3OBO8sg recOO2cmSfjPpIANE rec01yU4Sa93LGEmy rec8nAnHd5vdaK9qw recirNEK1j3OKo9DV rec7thhehJCTpFaMa".split(" ")}];
const routes=["Instagram/Reel","Facebook/Reel","TikTok/Video Draft","YouTube/Short","Instagram/Story","Facebook/Story"].map(x=>{
 const [platform,output_type]=x.split("/");return {platform,output_type,aspect_ratio:"9:16",enabled:true,content_item_id:null,platform_output_id:null}});
function setup(v){
 const keys=new Set();
 const row={id:"req",idea_candidate_id:"cand",request_status:"Submitted",promoted_content_item_id:null,master_asset_status:"Ready",output_plan_status:"Ready",variant_status:"Ready",
  production_job:{step:"stamp",error:null,route:"uploaded:photo_sequence",job_id:v.job,updated_at:v.stamp},
  master_assets:v.media.map(media_asset_record_id=>({media_asset_record_id})),output_plan:{production_request_record_id:v.id,items:routes}};
 const db={requests:[row],siblings:[{id:"req"}],owners:[{airtable_record_id:v.idea,status:"Approved",production_mode:"automatic",production_source:"idea"}],dest:routes,parents:[],sources:[]};
 const args={idea:{id:v.idea,fields:{Candidate_Status:"Approved",Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Content_Profile:[profile],"Production Requests":[v.id],
   Studio_Matched_Media_Assets:v.media,Production_Config_Notes:"media_asset_ids="+v.media.join(",")}},
  request:{id:v.id,fields:{Request_Status:"Submitted",Active:true,Idea_Candidate:[v.idea],Submitted_At:v.submitted}},
  input:{content_type:"Vertical Short Video",platforms:["Instagram","Facebook","TikTok","YouTube"]},
  lease:{job:{idea_id:v.idea,production_request_id:v.id,prior_stage:"awaiting_i4_parent",claim_id:"one"},owner:"test"},
  bucket:{head:async k=>keys.has(k),put:async(k,_v,o)=>{assert.equal(o.onlyIf.etagDoesNotMatch,"*");keys.add(k);return true}},
  readClaim:async()=>({claim_id:"one",owner:"test",status:"running",lease_expires_ms:Date.now()+90000}),renew:async()=>({admitted:true}),
  rest:async p=>p.startsWith("production_requests?airtable")?db.requests:p.startsWith("production_requests?idea")?db.siblings:p.startsWith("idea_candidates?")?db.owners:
   p.startsWith("production_request_outputs?")?db.dest:p.startsWith("content_items?production")?db.parents:p.startsWith("content_items?extras")?db.sources:assert.fail(p)};
 return {args,db,row,keys};
}
for(const v of videos){
 test(v.id+" reserves its own key exactly once",async()=>{
  const {args,keys}=setup(v);await reserveHistoricalStamp(args);
  assert.deepEqual([...keys],["recovery/4874/submitted-stamp/"+v.job+".json"]);
  await assert.rejects(reserveHistoricalStamp(args),/already_reserved/);
 });
 test(v.id+" is refused after any change",async()=>{
  for(const change of [x=>x.db.parents=[{id:"c"}],x=>x.db.sources=[{id:"c"}],x=>x.db.siblings.push({id:"other"}),x=>x.db.dest=routes.slice(1),
   x=>x.db.dest=routes.map(r=>({...r,content_item_id:"c"})),x=>x.db.owners[0].status="Promoted",x=>x.row.request_status="Promoted",
   x=>x.row.promoted_content_item_id="c",x=>x.row.production_job.updated_at="2026-12-24T20:00:00Z",x=>x.row.master_assets.reverse(),
   x=>x.args.request.fields.Submitted_At="2026-12-24T20:00:00Z",x=>x.args.idea.fields.Studio_Hold_At="hold",x=>x.args.idea.fields["Content Items"]=["c"],
   x=>x.args.idea.fields.Candidate_Status="Generated",x=>x.args.renew=async()=>({admitted:false})]){
   const x=setup(v);change(x);await assert.rejects(reserveHistoricalStamp(x.args));assert.equal(x.keys.size,0,String(change));
  }
 });
}
test("the two requests cannot borrow each other's idea",()=>{
 const a=setup(videos[0]).args,b=setup(videos[1]).args;
 assert.equal(historicalStamp(b.idea,a.request,a.lease),false);
});
