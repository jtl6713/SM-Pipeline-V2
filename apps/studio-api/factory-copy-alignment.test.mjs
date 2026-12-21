import test from "node:test";
import assert from "node:assert/strict";
import {reviewFactoryOutputCopy,factoryOutageCopyRequiresReview} from "./factory-copy-alignment.mjs";
const source={id:"source-1",media_asset_record_id:"recAsset",location:"Downtown Los Angeles",description:"LA Broadway"};
const base=()=>({profileMarket:"Los Angeles",productionRequestId:"request-1",row:{output_title:"Broadway Then/Now",
  output_caption:"Broadway in Chicago",selected_assets:{selected_clips:[{source_asset_id:"source-1"}]}}});
const request=async()=>({id:"request-1",origin:"idea",master_assets:[source]});
const mismatch=async()=>({status:"confirmed_mismatch",field:"caption",reason:"Chicago copy conflicts with LA source"});
test("exact LA output with Chicago caption is stopped after contextual confirmation",async()=>{
  let seen;
  const result=await reviewFactoryOutputCopy(base(),{readRequest:request,review:async ctx=>{seen=ctx;return mismatch();}});
  assert.equal(result.status,"confirmed_mismatch");
  assert.equal(seen.assets[0].location,"Downtown Los Angeles");
});
test("valid comparisons and inconclusive or unavailable reviews remain nonblocking",async()=>{
  assert.notEqual((await reviewFactoryOutputCopy(base(),{readRequest:request,review:async()=>({status:"clear_or_uncertain"})})).status,"confirmed_mismatch");
  assert.notEqual((await reviewFactoryOutputCopy(base(),{readRequest:request,review:async()=>{throw Error("offline")}})).status,"confirmed_mismatch");
});
test("actual selected asset identity is required; no lookup for ordinary local copy",async()=>{
  const entry=base();entry.row.selected_assets.selected_clips=[{source_asset_id:"different"}];
  let called=false;
  assert.equal((await reviewFactoryOutputCopy(entry,{readRequest:request,review:async()=>{called=true}})).reason,"selected_asset_identity_unverified");
  assert.equal(called,false);
  entry.row.output_caption="Broadway in Los Angeles";
  assert.equal((await reviewFactoryOutputCopy(entry,{readRequest:()=>{throw Error("unexpected")},review:mismatch})).reason,"no_explicit_foreign_city");
});
test("finished video upload preserves its existing approval flow",async()=>{
  const result=await reviewFactoryOutputCopy(base(),{readRequest:async()=>({id:"request-1",origin:"az-finished-video",master_assets:[source]}),review:mismatch});
  assert.equal(result.reason,"request_authority_unavailable_or_finished");
});


test("separately stored output hashtags are included in the exact copy review",async()=>{
  const entry=base(); entry.row.output_caption="Broadway theater"; entry.row.output_hashtags="#Chicago";
  let seen;
  const result=await reviewFactoryOutputCopy(entry,{readRequest:request,review:async ctx=>{seen=ctx;return mismatch();}});
  assert.equal(result.status,"confirmed_mismatch");
  assert.match(seen.caption,/#Chicago/);
});

test("verified media identity can resolve a variant while contradictory identities stay unknown",async()=>{
  const entry=base();entry.row.selected_assets.selected_clips=[{source_asset_id:"variant",media_asset_record_id:"recAsset"}];
  assert.equal((await reviewFactoryOutputCopy(entry,{readRequest:request,review:mismatch})).status,"confirmed_mismatch");
  const both=async()=>({id:"request-1",origin:"idea",master_assets:[source,{id:"variant",location:"Miami"}]});
  assert.equal((await reviewFactoryOutputCopy(entry,{readRequest:both,review:mismatch})).reason,"selected_asset_identity_unverified");
});

test("source metadata changed during review cannot produce a stale block",async()=>{
  let calls=0;
  const read=async()=>({id:"request-1",origin:"idea",master_assets:[{...source,location:++calls===1?"Los Angeles":"Chicago"}]});
  assert.equal((await reviewFactoryOutputCopy(base(),{readRequest:read,review:mismatch})).reason,"source_changed_during_review");
});


test("wrong-city output title is reviewed even when caption is local",async()=>{
  const entry=base(); entry.row.output_title="Chicago theater district"; entry.row.output_caption="Explore Downtown Los Angeles";
  let seen;
  const result=await reviewFactoryOutputCopy(entry,{readRequest:request,review:async ctx=>{seen=ctx;return mismatch();}});
  assert.equal(result.status,"confirmed_mismatch");
  assert.match(seen.caption,/Chicago theater district/);
});

test("cross-city comparison title remains nonblocking when reviewer accepts it",async()=>{
  const entry=base(); entry.row.output_title="Chicago vs Los Angeles"; entry.row.output_caption="A comparison of theater districts";
  const result=await reviewFactoryOutputCopy(entry,{readRequest:request,review:async()=>({status:"clear_or_uncertain",reason:"explicit_city_comparison"})});
  assert.notEqual(result.status,"confirmed_mismatch");
});


test("city-prefixed CamelCase hashtags reach contextual review without false certainty",async()=>{
  const entry=base(); entry.row.output_title="Broadway"; entry.row.output_caption="Historic theaters"; entry.row.output_hashtags="#ChicagoTheatre";
  let seen;
  const result=await reviewFactoryOutputCopy(entry,{readRequest:request,review:async ctx=>{seen=ctx;return mismatch();}});
  assert.equal(result.status,"confirmed_mismatch");
  assert.match(seen.caption,/#ChicagoTheatre/);
  assert.notEqual((await reviewFactoryOutputCopy(entry,{readRequest:request,review:async()=>({status:"clear_or_uncertain"})})).status,"confirmed_mismatch");
});

test("unrelated lowercase hashtag suffix does not trigger city review",async()=>{
  const entry=base(); entry.row.output_title="Broadway"; entry.row.output_caption="Historic theaters"; entry.row.output_hashtags="#Chicagoan";
  assert.equal((await reviewFactoryOutputCopy(entry,{readRequest:request,review:mismatch})).reason,"no_explicit_foreign_city");
});


test("missing request location uses exact same-profile canonical media and rechecks it",async()=>{
  const mediaId="recAAAAAAAAAAAAAA", profileId="recBBBBBBBBBBBBBB";
  const entry=base(); entry.profileId=profileId; entry.row.selected_assets.selected_clips=[{source_asset_id:"source-1",media_asset_record_id:mediaId}];
  const readRequest=async()=>({id:"request-1",origin:"idea",master_assets:[{id:"source-1",media_asset_record_id:mediaId,location:""}]});
  let calls=0, seen;
  const readAsset=async()=>{calls++;return {airtable_record_id:mediaId,updated_at:"2026-12-17T00:00:00Z",metadata:{location:"Los Angeles",content_profile_airtable_id:profileId}}};
  const result=await reviewFactoryOutputCopy(entry,{readRequest,readAsset,review:async x=>{seen=x;return mismatch()}});
  assert.equal(result.status,"confirmed_mismatch"); assert.equal(seen.assets[0].location,"Los Angeles"); assert.equal(calls,2);
  assert.equal((await reviewFactoryOutputCopy(entry,{readRequest,readAsset:async()=>({airtable_record_id:mediaId,updated_at:"x",metadata:{location:"Los Angeles",content_profile_airtable_id:"different"}}),review:mismatch})).reason,"asset_location_unverified");
  let count=0;
  assert.equal((await reviewFactoryOutputCopy(entry,{readRequest,readAsset:async()=>({airtable_record_id:mediaId,updated_at:String(++count),metadata:{location:"Los Angeles",content_profile_airtable_id:profileId}}),review:mismatch})).reason,"asset_changed_during_review");
});

test("outage recovery requires fresh review for explicit foreign-city copy, including standalone hashtags",()=>{
  const entry=base();
  entry.row.output_title="K-Town Neon Night";
  entry.row.output_caption="K-Town Neon Night in Chicago";
  entry.row.output_hashtags="#Chicago #Koreatown #ChicagoNightlife";
  assert.equal(factoryOutageCopyRequiresReview(entry),true);
  entry.row.output_caption="K-Town Neon Night in Los Angeles";
  assert.equal(factoryOutageCopyRequiresReview(entry),true);
  entry.row.output_hashtags="#LosAngeles #Koreatown";
  assert.equal(factoryOutageCopyRequiresReview(entry),false);
  entry.row.output_title="Chicago vs Los Angeles";
  assert.equal(factoryOutageCopyRequiresReview(entry),true);
});
test("outage recovery does not clear missing market or copy; NYC alias and local copy remain eligible",()=>{
  assert.equal(factoryOutageCopyRequiresReview({row:{output_title:"Night"} }),true);
  assert.equal(factoryOutageCopyRequiresReview({profileMarket:"Chicago",row:{}}),true);
  assert.equal(factoryOutageCopyRequiresReview({profileMarket:"New York",row:{output_caption:"NYC at night",output_hashtags:"#NYC"}}),false);
  assert.equal(factoryOutageCopyRequiresReview({profileMarket:"Miami",row:{output_title:"Ocean Drive"}}),false);
});
