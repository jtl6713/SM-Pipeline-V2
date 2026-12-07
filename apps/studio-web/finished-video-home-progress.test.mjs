import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const js=readFileSync(new URL('./assets/app-item4-1008.js',import.meta.url),'utf8');
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const css=readFileSync(new URL('./assets/finished-upload-contrast-0927.css',import.meta.url),'utf8');
const slice=(a,b)=>js.slice(js.indexOf('  function '+a+'('),js.indexOf('  function '+b+'('));
const ctx=vm.createContext({item4AssetLooksLikeVideo:a=>a.media_kind==='video',outputHasLivePostUrl:a=>Boolean(a.platform_post_url)});
vm.runInContext(slice('azVerifiedUpload','setAzFinishedProgress')+slice('azDestinationStatus','restoreAzFinishedProgress'),ctx);
test('transfer percentage never implies persisted source',()=>{
  assert.equal(ctx.azUploadProgressView({size:100,sent:0},'ingesting').pct,0);
  assert.equal(ctx.azUploadProgressView({size:100,sent:76},'ingesting').pct,76);
  assert.match(ctx.azUploadProgressView({size:100,sent:100},'saving').summary,/awaiting saved-source confirmation/);
  assert.equal(ctx.azUploadProgressView({size:100,sent:100,verified:true},'compressing').summary,'100% uploaded');
});
test('multipart pending is not a saved upload even with timestamp',()=>{
  assert.equal(ctx.azVerifiedUpload({assets:[{media_kind:'video',upload_status:'multipart_pending',uploaded_at:'2026-12-06'}]}),null);
  assert.ok(ctx.azVerifiedUpload({assets:[{media_kind:'video',upload_status:'complete'}]}));
});
test('destination labels distinguish approval, schedule, draft and actual publication',()=>{
  assert.equal(ctx.azDestinationStatus({studio_state:'Ready for Review'}),'Awaiting approval');
  assert.equal(ctx.azDestinationStatus({studio_state:'Scheduled'}),'Scheduled');
  assert.equal(ctx.azDestinationStatus({platform:'TikTok',studio_state:'Draft Delivered'}),'TikTok draft / manual action');
  assert.equal(ctx.azDestinationStatus({publish_status:'Failed'}),'Needs attention');
  assert.notEqual(ctx.azDestinationStatus({studio_state:'Published',publish_status:'Published'}),'Published');
  assert.equal(ctx.azDestinationStatus({studio_state:'Published',publish_status:'Published',published_at:'2026-12-06'}),'Published');
  assert.equal(ctx.azDestinationStatus(null),'Awaiting output confirmation');
});
test('real byte callbacks update accessible Home bar and failed intake does not report success',()=>{
  assert.match(js,/azUploadProgress\.sent = Math\.max\(0, Math\.min\(file\.size, Number\(sentBytes\)/);
  assert.match(js,/!uploadResult\?\.ok \|\| !azUploadProgress\?\.verified/);
  assert.match(html,/<progress id="azFinishedUploadBar" max="100" value="0"/);
  assert.match(css,/#azFinishedDrop #azFinishedMessage:not\(:empty\)\{color:/);
});
test('reload checks profile, exact request, exact output, and does not trust cached completion',()=>{
  assert.match(js,/saved\?\.profile === selectedProfileId/);
  assert.match(js,/parent\?\.id !== id/);
  assert.match(js,/data\?\.output\?\.id === links\[0\]/);
  assert.match(js,/\.\.\.saved, verified: false, checkedAt: null/);
  assert.match(js,/generation !== azStatusPollGeneration/);
});

test('MAE display distinguishes preparation, actual booking and manual approval',()=>{
  assert.equal(ctx.azDestinationStatus({studio_state:'Ready for Review'},'mae'),'Preparing for MAE');
  assert.equal(ctx.azDestinationStatus({studio_state:'Approved',publish_status:'Ready to Schedule'},'mae'),'Approved — awaiting scheduling');
  assert.equal(ctx.azDestinationStatus({studio_state:'Approved',publish_status:'Ready to Schedule',scheduled_post_date:'2026-12-08T14:00:00Z'},'mae'),'Scheduled');
  assert.equal(ctx.azDestinationStatus({studio_state:'Scheduled'},'mae'),'Approved — awaiting scheduling');
  assert.equal(ctx.azDestinationStatus({studio_state:'Ready for Review'},'approval'),'Awaiting approval');
});

test('MAE group completion requires durable scheduling receipt, not a partial output list',()=>{
  assert.match(js,/const groupConfirmed = mode !== "mae" \|\| \/az-mae-scheduled=/);
  assert.match(js,/groupConfirmed && states\.length && states\.every\(s => s === "Scheduled" \|\| s === "Published"\)/);
  assert.equal(ctx.azDestinationStatus({studio_state:'Scheduled',publish_status:'Publishing',scheduled_post_date:'2026-12-08T14:00:00Z'},'mae'),'Publishing');
});
