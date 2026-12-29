import test from "node:test";
import assert from "node:assert/strict";
import { platformOutputSeedFields } from "./worker-functions-02.mjs";

const clip = (i) => ({ order: i, mediaAssetRecordId: `recFAMILY000000${i}`.slice(0, 17).padEnd(17, "0"), googleDriveFileId: `drive-file-number-000${i}`,
  url: `https://media.chicagoshining.com/studio/previews/item4/x/${i}.jpg`, aspect_ratio: "9:16" });
const seed = (Request_Status) => {
  const clips = [1, 2, 3, 4, 5].map(clip);
  return platformOutputSeedFields({ id: "recKubrt9COX2Hipt", fields: {} },
    { id: "recjWCk7CQglrrpQe", fields: { Request_Status, Production_Notes: "[render-settings] preset=auto" } }, { id: "recOUTPUTROW00001", fields: {} },
    { platform: "TikTok", output_type: "Multi-Photo", route: {}, voiceover_mode: "Yes", background_music_mode: "Yes" },
    { status: "Ready", ratio: "9:16", clip_count: 5, clips, total_frames: 450,
      selected_assets_json: JSON.stringify({ aspect_ratio: "9:16", selected_clips: clips }), render_clip_list_json: JSON.stringify(clips),
      plan_item: { mapping_type: "TikTok Slideshow", format: "Photo Set", aspect_ratio: "9:16" } });
};

test("a photo-ready TikTok post waits for its whole set before review", () => {
  const first = seed("Submitted");
  assert.equal(first.Output_Status, "In Production"); assert.equal(first.Render_Status, "Native Photo Route");
  assert.equal(first.Publish_Status, "Not Ready"); assert.equal(first.Auto_Publish_Enabled, false);
  assert.equal(seed("Promoted").Output_Status, "Ready for Review");
});
