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

test('4296 MAE progress requires a real booked date and keeps old approval distinct',()=>{
  assert.equal(ctx.azStoredPublishMode('origin=az-finished-video; az-publish-mode=mae; az-mae-authorized=1'),'mae');
  assert.equal(ctx.azStoredPublishMode('az-publish-mode=mae'),'invalid');
  assert.equal(ctx.azStoredPublishMode('az-publish-mode=mae; az-mae-authorized=1; az-publish-mode=immediate'),'invalid');
  assert.equal(ctx.azDestinationStatus({studio_state:'Ready for Review'},'mae'),'Preparing for MAE scheduling');
  assert.equal(ctx.azDestinationStatus({studio_state:'Scheduled'},'mae'),'Awaiting verified schedule');
  assert.equal(ctx.azDestinationStatus({studio_state:'Scheduled',scheduled_post_date:'2027-01-01T16:00:00Z'},'mae'),'Scheduled');
});

test('cancelled restored request clears only its pointer and unlocks upload', async()=>{
  const classes=new Set(['is-busy']); const removed=[]; let message='';
  const nodes={azFinishedDrop:{hidden:false,classList:{remove:x=>classes.delete(x)}},azFinishedDestinations:{replaceChildren(){}}};
  const tracking={requestId:'rec2Gnk1EiGSfrcQY',profile:'chicago',intakeActive:false};
  const context=vm.createContext({azUploadProgress:tracking,selectedProfileId:'chicago',azStatusPollGeneration:1,
    document:{hidden:false,querySelector:()=>true},$:id=>nodes[id],
    api:async path=>path.includes('/outputs')?{production_request:{id:tracking.requestId,request_status:'Cancelled',production_notes:'origin=az-finished-video'},records:[]}:{assets:[]},
    stopAzFinishedProgressPolling(){},azProgressStorageKey:p=>'progress:'+p,localStorage:{removeItem:k=>removed.push(k)},
    setAzFinishedProgress(){},setAzFinishedMessage:m=>message=m});
  const poll=js.slice(js.indexOf('  async function pollAzFinishedProgress('),js.indexOf('  function startAzFinishedProgressPolling('));
  vm.runInContext(poll,context); await context.pollAzFinishedProgress(1);
  assert.equal(context.azUploadProgress,null);assert.equal(classes.has('is-busy'),false);
  assert.deepEqual(removed,['progress:chicago']);assert.match(message,/cancelled/);
});
