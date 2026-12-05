import assert from "node:assert/strict";
import test from "node:test";
import {
  NYC_AMBIGUOUS_DISPATCH_IDS,
  NYC_AMBIGUOUS_DISPATCH_RECEIPT,
  nycAmbiguousDispatchEvidence,
  nycAmbiguousDispatchQuery,
} from "./nyc-ambiguous-dispatch-mae.mjs";
import { scheduleMissClass, commitScheduleMiss } from "./ordinary-missing-reservation.mjs";
import { runExpiredHoldRebook } from "./schedule-miss-rebook.mjs";

const NOW = Date.parse("2026-12-05T14:00:00.000Z");
const PROFILE = "recgtK8Z7eNADNtVy";
const PROFILE_UUID = "63c2e81b-0cd1-423d-a033-11366e69bdee";

function entryFor(n, overrides = {}) {
  const fixtures = {
    7841: {
      rid: "recZ4N4wlmbX4AIOa", platform: "Instagram", type: "Instagram Reel",
      content: "recERUh2cykIOpXrY", due: "2026-12-04T16:30:00.000Z",
      dispatch: "2026-10-20T17:20:08.419Z", review: "2026-10-20T17:20:03.476Z",
      final: "https://drive.google.com/file/d/1QFchjA2EFeq5rIEf6biVTlDLMue1Ls3w/view",
    },
    7849: {
      rid: "recb8w8x9xnZSeSIp", platform: "Instagram", type: "Instagram Reel",
      content: "rec9WOj2HBB0WSE5A", due: "2026-12-03T21:30:00.000Z",
      dispatch: "2026-10-20T17:17:17.972Z", review: "2026-10-20T17:17:14.073Z",
      final: "https://drive.google.com/file/d/1rb1DpaHZQOSANzyLiANFTV-24czm5HHV/view",
    },
    7851: {
      rid: "reckQsaFvpCaYssCC", platform: "YouTube", type: "YouTube Short",
      content: "rec9WOj2HBB0WSE5A", due: "2026-12-02T10:30:00.000Z",
      dispatch: "2026-10-20T17:20:00.756Z", review: "2026-10-20T17:19:44.128Z",
      final: "https://drive.google.com/file/d/1rb1DpaHZQOSANzyLiANFTV-24czm5HHV/view",
    },
    7869: {
      rid: "reckGYeM93u3vGchi", platform: "Facebook", type: "Facebook Reel",
      content: "recBy944iD464It3Q", due: "2026-12-03T16:30:00.000Z",
      dispatch: "2026-10-20T17:21:05.138Z", review: "2026-10-20T17:21:00.938Z",
      final: "https://drive.google.com/file/d/1Nk2yo9lMOlWStGSMo1sIk9xfLJdsC3nl/view",
    },
  };
  const x = fixtures[n];
  const bag = {
    Studio_Publish_Dispatch_Count: 1,
    Studio_Publish_Dispatch_At: x.dispatch,
    Review_Decision_At: x.review,
  };
  const row = {
    id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    airtable_record_id: x.rid,
    output_number: n,
    platform: x.platform,
    platform_output_type: x.type,
    content_item_airtable_id: x.content,
    content_profile_id: PROFILE_UUID,
    render_status: "Rendered",
    final_file_url: x.final,
    do_not_publish: false,
    auto_publish_enabled: true,
    publish_method: "Automated",
    review_status: "Approved",
    output_status: "Approved for Publishing",
    publish_status: "Ready to Schedule",
    scheduled_post_date: x.due,
    updated_at: "2026-10-20T06:21:23.273Z",
    error_messages: bag,
    ...overrides.row,
  };
  return {
    profileId: PROFILE,
    profileUuid: PROFILE_UUID,
    profileTimeZone: "America/New_York",
    record: { id: x.rid, fields: { ...bag, ...(overrides.fields || {}) } },
    row,
  };
}

test("exact NYC ambiguous-dispatch fingerprints are eligible for schedule-miss", () => {
  for (const n of [7841, 7849, 7851, 7869]) {
    const entry = entryFor(n);
    const evidence = nycAmbiguousDispatchEvidence(entry, NOW);
    assert.equal(evidence?.kind, "allowlisted");
    const miss = scheduleMissClass(entry, NOW);
    assert.equal(miss.ok, true);
    assert.equal(miss.kind, "ambiguous_dispatch_allowlist");
    assert.equal(miss.approval.kind, "allowlisted");
  }
});

test("remote identity or factory receipt blocks the allowlist", () => {
  const remote = entryFor(7841);
  remote.row.error_messages.Instagram_Reel_Container_ID = "1789";
  assert.equal(nycAmbiguousDispatchEvidence(remote, NOW), null);
  assert.equal(scheduleMissClass(remote, NOW).reason, "provider_attempt_requires_reconciliation");

  const factory = entryFor(7869);
  factory.row.error_messages.SM_Factory_Supabase_Approval_Receipt = { authority: "supabase" };
  assert.equal(nycAmbiguousDispatchEvidence(factory, NOW), null);
});

test("changed fingerprint or future due blocks the allowlist", () => {
  const moved = entryFor(7851, { row: { scheduled_post_date: "2026-12-10T10:30:00.000Z" } });
  assert.equal(nycAmbiguousDispatchEvidence(moved, NOW), null);
  const future = entryFor(7849);
  assert.equal(nycAmbiguousDispatchEvidence(future, Date.parse("2026-12-01T00:00:00.000Z")), null);
});

test("commitScheduleMiss clears dispatch and stamps allowlist receipt", async () => {
  const entry = entryFor(7841);
  const writes = [];
  const lane = {
    ok: true,
    lane: { content_profile_id: PROFILE, platform: "instagram" },
    recent_reservations: [],
    lock: { owner_operation_id: null, state: "Released" },
  };
  const booked = await commitScheduleMiss({}, entry, lane, {
    nowMs: NOW,
    rest: async (query, options) => {
      if (options?.method === "PATCH") {
        writes.push(options.body);
        return [{ ...entry.row, ...options.body, error_messages: options.body.error_messages }];
      }
      if (String(query).includes("scheduled_post_date=gt.")) return [];
      if (String(query).includes("select=id,airtable_record_id")) {
        const body = writes[writes.length - 1];
        return [{
          id: entry.row.id,
          airtable_record_id: entry.row.airtable_record_id,
          scheduled_post_date: body.scheduled_post_date,
          studio_scheduled_at: body.studio_scheduled_at,
          youtube_scheduled_publish_at: body.youtube_scheduled_publish_at,
          published_at: null,
          platform_post_url: null,
          error_messages: body.error_messages,
        }];
      }
      return [];
    },
    atomic: async (_env, _op, callbacks) => {
      const plan = await callbacks.plan({ occupied_reservations: [] });
      const written = await callbacks.write(plan);
      await callbacks.verify(written, plan);
      return { ok: true };
    },
  });
  assert.equal(booked.ok, true);
  assert.equal(booked.kind, "ambiguous_dispatch_allowlist");
  assert.equal(writes.length, 1);
  assert.equal(writes[0].error_messages.Studio_Publish_Dispatch_Count, 0);
  assert.equal(writes[0].error_messages.Studio_Publish_Dispatch_Note, "");
  assert.equal(writes[0].error_messages.Studio_Publish_Dispatch_At, "");
  assert.equal(writes[0].error_messages[NYC_AMBIGUOUS_DISPATCH_RECEIPT].state, "committed");
  assert.equal(writes[0].error_messages[NYC_AMBIGUOUS_DISPATCH_RECEIPT].owner_directive, "owner_chat_resolve_2026-12-05");
  assert.ok(Date.parse(writes[0].scheduled_post_date) > NOW);
});

test("schedule-miss cron prefers allowlisted NYC ambiguous rows before galleries", async () => {
  const queries = [];
  const current = entryFor(7841);
  let saved = null;
  let gallerySeen = false;
  const result = await runExpiredHoldRebook({ STUDIO_MEDIA: {} }, {
    now: () => NOW,
    sourceOk: () => true,
    rest: async (query, options) => {
      queries.push(String(query));
      if (options?.method === "PATCH") {
        saved = { ...current.row, ...options.body, error_messages: options.body.error_messages };
        return [saved];
      }
      if (String(query).includes("select=id,airtable_record_id")) {
        return [{
          id: current.row.id,
          airtable_record_id: current.row.airtable_record_id,
          scheduled_post_date: saved.scheduled_post_date,
          studio_scheduled_at: saved.studio_scheduled_at,
          youtube_scheduled_publish_at: saved.youtube_scheduled_publish_at,
          published_at: null,
          platform_post_url: null,
          error_messages: saved.error_messages,
        }];
      }
      if (String(query).includes("held%20until") || String(query).includes("scheduled-hold")) return [];
      if (String(query).includes("airtable_record_id=in.") && String(query).includes("recTaV6Xg4MkJCqwK")) {
        return [];
      }
      if (String(query).includes("airtable_record_id=in.") && String(query).includes("recNcPJ2XnzJq7Zo2")) {
        return [];
      }
      if (String(query).includes("airtable_record_id=in.") && String(query).includes("reczrPYhxyLKkip6k")) {
        return [];
      }
      if (String(query).includes("airtable_record_id=in.")) {
        assert.ok(NYC_AMBIGUOUS_DISPATCH_IDS.every((id) => String(query).includes(id)));
        return [{ airtable_record_id: "recZ4N4wlmbX4AIOa" }];
      }
      if (String(query).includes("Native%20Photo%20Route")) {
        gallerySeen = true;
        return [{ airtable_record_id: "recGALLERYXXXXXXX" }];
      }
      return [];
    },
    read: async () => current,
    lock: async (_id, fn) => fn(),
    reservation: async () => ({
      ok: true,
      lane: { content_profile_id: PROFILE, platform: "instagram" },
      recent_reservations: [],
      lock: { owner_operation_id: null, state: "Released" },
    }),
    atomic: async (_env, args, callbacks) => {
      assert.equal(args.operation_id, "nyc-ambiguous-dispatch:recZ4N4wlmbX4AIOa");
      const plan = await callbacks.plan({ occupied_reservations: [] });
      const written = await callbacks.write(plan);
      await callbacks.verify(written, plan);
      return { ok: true };
    },
  });
  assert.equal(result.status, "reservation_committed");
  assert.equal(result.kind, "ambiguous_dispatch_allowlist");
  assert.equal(result.output_record_id, "recZ4N4wlmbX4AIOa");
  assert.equal(gallerySeen, false);
  assert.ok(queries.some((q) => q.includes("airtable_record_id=in.")));
  assert.equal(nycAmbiguousDispatchQuery(NOW).includes("recZ4N4wlmbX4AIOa"), true);
});

const NEW_NOW=Date.parse("2026-12-05T17:00:00.000Z");
function newMiss(n) {
  const yt=n===7592;
  const rid=yt?"rec99SXAXwxbqT7Mz":"recO9rgm7IHHqVVZx";
  const final=yt?"https://drive.google.com/file/d/1EYQwEf7EKzmmAjlCbdPlP05K1lmD3j6T/view":"https://drive.google.com/file/d/1_wt4iX8qD3l_nGXyXuSMBkWDPcgwUtrB/view";
  const preview=yt?"https://media.chicagoshining.com/studio/previews/rec9Aimwz4BrUcC0c/jobs/job-20261020035457-12398606.mp4":"https://media.chicagoshining.com/studio/previews/recO9rgm7IHHqVVZx/current.mp4";
  const due="2026-12-05T16:30:00.000Z";
  const bag=yt?{Review_Decision_At:"2026-10-20T20:59:02.688Z",Studio_Publish_Dispatch_At:"2026-10-20T20:59:14.662Z",Studio_Publish_Dispatch_Count:1,YouTube_Upload_Status:"Ready",YouTube_Package_Status:"Ready",Publish_Started_At:"2026-10-20T20:59:08.000Z",Last_Publish_Attempt_At:"2026-10-20T20:59:08.000Z"}:{Review_Decision_At:"2026-10-06T12:44:00.000Z"};
  const e=entryFor(7841,{row:{airtable_record_id:rid,output_number:n,platform:yt?"YouTube":"Instagram",platform_output_type:yt?"YouTube Short":"Instagram Reel",content_item_airtable_id:yt?"recCCGDX5BGH8KoGB":"recQToNQy4CcfFq5l",final_file_url:final,studio_preview_url:preview,publish_asset_url:yt?preview:null,scheduled_post_date:due,studio_scheduled_at:yt?null:due,youtube_scheduled_publish_at:yt?due:null,youtube_stage:yt?"YT1":null,error_messages:bag}});
  e.record={id:rid,fields:{...bag}};
  return e;
}

test("exact two newly missed NYC outputs qualify only for schedule-only MAE",()=>{
  for(const n of [1768,7592]){
    const entry=newMiss(n);
    const evidence=nycAmbiguousDispatchEvidence(entry,NEW_NOW);
    assert.equal(evidence?.kind,"allowlisted");
    assert.equal(evidence.receipt.provider_retry_authorized,false);
    assert.equal(evidence.receipt.historical_nonpublication_proved,false);
    assert.equal(scheduleMissClass(entry,NEW_NOW).ok,true);
    assert.equal(nycAmbiguousDispatchEvidence(entry,NEW_NOW-3600000),null);
    entry.row.error_messages.Platform_Post_ID="native-remote";
    assert.equal(nycAmbiguousDispatchEvidence(entry,NEW_NOW),null);
  }
  const e=newMiss(7592);
  e.record.fields.Studio_Publish_Dispatch_Note="skipped: youtube_handoff_not_due";
  e.record.fields.Publish_Attempt_Count=2;
  assert.equal(nycAmbiguousDispatchEvidence(e,NEW_NOW)?.receipt.original_native_attempt_count,2);
  e.record.fields.YouTube_Response_JSON=JSON.stringify({video_id:"remote"});
  assert.equal(nycAmbiguousDispatchEvidence(e,NEW_NOW),null);
});

test("new NYC pair cannot reserve if initial fence exists or cannot be read",async()=>{
  const current=newMiss(1768);
  for(const media of [{head:async()=>({})},{}]){
    let writes=0;
    const result=await runExpiredHoldRebook({STUDIO_MEDIA:media},{
      now:()=>NEW_NOW,sourceOk:()=>true,
      rest:async(q,o)=>{if(o?.method==="PATCH")writes++;return String(q).includes("recO9rgm7IHHqVVZx")?[{airtable_record_id:current.row.airtable_record_id}]:[];},
      read:async()=>current,lock:async(_id,fn)=>fn(),
      reservation:async()=>{throw Error("must not reach reservation");},
    });
    assert.equal(writes,0);
    assert.notEqual(result.status,"reservation_committed");
  }
});

test("new multi-profile cohort requires exact historical qualification and rejects foreign owner",()=>{
  const e=entryFor(7841,{row:{
    output_number:7234,airtable_record_id:"recNodOWl46u3DttX",platform:"YouTube",platform_output_type:"YouTube Short",
    content_item_airtable_id:"recBoQuomXt7Y2C9L",scheduled_post_date:"2026-12-05T16:30:00.000Z",youtube_scheduled_publish_at:"2026-12-05T16:30:00.000Z",
    final_file_url:"https://drive.google.com/file/d/1AgkinsKx62c2ZTCBHR_rQMBuQTkDTDjO/view",
    studio_preview_url:"https://media.chicagoshining.com/studio/previews/recxKZx9DEk7iHFBF/jobs/job-20261020015128-4662535d.mp4",
    publish_asset_url:"https://media.chicagoshining.com/studio/previews/recxKZx9DEk7iHFBF/jobs/job-20261020015128-4662535d.mp4",youtube_stage:"YT1",
    error_messages:{Review_Decision_At:"2026-10-20T14:28:36.445Z",Studio_Publish_Dispatch_At:"2026-10-20T14:29:02.846Z",Studio_Publish_Dispatch_Count:1,YouTube_Upload_Status:"Ready",YouTube_Package_Status:"Ready",Publish_Started_At:"2026-10-20T14:28:49.000Z",Last_Publish_Attempt_At:"2026-10-20T14:28:49.000Z"}
  }});
  e.profileId="recpNlNn6U6eq0M9r";
  e.record={id:e.row.airtable_record_id,fields:e.row.error_messages};
  const now=Date.parse("2026-12-05T18:00:00Z");
  assert.equal(nycAmbiguousDispatchEvidence(e,now),null);
  e.row.error_messages.Studio_3096_Historical_Qualification={version:"3096-historical-qualification-v1",output_record_id:e.record.id,profile_record_id:e.profileId,original_scheduled_at:e.row.scheduled_post_date,original_approval_at:e.row.error_messages.Review_Decision_At,media:{final_file_url:e.row.final_file_url,studio_preview_url:e.row.studio_preview_url},technical:{full_decode:true,source_ownership:true,geometry_duration_audio:true,original_approved_revision:true,sha256:["a".repeat(64)]},workflow_run:"47545143979"};
  assert.equal(nycAmbiguousDispatchEvidence(e,now)?.receipt.profile_record_id,e.profileId);
  assert.equal(scheduleMissClass(e,now).ok,true);
  e.profileId=PROFILE;
  assert.equal(nycAmbiguousDispatchEvidence(e,now),null);
  e.profileId="recpNlNn6U6eq0M9r";
  e.row.error_messages.YouTube_Upload_Job_ID="remote-job";
  assert.equal(nycAmbiguousDispatchEvidence(e,now),null);
});
