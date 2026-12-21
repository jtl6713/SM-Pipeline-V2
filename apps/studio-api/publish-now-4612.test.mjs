import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { scheduleStudioPublishOutput } from "./worker-functions-04.mjs";
import { explicitPublishNowReceiptAligned,PUBLISH_NOW_RECEIPT,commitCanonicalPublishNowPatch,publishNowReceipt } from "./publish-now-command.mjs";
import {freshVideoRecordGate,freshVideoReservationMatches} from "./staged-fresh-video-policy.mjs";

const source = readFileSync(new URL("./worker-functions-04.mjs", import.meta.url), "utf8");
const start = source.indexOf("export async function scheduleStudioPublishOutput(");
const end = source.indexOf("/*__STUDIO_WORKER_END:scheduleStudioPublishOutput__*/", start);
assert.ok(start >= 0 && end > start);


const id = "recRjWGeVnjuACJeN";
const profileId="recT2rbKX3MF7cVFU", actor="recaKAksAFrEv21RO";
const future = new Date(Date.now() + 86400000).toISOString();
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function fixture({ atomic = true, platform = "Instagram", format = "Story", dispatch = {ok:true,target:"AP1-IGS"}, overrides = {}, overwrite = false, laneSnapshot = undefined } = {}) {
  const prior = new Date(Date.now() + 20 * 86400000).toISOString();
  let row = {id, fields: {
    Platform: platform, Platform_Output_Type:format==="Story"?"Instagram Story":"Instagram Reel", Studio_Output_Type: format, Format: format, Content_Item: ["recParent00000001"], Content_Profile:[profileId], Output_ID:12782,
    Review_Status: "Approved", Output_Status: "Approved for Publishing", Publish_Status: "Ready to Publish",
    Scheduled_Post_Date: prior, Studio_Scheduled_At: prior, Auto_Publish_Enabled: true,
    Output_Caption: "approved caption", Final_File_URL: "https://example.invalid/video.mp4",
    Publish_Asset_URL: "https://example.invalid/video.mp4", Do_Not_Publish: false,
    ...overrides
  }};
  let writes = 0, sends = 0, reads = 0, occupancy = 0;
  let dispatched, reservationArgs;
  const clone = value => structuredClone(value);
  const f = (r, k) => r?.fields?.[k];
  const deps = {
    HttpError, f,
    airtableFetch: async (_env, _table, outputId, options) => {
      assert.equal(outputId, id);
      if (options?.method === "PATCH") {
        writes++;
        const {fields} = JSON.parse(options.body);
        row.fields = {...row.fields, ...fields};
        return {id, fields: clone(fields)}; // Canonical adapter returns sparse PATCH.
      }
      return clone(row);
    },
    scheduleReservationAuthorityEnabled: () => atomic,
    scheduleReservationLaneEnabled: () => atomic,
    item4ProductionProfileRecord: async () => ({id:profileId}),
    resolveWorkingContentProfile: async (_env,_auth,id) => ({id}),
    readScheduleReservationLane: async () => laneSnapshot===undefined?({ok:true,lane:{content_profile_id:profileId,platform:platform.toLowerCase()},recent_reservations:[]}):clone(laneSnapshot),
    studioScheduleTimeZoneForRecord: async () => "America/Chicago",
    studioFirstLinkedId: ids => ids?.[0],
    studioInvalidateOccupiedScheduleCache: () => {},
    studioOccupiedSchedulesOrEmpty: async () => { occupancy++; return {}; },
    studioOccupiedForPlatform: () => [],
    studioPublishScheduleFields: ({scheduled_post_date}, record) => {
      const iso = scheduled_post_date === "immediate" ? new Date().toISOString() : scheduled_post_date;
      return {Scheduled_Post_Date: iso, Publish_Status:"Ready to Publish",
        ...(record.fields.Platform === "YouTube" ? {YouTube_Scheduled_Publish_At:iso} : {})};
    },
    runAtomicScheduleTransaction: async (_env, _args, callbacks) => {
      reservationArgs=_args;
      const plan = await callbacks.plan({occupied_reservations:[]});
      const written = await callbacks.write(plan, {});
      await callbacks.verify(written, plan);
      await callbacks.afterCommit(written, plan);
      return {value:written};
    },
    maeVerifiedScheduleRecord: async () => ({id, fields: {
      Platform: row.fields.Platform, Scheduled_Post_Date: row.fields.Scheduled_Post_Date,
      Studio_Scheduled_At: row.fields.Studio_Scheduled_At, YouTube_Scheduled_Publish_At: row.fields.YouTube_Scheduled_Publish_At,
      Review_Status: row.fields.Review_Status, Output_Status: row.fields.Output_Status, Publish_Status:row.fields.Publish_Status
    }}), // deliberately no caption/media/auto flag
    commitCanonicalPublishNowPatch,
    notifyStudioProfileSummary:async()=>{},studioInvalidateHotReads:()=>{},
    supabaseRest:async(_env,q,opts={})=>{
      const f=row.fields;
      const canonical={id:"fixture-row-uuid",airtable_record_id:id,platform:f.Platform,platform_output_type:f.Platform_Output_Type,
        review_status:f.Review_Status,output_status:f.Output_Status,publish_status:f.Publish_Status,do_not_publish:f.Do_Not_Publish,
        auto_publish_enabled:f.Auto_Publish_Enabled,scheduled_post_date:f.Scheduled_Post_Date,studio_scheduled_at:f.Studio_Scheduled_At,
        updated_at:"2026-12-13T18:00:00Z",error_messages:Object.hasOwn(f,PUBLISH_NOW_RECEIPT)?{[PUBLISH_NOW_RECEIPT]:f[PUBLISH_NOW_RECEIPT]}:{},
        content_profiles:{airtable_record_id:profileId},content_items:{airtable_record_id:f.Content_Item[0]}};
      if(opts.method!=="PATCH")return [canonical];
      assert.match(q,/updated_at=eq\./);assert.equal(opts.headers.Prefer,"return=representation");
      writes++; const p=opts.body;
      row.fields={...f,Scheduled_Post_Date:p.scheduled_post_date,Studio_Scheduled_At:p.studio_scheduled_at,Publish_Status:p.publish_status,
        ...p.error_messages};
      return [{...canonical,...p}];
    },
    studioSupabaseWriteThroughOutput: async () => {},
    studioWriteSource: () => "supabase",
    readSupabaseShapedOutput: async (_env, outputId) => {
      assert.equal(outputId,id); reads++;
      if (writes && reads >= (atomic?4:2)) {
        if (overwrite === "marker") row.fields.Studio_Scheduled_At = prior;
        else if (overwrite) row.fields.Scheduled_Post_Date = prior;
      }
      return clone(row);
    },
    studioPublishIsDue: record => Date.parse(record.fields.Scheduled_Post_Date) <= Date.now(),
    studioDispatchApprovedPublishNow: async (_env, record) => {
      sends++; dispatched = clone(record); return dispatch;
    },
    runStagedFreshVideoPublish: async (_env,options) => {
      assert.equal(options.onlyOutputId,id); sends++; dispatched=clone(row);
      return dispatch?.ok===false||!dispatch?{status:"dispatch_unconfirmed_no_replay"}:
        dispatch.skipped?{status:"no_eligible_fresh_video",deferrals:[{output:12782,reason:dispatch.skipped}]}:
        {status:"dispatch_returned",target:dispatch.target};
    },
    mapOperationsOutput: record => record,
    respond: (_request, _env, body) => body,
    cadenceScheduleSync: () => {},
  };
  return {
    run: (payload = {scheduled_post_date:"immediate", publish_now:true}) => scheduleStudioPublishOutput(
      new Request("https://studio.example.invalid/api/operations/outputs/"+id+"/schedule",
        {method:"POST",body:JSON.stringify(payload)}),
      {AIRTABLE_OUTPUT_TABLE_ID:"compat"}, new URL("https://studio.example.invalid/api/operations/outputs/"+id+"/schedule"), {user:{record_id:actor}}, null, deps),
    state: () => ({row:clone(row), writes, sends, reads, occupancy, dispatched,reservationArgs})
  };
}

for (const atomic of [true,false]) {
  for (const format of ["Story","Vertical Short Video"]) {
    test(`explicit immediate ${format}, atomic=${atomic}: durable marker, full canonical record, no MAE lookup`, async () => {
      const x = fixture({atomic,format});
      const result = await x.run();
      const {row, sends, reads, occupancy, dispatched,reservationArgs} = x.state();
      assert.equal(result.dispatch.ok,true);
      assert.equal(sends,1);
      assert.ok(reads >= 2);
      assert.ok(explicitPublishNowReceiptAligned(row));
      if(atomic){assert.equal(reservationArgs.output_type,row.fields.Platform_Output_Type);assert.match(reservationArgs.operation_id,/^publish-now-v2:/);}
      assert.equal(occupancy,0);
      assert.equal(row.fields.Studio_Scheduled_At,row.fields.Scheduled_Post_Date);
      assert.ok(Date.parse(row.fields.Scheduled_Post_Date) <= Date.now());
      assert.equal(dispatched.fields.Output_Caption,"approved caption");
      assert.equal(dispatched.fields.Auto_Publish_Enabled,true);
      assert.equal(dispatched.fields.Final_File_URL,"https://example.invalid/video.mp4");
    });
  }
}
test("canonical future schedule restored before dispatch fails closed", async () => {
  const x=fixture({overwrite:true});
  await assert.rejects(x.run(), /immediate schedule is missing or was replaced/);
  assert.equal(x.state().sends,0);
});
test("stale manual marker alone prevents immediate dispatch", async () => {
  const x = fixture({overwrite:"marker"});
  await assert.rejects(x.run(), /immediate schedule is missing or was replaced/);
  assert.equal(x.state().sends,0);
});
for (const dispatch of [null, {ok:true,skipped:"windows_outage_paused"}, {ok:false,message:"provider denied"}]) {
  test("null/skipped/failed dispatch cannot return success: "+JSON.stringify(dispatch), async () => {
    const x=fixture({dispatch});
    if(dispatch?.skipped){const result=await x.run();assert.equal(result.dispatch.status,"queued");}
    else await assert.rejects(x.run(), /provider result uncertain/);
    assert.equal(x.state().sends,1);
  });
}
for (const overrides of [{Do_Not_Publish:true},{Review_Status:"Pending Review"},{Publish_Status:"Publishing"},
  {Publish_Locked_By:"AP1-IGS"},{Publish_Next_Retry_At:future},{Platform_Post_ID:"existing"}]) {
  test("protected output rejects immediate before any write or send: "+JSON.stringify(overrides), async () => {
    const x=fixture({overrides});
    await assert.rejects(x.run(), e => e.status === 409);
    assert.equal(x.state().writes,0);
    assert.equal(x.state().sends,0);
  });
}
test("ordinary schedule still uses occupancy and does not arm immediate", async () => {
  const x=fixture();
  const later=new Date(Date.now()+86400000).toISOString();
  const result=await x.run({scheduled_post_date:later});
  assert.equal(result.dispatch,null);
  assert.equal(x.state().sends,0);
  assert.equal(x.state().occupancy,1);
  assert.equal(x.state().row.fields.Studio_Scheduled_At,null);
});
test("Story drift rechecks manual marker within acquired reservation", () => {
  const body=source.slice(source.indexOf("export async function studioHealStoryCompanionDriftAtomic("),
    source.indexOf("/*__STUDIO_WORKER_END:studioHealStoryCompanionDriftAtomic__*/"));
  const read = body.indexOf("const authoritative = await airtableFetch");
  const marker = body.indexOf('if (f(authoritative, "Studio_Scheduled_At"))', read);
  const skip = body.indexOf('throw new HttpError(409, "Story companion drift skipped', marker);
  const resolve = body.indexOf("await studioResolveStoryPublishIso", skip);
  assert.ok(read >= 0 && marker > read && skip > marker && resolve > skip);
});

test("repeated click on a committed immediate command does not move or dispatch twice",async()=>{
  const x=fixture(); await x.run(); const first=x.state(); const second=await x.run();
  assert.equal(second.dispatch.status,"already_queued"); assert.equal(x.state().writes,first.writes);
  assert.equal(x.state().sends,first.sends);
});
test("read-only preview checks canonical profile and lane, no schedule/provider writes",async()=>{
  const x=fixture(); const result=await x.run({scheduled_post_date:"immediate",publish_now:true,publish_now_preview:true});
  assert.equal(result.stage,"canonical_eligibility_verified");assert.equal(result.output_type,"Instagram Story");
  assert.equal(x.state().writes,0);assert.equal(x.state().sends,0);
});

test("real guarded admission accepts exact authenticated reschedule, not old Factory clock or wrong ledger",()=>{
  const due=new Date().toISOString(), now=Date.parse(due)+1000, old=new Date(now+20*86400000).toISOString();
  const record={id,fields:{Output_ID:12782,Platform:"Instagram",Platform_Output_Type:"Instagram Story",
    Content_Profile:[profileId],Content_Item:["recParent00000001"],Output_Status:"Approved for Publishing",Review_Status:"Approved",
    Publish_Status:"Ready to Publish",Publish_Method:"Automated",Render_Status:"Rendered",Auto_Publish_Enabled:true,Do_Not_Publish:false,
    Final_File_URL:"https://example.invalid/final.mp4",Publish_Asset_URL:"https://example.invalid/final.mp4",Output_Caption:"approved caption",
    Scheduled_Post_Date:old,Studio_Scheduled_At:old,SM_Factory_Supabase_Approval_Receipt:{authority:"supabase",actor_provenance:"authenticated_factory_submission",
    approval_actor_record_id:actor,output_record_id:id,output_number:12782,profile_record_id:profileId,request_id:"original-factory-request",
    approved_at:new Date(now-3600000).toISOString(),scheduled_for:old,scheduled:true,published:false}}};
  const operationId="publish-now-v2:"+id+":fixture";
  const receipt=publishNowReceipt(record,{actor,profileId,operationId,selectedIso:due,requestedAt:due});
  record.fields.Scheduled_Post_Date=due;record.fields.Studio_Scheduled_At=due;
  assert.equal(freshVideoRecordGate(record,now).reason,"exact_factory_approval_required");
  record.fields[PUBLISH_NOW_RECEIPT]=receipt;
  const gate=freshVideoRecordGate(record,now);assert.equal(gate.ok,true,gate.reason);
  const entry={record,profileId,row:{airtable_record_id:id,platform:"Instagram",platform_output_type:"Instagram Story",
    content_item_airtable_id:"recParent00000001",scheduled_post_date:due,error_messages:{}}};
  const base={ok:true,lane:{content_profile_id:profileId,platform:"instagram"},recent_reservations:[]};
  assert.equal(freshVideoReservationMatches(entry,base),false);
  const exact={platform_output_record_id:id,output_type:"Instagram Story",content_item_id:"recParent00000001",
    scheduled_iso:due,reservation_id:id+"::"+operationId,fencing_generation:1,committed_timestamp:due};
  assert.equal(freshVideoReservationMatches(entry,{...base,recent_reservations:[exact]}),true);
  assert.equal(freshVideoReservationMatches(entry,{...base,recent_reservations:[{...exact,output_type:"Story"}]}),false);
  assert.equal(freshVideoReservationMatches(entry,{...base,recent_reservations:[{...exact,reservation_id:"prior"}]}),false);
});

test("read-only Publish Now preview cannot pass an unavailable, wrong, busy or quarantined lane",async()=>{
  const base={ok:true,lane:{content_profile_id:profileId,platform:"instagram"},recent_reservations:[]};
  for(const [snapshot,stage] of [[null,"reservation_lane_unavailable"],
    [{...base,lane:{content_profile_id:"wrong",platform:"instagram"}},"reservation_lane_unavailable"],
    [{...base,lock:{owner_operation_id:"busy"}},"reservation_lane_blocked"],
    [{...base,quarantine:{reason:"verification mismatch"},lock:{state:"Recovery Required",owner_operation_id:"expired",lease_expired:true},active_reservation:{platform_output_record_id:id}},"reservation_lane_blocked"]]){
    const x=fixture({laneSnapshot:snapshot});
    const result=await x.run({scheduled_post_date:"immediate",publish_now:true,publish_now_preview:true});
    assert.equal(result.stage,stage);assert.equal(result.lane_ready,false);
    assert.equal(x.state().writes,0);assert.equal(x.state().sends,0);
    if(snapshot?.quarantine){assert.equal(result.lane_details.reason,"verification mismatch");assert.equal(result.lane_details.owner_verified,true);}
  }
});
