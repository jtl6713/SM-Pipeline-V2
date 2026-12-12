import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { studioTypedSourcePackageColumns, buildPresentOutputColumnPatch } from "./supabase-pipeline-reads.mjs";
import { nativeTikTokPreparationFields } from "./native-tiktok-preparation-4522.mjs";
import { ordinaryTikTokPhotoSnapshot } from "./ordinary-tiktok-photo-guard.mjs";

function pkg(n=8) {
  const clips = Array.from({length:n},(_,i)=>({
    order:i+1, media_asset_record_id:"rec"+String(i+1).padStart(14,"0"),
    google_drive_file_id:"driveFile"+String(i+1).padStart(15,"0"),
    url:"https://media.chicagoshining.com/studio/previews/lettered/rec00000000000001/"+i+".jpg",
    aspect_ratio:"9:16"
  }));
  const selected={aspect_ratio:"9:16",selected_clips:clips};
  const render=clips.map(c=>({order:c.order,mediaAssetRecordId:c.media_asset_record_id,
    googleDriveFileId:c.google_drive_file_id,url:c.url}));
  return {status:"Ready",ratio:"9:16",clip_count:n,clips,
    selected_assets_json:JSON.stringify(selected),render_clip_list_json:JSON.stringify(render)};
}
test("canonical create and sparse source package mapping retains both ordered manifests",()=>{
  const p=pkg();
  const fields={Selected_Assets_JSON:p.selected_assets_json,Render_Clip_List_JSON:p.render_clip_list_json,
    Output_Status:"Ready for Review"};
  const expected={selected_assets:JSON.parse(p.selected_assets_json),render_clip_list:JSON.parse(p.render_clip_list_json)};
  assert.deepEqual(studioTypedSourcePackageColumns(fields),expected);
  assert.deepEqual(buildPresentOutputColumnPatch({id:"rec00000000000001",fields}).body,
    {output_status:"Ready for Review",...expected});
  assert.deepEqual(studioTypedSourcePackageColumns({Output_Status:"Ready for Review"}),{});
  assert.deepEqual(studioTypedSourcePackageColumns({Selected_Assets_JSON:null}),{selected_assets:null});
  assert.throws(()=>studioTypedSourcePackageColumns({Selected_Assets_JSON:"invalid"}),/Invalid source package JSON/);
  const src=readFileSync(new URL("./supabase-pipeline-reads.mjs",import.meta.url),"utf8");
  const create=src.slice(src.indexOf("export async function syncAirtableOutputRowToSupabase"),src.indexOf('return { ok: true, mode: "create" };',src.indexOf("export async function syncAirtableOutputRowToSupabase")));
  assert.ok(create.indexOf("Object.assign(row, studioTypedSourcePackageColumns")>=0);
  assert.ok(create.indexOf("Object.assign(row, studioTypedSourcePackageColumns")<create.indexOf("await upsertChunk"));
});
test("eight exact portrait images receive technical metadata accepted by unchanged ordinary Factory guard",()=>{
  const p=pkg(), f=nativeTikTokPreparationFields(p), id="rec00000000000001", profile="rec00000000000002";
  assert.equal(f.Image_Count,8);assert.equal(f.TikTok_Draft_Type,"Photo Carousel");
  assert.equal(f.Publish_Status,"Not Ready");assert.equal(f.Auto_Publish_Enabled,false);
  const row={airtable_record_id:id,output_number:11792,platform:"TikTok",platform_output_type:"TikTok Slideshow",
    render_status:"Native Photo Route",image_output_selected:f.Image_Output_Selected,
    asset_aspect_family:f.Asset_Aspect_Family,image_count:f.Image_Count,tiktok_draft_type:f.TikTok_Draft_Type,
    thumbnail_url:"https://media.chicagoshining.com/studio/previews/thumbnails/rec00000000000001/cover-9x16.png",
    output_caption:"Caption",selected_clip_count:8,selected_assets:JSON.parse(p.selected_assets_json),
    render_clip_list:JSON.parse(p.render_clip_list_json),error_messages:{}};
  assert.ok(ordinaryTikTokPhotoSnapshot({row,profileId:profile,record:{id,fields:f}}));
  assert.equal(nativeTikTokPreparationFields(pkg(1)).TikTok_Draft_Type,"Single Photo");
});
test("missing, mismatched, duplicate, reordered or nonportrait manifests fail closed",()=>{
  const p=pkg();
  assert.equal(nativeTikTokPreparationFields({...p,selected_assets_json:null}),null);
  assert.equal(nativeTikTokPreparationFields({...p,ratio:"4:5"}),null);
  assert.equal(nativeTikTokPreparationFields({...p,clip_count:7}),null);
  assert.equal(nativeTikTokPreparationFields({...p,render_clip_list_json:JSON.stringify(JSON.parse(p.render_clip_list_json).reverse())}),null);
  const d=JSON.parse(p.selected_assets_json);d.selected_clips[1].url=d.selected_clips[0].url;
  assert.equal(nativeTikTokPreparationFields({...p,selected_assets_json:JSON.stringify(d)}),null);
  assert.equal(nativeTikTokPreparationFields(pkg(35)),null);
});
test("promotion and continuation wire technical fields before ordinary review",()=>{
  const seed=readFileSync(new URL("./worker-functions-02.mjs",import.meta.url),"utf8");
  const cont=readFileSync(new URL("./worker-functions-03.mjs",import.meta.url),"utf8");
  assert.match(seed,/nativeTikTokPreparationFields\(sourcePackage\)/);
  assert.match(seed,/nativeReady = nativePhoto && clips.length > 0 && \(!ordinaryTikTokNative \|\| Boolean\(tiktokPreparation\)\)/);
  assert.match(cont,/nativePhoto && \(sourcePackage\?\.clips \|\| \[\]\)\.length && seed.Output_Status === "Ready for Review"/);
});
