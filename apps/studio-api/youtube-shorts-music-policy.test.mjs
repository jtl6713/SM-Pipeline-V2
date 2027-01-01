import { test } from "node:test";
import assert from "node:assert/strict";
import { isYoutubeShort, shortsKnownClaimRisk, youtubeShortMusicSelectionIssue as select, youtubeShortMusicReleaseIssue as release } from "./youtube-shorts-music-policy.mjs";
const ids=["rectJvatjcniq3ufW","recGi7dAEYQpjJE1Y","rec2Tv0guQNHkcACP"];
const row=(seconds=59, audio=1)=>({
  platform:"YouTube", studio_output_type:"Short", render_total_frames:Math.round(seconds*30),
  studio_preview_url:"https://media.example/preview.mp4",final_file_url:"https://drive.google.com/file/d/exact-drive/view",
  error_messages:{Studio_Output_Directives_JSON:JSON.stringify({youtube_shorts_music_policy_version:1, video_duration_seconds:30}),
    Studio_Media_Contract_Receipt_JSON:JSON.stringify({version:1,sha256:"a".repeat(64),preview_url:"https://media.example/preview.mp4",drive_file_id:"exact-drive",
      encoded:{duration_seconds:seconds,encoded_frames:Math.round(seconds*30),audio_streams:audio},
      contract:{fps:30,frames:Math.round(seconds*30),required_audio:{music:audio>0,voiceover:false}}})}
});
test("confirmed and conservative candidate IDs excluded, exact claim-name aliases",()=>{
  for(const id of ids) assert.equal(shortsKnownClaimRisk(id),true);
  assert.equal(shortsKnownClaimRisk("","Paro (Speed up) (Speed up) - Nej'"),true);
  assert.equal(shortsKnownClaimRisk("","Clocking In - Tran Van Thanh_01"),true);
  assert.equal(shortsKnownClaimRisk("recSafe","Calm Down the River"),false);
  assert.ok(select({platform:"YouTube",output_type:"Short",video_duration_seconds:30},{record_id:ids[1]}));
  assert.equal(select({platform:"Instagram",output_type:"Reel",video_duration_seconds:80},{record_id:ids[1]}),null);
});
test("planned tail and finished baked-in audio cannot evade gate",()=>{
  assert.ok(select({platform:"YouTube",output_type:"Short",video_duration_seconds:63.1,background_music_mode:"Yes"},{rights_status:"Owned"}));
  assert.ok(select({platform:"YouTube",output_type:"Short",video_duration_seconds:70,finished_passthrough:true},{}));
});
test("actual 63.1-second encoded video is held even with nominal 30",()=>{
  assert.match(release(row(63.1)),/63.100s/);
  assert.equal(release(row(60)),null);assert.equal(release(row(59)),null);
  assert.match(release(row(60.034)),/exceeds 60/);
  assert.equal(release(row(65,0)),null);
});
test("known track held at any length pending separate verified rights",()=>{
  const r=row();r.error_messages.Selected_Music_Media_Asset_ID=ids[2];
  assert.match(release(r),/known claim-risk/);
  r.platform="Facebook";assert.equal(release(r),null);
});
test("exact receipt identity and missing proof",()=>{
  const r=row(59);r.studio_preview_url="https://media.example/new.mp4";
  assert.match(release(r),/stale encoded/);
  const old={platform:"YouTube",format:"Short"};
  assert.equal(release(old),null); // retained unmarked legacy rows are not certified
  assert.match(release({...old,render_total_frames:1893}),/missing or stale/);
});
test("shaped canonical output parity",()=>{
  const r=row(63.1);
  assert.match(release({fields:{Platform:r.platform,Studio_Output_Type:r.studio_output_type,Render_Total_Frames:r.render_total_frames,Studio_Preview_URL:r.studio_preview_url,Final_File_URL:r.final_file_url,...r.error_messages}}),/exceeds 60/);
  assert.equal(isYoutubeShort("YouTube","Short"),true);
});
