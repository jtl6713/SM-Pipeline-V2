import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {isMetaGallery4522,stagedMetaGallery4522,metaGalleryStageFields4522,producerOwnsMetaGallery4522,completedMetaGallery4522,legacyOwnedGalleryPendingReview4522} from "./native-gallery-lifecycle-4522.mjs";

function pkg(count=4){
  const clips=Array.from({length:count},(_,i)=>({order:i+1,
    media_asset_record_id:"rec"+String(i+1).padStart(14,"0"),
    google_drive_file_id:"drive"+String(i+1).padStart(15,"0"),
    url:"https://media.chicagoshining.com/studio/previews/verified/"+i+".jpg"}));
  const selected={authority:"studio_owner_uploaded_exact_source",aspect_ratio:"4:5",selected_clips:clips};
  return {status:"Ready",ratio:"4:5",clip_count:count,clips,
    selected_assets_json:JSON.stringify(selected),render_clip_list_json:JSON.stringify(clips)};
}
test("both Meta destinations stay in Production even with all candidate photos",()=>{
  for(const [platform,type,mapping] of [["Instagram","Carousel","Instagram Carousel"],["Facebook","Multi-Image Post","Facebook Photo Set"]]){
    assert.ok(stagedMetaGallery4522(platform,type,mapping,pkg()));
    const f=metaGalleryStageFields4522(pkg());
    assert.equal(f.Output_Status,"In Production");
    assert.equal(f.Render_Status,"Native Photo Route");
    assert.equal(f.Publish_Status,"Not Ready");
    assert.equal(f.Auto_Publish_Enabled,false);
    assert.equal(f.Publish_Retry_Eligible,false);
    assert.equal(f.Studio_Preview_URL,null);
  }
  assert.equal(metaGalleryStageFields4522(null).Render_Status,null);
  assert.equal(metaGalleryStageFields4522({...pkg(),selected_assets_json:null}).Render_Status,null);
  assert.equal(isMetaGallery4522("Instagram","Reel","Instagram Reel"),false);
  assert.equal(stagedMetaGallery4522("Instagram","Carousel","Instagram Carousel",{finished:true}),false);
});
test("missing manifest or reordered render list cannot pass the producer completion checkpoint",()=>{
  const p=pkg(),f={Platform:"Instagram",Studio_Output_Type:"Carousel",Platform_Output_Type:"Instagram Carousel",
    Production_Request_Output:["rec00000000000099"],Selected_Clip_Count:4};
  assert.ok(producerOwnsMetaGallery4522(f));
  assert.equal(completedMetaGallery4522(f),false);
  const selected=JSON.parse(p.selected_assets_json);
  selected.SM_Studio_Native_Gallery_2873={complete:true,human_approval_required:true,provider_writes:0,slide_count:4,package_sha256:"a".repeat(64)};
  const ready={...f,Selected_Assets_JSON:JSON.stringify(selected),Render_Clip_List_JSON:p.render_clip_list_json};
  assert.ok(completedMetaGallery4522(ready));
  assert.equal(completedMetaGallery4522({...ready,Render_Clip_List_JSON:JSON.stringify(p.clips.slice().reverse())}),false);
  assert.equal(completedMetaGallery4522({...ready,Selected_Clip_Count:5}),false);
  assert.equal(completedMetaGallery4522({...ready,Selected_Assets_JSON:null}),false);
  assert.equal(legacyOwnedGalleryPendingReview4522({Platform:"Instagram",Studio_Output_Type:"Carousel",Platform_Output_Type:"Instagram Carousel",Selected_Assets_JSON:JSON.stringify({authority:"verified_owned_catalog_recovery_proposal"})}),true);
  assert.equal(legacyOwnedGalleryPendingReview4522({Platform:"Instagram",Studio_Output_Type:"Carousel",Platform_Output_Type:"Instagram Carousel"}),false);
  assert.equal(legacyOwnedGalleryPendingReview4522(ready),false);
});
test("all Worker entry points use the producer boundary",()=>{
 const one=readFileSync(new URL("./worker-functions-01.mjs",import.meta.url),"utf8");
 const two=readFileSync(new URL("./worker-functions-02.mjs",import.meta.url),"utf8");
 const three=readFileSync(new URL("./worker-functions-03.mjs",import.meta.url),"utf8");
 assert.match(one,/if \(producerOwnsMetaGallery4522\(record\?\.fields\) \|\| legacyOwnedGalleryPendingReview4522\(record\?\.fields\)\) return record/);
 assert.match(one,/if \(completedMetaGallery4522\(po\?\.fields\)\) return false/);
 assert.match(two,/stagedMetaGallery \? metaGalleryStageFields4522\(sourcePackage\)/);
 assert.match(two,/if\(preserveGallery\)\{po=current;atomicSeedHasScheduleMutation=false;\}/);
 assert.match(three,/reason:"native_gallery_producer_verification"/);
});
