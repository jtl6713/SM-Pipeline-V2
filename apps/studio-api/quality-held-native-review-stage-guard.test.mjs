import test from "node:test";
import assert from "node:assert/strict";
import {prepareHeldTikTokReviewIntent,verifyHeldTikTokStage} from "./quality-held-native-review-stage-guard.mjs";
// Entirely synthetic fixtures; no production record, profile, Drive or transfer identifiers.
const rec=(n)=>"rec"+String(n).padStart(14,"0"), id=rec(1), profile=rec(2);
const preview=i=>"https://media.chicagoshining.com/studio/previews/lettered/"+id+"/"+i+".jpg";
const replaces=[1,2,7];
const manifest={schema:"studio.held-tiktok-same-output-correction-candidate.1",output_number:1000001,
 profile_record_id:profile,replace_slots:replaces,owner_hold_unchanged:true,
 stage_verified:false,approval_authorized:false,publication_authorized:false,
 requires_fresh_human_approval:true,
 output:{output_number:1000001,id:"11111111-1111-4111-8111-111111111111",airtable_record_id:id,
   content_item_id:"22222222-2222-4222-8222-222222222222",content_profile_id:"33333333-3333-4333-8333-333333333333",
   platform:"TikTok",studio_output_type:"Multi-Photo",platform_output_type:"TikTok Slideshow",aspect_ratio:"9:16",
   output_status:"Approved for Publishing",review_status:"Approved",publish_status:"Ready to Publish",render_status:"Native Photo Route",
   do_not_publish:true,auto_publish_enabled:false,publish_retry_eligible:false,selected_clip_count:8,publish_hold_reason:"Owner requires exact three visual changes.",
   tiktok_draft_status:"Needs Asset Repair",published_at:null,platform_post_url:null,updated_at:"2026-12-24T12:00:00Z",
   scheduled_post_date:"2026-12-23T21:30:00Z",studio_scheduled_at:"2026-12-23T21:30:00Z",historic_dispatch_count:"1",historic_attempt_count:"1"},
 legacy_slides:Array.from({length:16},(_,i)=>({airtable_record_id:rec(100+i),current_order:Math.floor(i/2)+1,deleted:false,preview_url:preview(i%8)})),
 sources:Array.from({length:8},(_,i)=>({order:i+1,action:replaces.includes(i+1)?"replace":"retain",visual_evidence:"Synthetic inspection proof",legacy_preview_url:preview(i),
   airtable_record_id:rec(200+i),asset_name:"Fixture "+i,google_drive_file_id:"fixture_"+String(i).padStart(24,"0"),
   media_class:"Image",active:true,do_not_use:false,asset_status:"Available",rights:"Owned",profile,transfer_id:"LIB-"+String(i).padStart(18,"0"),location:"Fixture City"}))
};
const copy=x=>JSON.parse(JSON.stringify(x));
const caseData=()=>({manifest:copy(manifest),row:copy(manifest.output),
 legacySlides:copy(manifest.legacy_slides),sourceRows:copy(manifest.sources),
 historicalProviderEvidenceSha256:"a".repeat(64)});
const stage=async ()=>{
 const intent=await prepareHeldTikTokReviewIntent(caseData());assert.equal(intent.ok,true,intent.reason);
 return {intent,currentIntent:copy(intent),receipt:{
  schema:"studio.held-tiktok-review-only-stage-receipt.1",intent_sha256:intent.intent_sha256,
  output_number:intent.output_number,record_id:intent.record_id,target_version:intent.target_version,
  legacy_slide_snapshot_sha256:intent.legacy_slide_snapshot_sha256,
  historic_provider_evidence_sha256:intent.historic_provider_evidence_sha256,
  hold_active:true,provider_writes:0,output_writes:0,original_source_writes:0,
  publication_authorized:false,requires_fresh_human_approval:true,
  assets:intent.sources.map((s,i)=>{const sha=String(i+1).repeat(64);return {order:s.order,
    media_asset_id:s.airtable_record_id,drive_id:s.google_drive_file_id,transfer_id:s.transfer_id,
    source_sha256:"f".repeat(63)+String(i+1),sha256:sha,geometry:"1080x1920",mime_type:"image/jpeg",byte_count:10000,
    watermarked:true,lettered:false,private_object_key:"studio/private/quality-held-tiktok/1000001/"+intent.intent_sha256+"/slide-"+String(i+1).padStart(2,"0")+"-"+sha+".jpg"};
   })
 },verifyOriginalAndStagedBytes:async()=>true};
};
test("proof-bound plan retains original output, 16 historical rows, approved hold and three replacements",async()=>{
 const args=caseData(),before=copy(args);
 const r=await prepareHeldTikTokReviewIntent(args);
 assert.equal(r.ok,true,r.reason);
 assert.equal(r.output_number,1000001);
 assert.deepEqual(r.sources.filter(x=>x.action==="replace").map(x=>x.order),[1,2,7]);
 assert.equal(r.sources.length,8);
 assert.equal(r.publication_authorized,false);
 assert.equal(r.output_writes_authorized,false);
 assert.equal(r.original_source_writes_authorized,false);
 assert.equal(r.provider_writes_authorized,false);
 assert.equal(r.requires_fresh_human_approval,true);
 assert.equal(r.hold_active,true);
 assert.equal(r.prior_schedule,"2026-12-23T21:30:00.000Z");
 assert.deepEqual(args,before);
});
for(const [name,change] of [
 ["output number changed",x=>x.row.output_number=1000002],
 ["version changed",x=>x.row.updated_at="2026-12-25T00:00:00Z"],
 ["hold released",x=>x.row.do_not_publish=false],
 ["provider attempt changed",x=>x.row.historic_attempt_count="2"],
 ["historical provider evidence absent",x=>delete x.historicalProviderEvidenceSha256],
 ["removed legacy row",x=>x.legacySlides.pop()],
 ["changed legacy row",x=>x.legacySlides[0].preview_url=x.legacySlides[1].preview_url],
 ["unknown source ownership",x=>x.sourceRows[0].rights=null],
 ["foreign source profile",x=>x.sourceRows[1].profile="recaAAAAAAAAAAAAAA"],
 ["duplicate source file",x=>x.sourceRows[2].google_drive_file_id=x.sourceRows[0].google_drive_file_id],
 ["retained slot changed",x=>x.manifest.sources[2].action="replace"],
 ["unapproved source substitution",x=>x.manifest.sources[6].airtable_record_id=x.manifest.sources[2].airtable_record_id]
]){
 test("rejects "+name,async()=>{const a=caseData();change(a);assert.equal((await prepareHeldTikTokReviewIntent(a)).ok,false)});
}
test("only a matching protected receipt and independent bytes can establish review-only staged evidence",async()=>{
 const args=await stage();
 const r=await verifyHeldTikTokStage(args);
 assert.equal(r.ok,true,r.reason);
 assert.equal(r.stage_verified,true);
 assert.equal(r.asset_count,8);
 assert.equal(r.hold_active,true);
 assert.equal(r.approval_authorized,false);
 assert.equal(r.publication_authorized,false);
 assert.equal(r.output_writes,0);
});
for(const [name,change] of [
 ["no staged receipt",x=>delete x.receipt],
 ["stale canonical revision",x=>x.currentIntent.target_version="2026-12-25T00:00:00Z"],
 ["tampered intent fingerprint",x=>{x.intent.prior_schedule=x.currentIntent.prior_schedule="2026-12-24T00:00:00Z";}],
 ["receipt released hold",x=>x.receipt.hold_active=false],
 ["receipt mutated canonical output",x=>x.receipt.output_writes=1],
 ["receipt contacted provider",x=>x.receipt.provider_writes=1],
 ["wrong source ID",x=>x.receipt.assets[0].media_asset_id=x.receipt.assets[1].media_asset_id],
 ["wrong geometry",x=>x.receipt.assets[0].geometry="1080x1350"],
 ["public path",x=>x.receipt.assets[0].private_object_key="https://media.chicagoshining.com/slide.jpg"],
 ["independent byte verification failed",x=>x.verifyOriginalAndStagedBytes=async()=>false],
 ["no independent byte verifier",x=>delete x.verifyOriginalAndStagedBytes],
]){
 test("rejects "+name,async()=>{const a=await stage();change(a);assert.equal((await verifyHeldTikTokStage(a)).ok,false)});
}
