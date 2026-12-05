import test from "node:test";import assert from "node:assert/strict";
import {OWNER_REVIEWED_KEY as KEY,OWNER_REVIEWED_SCOPE as SCOPE,ownerReviewedMediaValid as valid} from "./owner-reviewed-media-3096.mjs";
function fixture(id){
 const s=SCOPE.targets[id],archives=s.output===5197?[]:s.sha256.map((sha,i)=>({sha256:sha,file_id:s.archive_file_id||s.archive_file_ids?.[i]||"owner-approved-file-"+i}));
 const a={version:"3096-owner-reviewed-media-v1",approval_comment:s.approval_comment||SCOPE.approval_comment,review_provenance:SCOPE.review_provenance,
  output_record_id:id,candidate_bound:true,media_sha256:s.sha256,original_approval_at:"2026-11-19T12:00:00Z",original_scheduled_at:"2026-11-20T12:00:00Z",
  owner_accepted_at:"2026-11-30T04:20:00Z",source_verified_at:"2026-11-30T04:30:00Z",archives,original_final_file_url:"https://drive.google.com/file/d/original/view"};
 const r={airtable_record_id:id,output_number:s.output,platform:s.platform,platform_output_type:s.type,error_messages:{[KEY]:a},
  selected_clip_count:s.count,image_count:s.count,selected_assets:{selected_clips:s.urls.map(url=>({url}))},render_clip_list:s.urls.map(url=>({url})),
  publish_asset_url:s.urls[0],studio_preview_url:s.urls[0],final_file_url:s.output===5197?a.original_final_file_url:"https://drive.google.com/file/d/"+archives[0].file_id+"/view"};
 const p={original_approval_at:a.original_approval_at,original_scheduled_at:a.original_scheduled_at,checked_at:"2026-11-30T04:35:00Z",technical:{original_approved_revision:false,sha256:s.sha256,owner_reviewed_repair:structuredClone(a)}};
 return {r,p};
}
test("exact seventeen owner approvals admit their bound media with original historical lineage",()=>{
 for(const id of Object.keys(SCOPE.targets)){const {r,p}=fixture(id);assert.equal(valid(r,p),true,id);}
});
test("wrong approval, media revision, source archive, output, count and original lineage reject",()=>{
 for(const id of Object.keys(SCOPE.targets)){
  const mutations=[x=>x.r.output_number++,x=>x.r.error_messages[KEY].approval_comment="wrong",
   x=>x.p.technical.sha256=["a".repeat(64)],x=>{if(SCOPE.targets[id].count)x.r.selected_assets.selected_clips[0].url="https://media.chicagoshining.com/other.jpg";else x.r.publish_asset_url="https://media.chicagoshining.com/other.mp4";},
   x=>x.r.error_messages[KEY].candidate_bound=false,x=>x.p.original_approval_at="2026-11-18T00:00:00Z",
   x=>x.p.checked_at="2026-11-30T04:00:00Z",x=>x.p.technical.owner_reviewed_repair.review_provenance="authenticated_factory_submission"];
  if(SCOPE.targets[id].count)mutations.push(x=>x.r.selected_clip_count=11,x=>x.r.render_clip_list.reverse(),x=>x.r.error_messages[KEY].archives.pop());
  else mutations.push(x=>x.r.final_file_url="https://drive.google.com/file/d/different/view");
  for(const mutate of mutations){const x=fixture(id);mutate(x);assert.equal(valid(x.r,x.p),false,id);}
 }
 for(const id of ["recRcxOgEgGsGWZaL","recvGSzv5KLcJJrNe","rec0fA7mO3IO3PqqP","rechzj3ciSq5yPR47","rechGp2O1CBjGyetM","recKuxwvLaWscxH96","recgr10CGfPa5AsIM"]){
  const x=fixture(id);x.r.error_messages[KEY].archives[0].file_id="different";x.r.final_file_url="https://drive.google.com/file/d/different/view";x.p.technical.owner_reviewed_repair=structuredClone(x.r.error_messages[KEY]);assert.equal(valid(x.r,x.p),false,id);
  const y=fixture(id);y.r.error_messages[KEY].approval_comment=SCOPE.approval_comment;y.p.technical.owner_reviewed_repair=structuredClone(y.r.error_messages[KEY]);assert.equal(valid(y.r,y.p),false,id);
 }
 assert.equal(valid(fixture(Object.keys(SCOPE.targets)[0]).r,{}),false);
 assert.equal(valid({airtable_record_id:"recAAAAAAAAAAAAAA"},{}),false);
});



test("#9697 exact reviewed media rejects another output's approval and archive",()=>{
 const id="rechzj3ciSq5yPR47",x=fixture(id),a=x.r.error_messages[KEY];
 assert.equal(SCOPE.targets[id].seconds,15);assert.equal(valid(x.r,x.p),true);
 a.approval_comment="7336955093";x.p.technical.owner_reviewed_repair=structuredClone(a);
 assert.equal(valid(x.r,x.p),false);
});

test("Brickell approval is exact per output despite shared archive bytes",()=>{
 const ids=["rechGp2O1CBjGyetM","recKuxwvLaWscxH96","recgr10CGfPa5AsIM"];
 for(const id of ids){const x=fixture(id);assert.equal(SCOPE.targets[id].seconds,805/30);assert.equal(valid(x.r,x.p),true);for(const other of ids.filter(y=>y!==id)){const y=fixture(other);x.r.error_messages[KEY]=y.r.error_messages[KEY];x.p.technical.owner_reviewed_repair=structuredClone(y.r.error_messages[KEY]);assert.equal(valid(x.r,x.p),false);}}
});

test("both December Reel approvals bind only their own archive and preserve original authority",()=>{
 const ids=["recHAiu7VkP4VRiUI","recgtoz6TcTHKgg00"];
 for(const id of ids){const x=fixture(id),y=fixture(ids.find(v=>v!==id));assert.equal(SCOPE.targets[id].seconds,30);assert.equal(valid(x.r,x.p),true);x.r.error_messages[KEY]=y.r.error_messages[KEY];x.p.technical.owner_reviewed_repair=structuredClone(y.r.error_messages[KEY]);assert.equal(valid(x.r,x.p),false);}
});

test("three December creative approvals reject wrong archive IDs even with matching hashes",()=>{
 for(const id of ["recEKHTkZGNeZcPQl","recHe3uCIGGgfmXPm","rechJwIvt5D2tTySi"]){const x=fixture(id);assert.equal(valid(x.r,x.p),true,id);x.r.error_messages[KEY].archives[0].file_id="wrong-archive";x.r.final_file_url="https://drive.google.com/file/d/wrong-archive/view";x.p.technical.owner_reviewed_repair=structuredClone(x.r.error_messages[KEY]);assert.equal(valid(x.r,x.p),false,id);}
});

test("Miami #10676 uses only the owner accepted four-image archive",()=>{
 const id="recdWF4TeFQjPui5U",x=fixture(id);
 assert.equal(SCOPE.targets[id].seconds,30);assert.equal(valid(x.r,x.p),true);
 for(const mutate of [
  x=>x.r.error_messages[KEY].approval_comment="7438293999",
  x=>{x.r.error_messages[KEY].archives[0].file_id="another";x.r.final_file_url="https://drive.google.com/file/d/another/view"},
  x=>x.r.publish_asset_url="https://media.chicagoshining.com/alternative.mp4"
 ]){const y=fixture(id);mutate(y);y.p.technical.owner_reviewed_repair=structuredClone(y.r.error_messages[KEY]);assert.equal(valid(y.r,y.p),false);}
});

test("NYC final three use only approval 7439302205 archives",()=>{
 const ids=["recZ4N4wlmbX4AIOa","recb8w8x9xnZSeSIp","reckGYeM93u3vGchi"];
 assert.deepEqual(ids.map(id=>SCOPE.targets[id].output),[7841,7849,7869]);
 for(const id of ids){
  const x=fixture(id);
  assert.equal(SCOPE.targets[id].seconds,30);assert.equal(SCOPE.targets[id].approval_comment,"7439302205");
  assert.equal(valid(x.r,x.p),true,id);
  x.r.error_messages[KEY].approval_comment="7336955093";
  x.p.technical.owner_reviewed_repair=structuredClone(x.r.error_messages[KEY]);
  assert.equal(valid(x.r,x.p),false,id);
 }
});
