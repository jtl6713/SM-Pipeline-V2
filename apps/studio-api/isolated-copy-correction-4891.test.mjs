import test from 'node:test';
import assert from 'node:assert/strict';
import {correctOneOutput} from './isolated-copy-correction-4891.mjs';
const id='recAAAAAAAAAAAAAA',profileId='recBBBBBBBBBBBBBB';
const request=()=>({id,profileId,caption:'LA copy',hashtags:'#LosAngeles',operationId:'copy-fix-4891'});
function fixture(){
 const row={id:'00000000-0000-4000-8000-000000000001',airtable_record_id:id,profileId,updated_at:'one',final_file_url:'https://media.example/video',publish_status:'Ready to Publish',output_status:'Approved for Publishing',auto_publish_enabled:false,do_not_publish:false};
 const calls=[];
 return {row,calls,ops:{withOutputLock:async(i,fn)=>{calls.push(['lock',i]);return fn()},readOutput:async()=>({...row}),resolveProviderOutcome:async()=>({outcome:'confirmed_no_external_post'}),commitVacateAndHold:async p=>{calls.push(['commit',p]);Object.assign(row,{output_caption:p.caption,output_hashtags:p.hashtags,do_not_publish:true,auto_publish_enabled:false,review_status:'Review Sent',scheduled_post_date:null,studio_scheduled_at:null,youtube_scheduled_publish_at:null});return {status:'committed'}},readReceipt:async()=>({output_id:id,profile_id:profileId,caption:'LA copy',hashtags:'#LosAngeles',review_required:true,publishing_authorized:false})}};
}
test('ambiguous Instagram response makes no correction or schedule mutation',async()=>{const f=fixture();f.ops.resolveProviderOutcome=async()=>({outcome:'unknown'});assert.equal((await correctOneOutput({...request(),ops:f.ops})).reason,'provider_outcome_unresolved');assert.equal(f.calls.filter(x=>x[0]==='commit').length,0)});
test('changed output revision is never overwritten',async()=>{const f=fixture();let n=0;f.ops.readOutput=async()=>({...f.row,updated_at:++n===1?'one':'two'});assert.equal((await correctOneOutput({...request(),ops:f.ops})).reason,'output_changed');assert.equal(f.calls.filter(x=>x[0]==='commit').length,0)});
test('verified target is sent once to atomic vacate-and-hold for fresh review',async()=>{const f=fixture();const r=await correctOneOutput({...request(),ops:f.ops});assert.equal(r.status,'corrected_for_review');const writes=f.calls.filter(x=>x[0]==='commit');assert.equal(writes.length,1);assert.equal(writes[0][1].id,id);assert.equal(writes[0][1].expected.updated_at,'one');assert.equal(r.publishing_authorized,false)});
test('published output is never corrected by this path',async()=>{const f=fixture();f.row.published_at='2026-12-14T00:00:00Z';assert.equal((await correctOneOutput({...request(),ops:f.ops})).reason,'already_published_or_in_flight');assert.equal(f.calls.filter(x=>x[0]==='commit').length,0)});

test('automatic publication cannot be altered by this staged path',async()=>{const f=fixture();f.row.auto_publish_enabled=true;assert.equal((await correctOneOutput({...request(),ops:f.ops})).reason,'held_test_or_media_missing');assert.equal(f.calls.filter(x=>x[0]==='commit').length,0)});

test('a reported commit without a verified hold cannot be acknowledged',async()=>{const f=fixture();f.ops.commitVacateAndHold=async()=>({status:'committed'});assert.equal((await correctOneOutput({...request(),ops:f.ops})).reason,'readback_unverified')});
