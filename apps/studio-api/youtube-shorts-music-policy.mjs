// #6177: deterministic, destination-scoped music rights admission. No database reads.
const RISK_IDS = new Set(["rectJvatjcniq3ufW","recGi7dAEYQpjJE1Y","rec2Tv0guQNHkcACP"]);
const normalized = value => String(value || "").toLowerCase().normalize("NFKC").replace(/_\d+$/, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const RISK_NAMES = new Set([
  "i follow rivers", "i follow rivers the magician remix", "i follow rivers the magician remix lykke li",
  "paro speed up speed up", "paro speed up speed up nej", "paro speed up", "paro speed up nej",
  "calm down", "calm down rema selena gomez", "clocking in", "clocking in tran van thanh"
]);
export function shortsKnownClaimRisk(id, name) {
  return RISK_IDS.has(String(id || "").trim()) || RISK_NAMES.has(normalized(name));
}
export function isYoutubeShort(platform, type) {
  return normalized(platform) === "youtube" && ["short","shorts","youtube short","youtube shorts"].includes(normalized(type));
}
const reason = detail => "YouTube Short music rights (#6177): " + detail;
const obj = raw => { try { return typeof raw === "string" ? JSON.parse(raw) : (raw || {}); } catch { return {}; } };
const positive = v => Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0;
const idOf = v => Array.isArray(v) ? idOf(v[0]) : String(v?.id || v || "").trim();
export function youtubeShortMusicSelectionIssue(effective, music, explicitId = "") {
  if (!isYoutubeShort(effective?.platform, effective?.output_type)) return null;
  if (shortsKnownClaimRisk(explicitId) || shortsKnownClaimRisk(music?.record_id,music?.name))
    return reason("known claim-risk recording; select verified cleared audio or obtain documented owner clearance before a <=59-second edit.");
  if (positive(effective.video_duration_seconds)>60 && (effective.finished_passthrough || String(effective.background_music_mode).toLowerCase()==="yes"))
    return reason("planned or measured video exceeds 60 seconds; verified long-format audio clearance is required. Imported Owned labels do not establish clearance.");
  return null;
}
// Use the canonical row or the existing Airtable-shaped projection, never a client-supplied approval flag.
export function youtubeShortMusicReleaseIssue(row) {
  const fields = row?.fields || row || {};
  const bag = obj(row?.error_messages || fields.error_messages);
  const read = (key,col) => fields[key] ?? row?.[col] ?? bag[key];
  const snapshot = obj(read("Studio_Output_Directives_JSON","studio_output_directives_json"));
  if (!isYoutubeShort(read("Platform","platform"),read("Studio_Output_Type","studio_output_type") || read("Format","format") || snapshot.output_type)) return null;
  const music = snapshot.preferred_music || {};
  const selected = idOf(read("Selected_Music_Media_Asset_ID","selected_music_media_asset_id"));
  const preferred = idOf(read("Preferred_Music_Media_Asset_ID","preferred_music_media_asset_id"));
  if ([selected,preferred,music.record_id].some(id=>shortsKnownClaimRisk(id)) || shortsKnownClaimRisk("",music.name))
    return reason("known claim-risk recording; do not release or resubmit without documented clearance.");
  const proof = obj(read("Studio_Media_Contract_Receipt_JSON","studio_media_contract_receipt_json"));
  const preview = read("Studio_Preview_URL","studio_preview_url");
  const final = String(read("Final_File_URL","final_file_url") || "");
  const frames = positive(read("Render_Total_Frames","render_total_frames"));
  const valid = proof.version===1 && /^[a-f0-9]{64}$/.test(String(proof.sha256||"")) && !!preview && proof.preview_url===preview
    && !!proof.drive_file_id && final.includes("/"+proof.drive_file_id+"/") && !!proof.encoded && !!proof.contract
    && positive(proof.encoded.duration_seconds)>0 && positive(proof.encoded.encoded_frames)>0 && positive(proof.contract.fps)>0
    && (!frames || frames===positive(proof.contract.frames));
  // New work must have an encoded receipt. Historic unmarked work with evidence of an overlength or soundtrack is also held.
  // Unmarked legacy work without those signals is not certified by this guard; retain prior eligibility and reconcile separately.
  if (!valid) {
    const planned = Math.max(positive(snapshot.video_duration_seconds),positive(read("Studio_Effective_Video_Duration_Seconds","studio_effective_video_duration_seconds")),frames/30);
    if (snapshot.youtube_shorts_music_policy_version===1 || planned>60 || selected || preferred || music.record_id)
      return reason("missing or stale encoded-duration/audio evidence; verify the exact current media before release.");
    return null;
  }
  const actual = Math.max(positive(proof.encoded.duration_seconds),positive(proof.encoded.encoded_frames)/positive(proof.contract.fps));
  if (actual<=60) return null;
  // Only an encoded audio-free file is unambiguously safe in this initial gate.
  // A long audio-bearing file needs a separate verified clearance bound to its exact bytes;
  // existing catalog labels and a renderer's requested music flag are not sufficient.
  if (proof.encoded.audio_streams===0 && proof.contract.required_audio?.music===false && proof.contract.required_audio?.voiceover===false) return null;
  return reason("encoded video exceeds 60 seconds ("+actual.toFixed(3)+"s) with audio or uncertain audio provenance; select an authorized shorter edit or verify long-format rights.");
}
