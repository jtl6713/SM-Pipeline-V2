import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const source=readFileSync(new URL("./assets/factory-corrective-remix-2593.js",import.meta.url),"utf8");
const context={window:{}};vm.runInNewContext(source,context);
const ui=context.window.StudioCorrectiveRemix;
test("historical UI sends exact identity and intent without sibling or publication fields",()=>{
 const b=ui.inputFor({expected_job_id:"old",expected_updated_at:"stamp"},{reason:" restore ",voiceover:true,background_music:true,music_asset_id:"music",clips:["c1"],music:.3,ducked:.08,voice:1,ducking:true,fade:6},"nonce");
 assert.equal(b.action,"plan_corrective_remix_single");assert.equal(b.expected_job_id,"old");assert.equal(b.expected_updated_at,"stamp");assert.equal(b.reason,"restore");assert.equal(b.revision_id,"nonce");assert.equal(b.restore_original_clip_ids[0],"c1");assert.equal(b.music_asset_id,"music");assert.equal(b.mix.voice,1);
 assert.equal("schedule" in b,false);assert.equal("output_ids" in b,false);assert.equal("publish" in b,false);
 assert.equal(ui.confirmed({accepted:true,output_record_id:"one",revision_id:"nonce"},"one","nonce"),true);
 assert.equal(ui.confirmed({accepted:true,output_record_id:"other",revision_id:"nonce"},"one","nonce"),false);
 assert.equal(ui.candidate({review_status:"Approved"}),true);assert.equal(ui.candidate({review_status:"Review Sent"}),false);
});
test("corrective controls are separate from ordinary Remix",()=>{
 const html=readFileSync(new URL("./index.html",import.meta.url),"utf8");
 const release=html.match(/id="uiBuildLabel"[^>]*>\s*UI build ([^<\s]+)/)?.[1];
 assert.ok(release);
 assert.match(html,/id="creativeCorrectiveRemix"/);
 assert.match(html,new RegExp("factory-corrective-remix-2593\\.js\\?v="+release.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")));
 assert.doesNotMatch(source,/saveActiveCreative|collectCreativeSchedulePayload|approve_for_publishing/);
});
