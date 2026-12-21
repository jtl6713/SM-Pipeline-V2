import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  MEDIA_METADATA_KEYS,
  mediaMetadataFromRow,
  airtableShapedLibraryAssetFromSupabase,
  airtableShapedMusicFromSupabase,
} from "./supabase-pipeline-reads.mjs";

const src = fs.readFileSync(new URL("./supabase-pipeline-reads.mjs", import.meta.url), "utf8");

function body(name) {
  const start = src.search(new RegExp(`function ${name}\\(`));
  assert.ok(start >= 0, name);
  const end = src.indexOf("\n}\n", start);
  return src.slice(start, end);
}

test("every metadata key the media shapers read is projected", () => {
  const used = new Set();
  for (const name of ["airtableShapedLibraryAssetFromSupabase", "airtableShapedMusicFromSupabase", "projectedMediaDuration"]) {
    const text = body(name);
    for (const m of text.matchAll(/\bmeta(?:\?)?\.([A-Za-z_][A-Za-z0-9_]*)/g)) used.add(m[1]);
    for (const m of text.matchAll(/\bmeta\[\s*["']([^"']+)["']\s*\]/g)) used.add(m[1]);
    assert.doesNotMatch(text, /\bmeta\[\s*[^"'\s]/, `${name} reads a computed metadata key`);
    assert.doesNotMatch(text, /\.\.\.meta\b|Object\.(keys|entries|values)\(meta\)/, `${name} reads metadata wholesale`);
  }
  const missing = [...used].filter((key) => !MEDIA_METADATA_KEYS.includes(key));
  assert.deepEqual(missing, []);
  assert.ok(used.size >= 25);
});

test("media selects never fetch the whole metadata jsonb", () => {
  const select = src.slice(src.indexOf("const MEDIA_MUSIC_SELECT = ["), src.indexOf("const MEDIA_LIBRARY_SELECT"));
  assert.doesNotMatch(select, /^\s*"metadata",/m);
  assert.match(select, /\.\.\.mediaMetadataSelectParts\(\)/);
  assert.match(src, /`\$\{MEDIA_METADATA_ALIAS\}\$\{key\}:metadata->\$\{key\}`/);
});

const fullMeta = {
  added_at: "2026-12-01T00:00:00Z", ai_tags: "bar, night", asset_description: "Bar", classification_status: "Classified",
  content_profile_airtable_id: "recAAAAAAAAAAAAAA", drive_access_status: "Public", duration_seconds: 12.5,
  music_duration_probe_v1: { duration_seconds: 12.5, drive_file_id: "drive1" }, file_size_mb: 3, google_drive_url: "https://x",
  intake_date: "2026-12-01", location: "Loop", rights_status: "Owned", search_keywords: "a b", shot_type: "Wide",
  studio_transfer_id: "ITEM4-1", subtopic: "s", time_of_day: "Night", topic: "t", visible_subjects: "people", weather: "Clear",
  exclusion_reasons: ["x"], manual_classification_json: "{}", existing_overlay_override: true,
  // Unused by the shapers; must not change the shaped result.
  artifact_lifecycle_v1: { huge: "y".repeat(5000) }, cc0_screen_4632: { a: 1 },
};
const columns = {
  airtable_record_id: "recBBBBBBBBBBBBBB", asset_name: "Bar", media_class: "Image", asset_role: "Photo",
  asset_status: "Available", active: true, do_not_use: false, studio_favorite: false, google_drive_file_id: "drive1",
  google_drive_url: null, mime_type: "image/jpeg", file_extension: "jpg", file_size_bytes: null,
  created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-02T00:00:00Z",
};
const projected = (meta) => ({ ...columns, ...Object.fromEntries(MEDIA_METADATA_KEYS.filter((k) => k in meta).map((k) => ["mk_" + k, meta[k]])) });

test("projected rows shape identically to whole-metadata rows", () => {
  for (const meta of [fullMeta, {}, { rights_status: null, duration_seconds: 0 }]) {
    const whole = { ...columns, metadata: meta };
    assert.deepEqual(airtableShapedLibraryAssetFromSupabase(projected(meta)), airtableShapedLibraryAssetFromSupabase(whole));
    assert.deepEqual(airtableShapedMusicFromSupabase(projected(meta)), airtableShapedMusicFromSupabase(whole));
  }
  const rebuilt = mediaMetadataFromRow(projected(fullMeta));
  assert.equal(rebuilt.artifact_lifecycle_v1, undefined);
  assert.equal(rebuilt.music_duration_probe_v1.drive_file_id, "drive1");
});
