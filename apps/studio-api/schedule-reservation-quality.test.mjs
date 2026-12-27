import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {
  SCHEDULE_RESERVATION_SIGNATURES,
  heldSeedDriftPriority,
  orderedReservationDriftCandidates,
  stillHeldSeedDriftCandidate,
  scheduleReservationCollisionFindings,
  scheduleReservationDriftFinding,
  scheduleReservationRecoveryObservation,
  scheduleReservationSnapshotFindings,
} from "./schedule-reservation-quality.mjs";

const now = Date.parse("2026-10-17T16:00:00.000Z");

function snapshot(overrides = {}) {
  return {
    lane: { content_profile_id: "recChicago", platform: "tiktok", lock_key: "recChicago::tiktok" },
    generation: 7,
    lock: {
      owner_operation_id: "op-1",
      platform_output_record_id: "recOut1",
      reservation_id: "recOut1::op-1",
      fencing_generation: 7,
      acquired_timestamp: "2026-10-17T15:59:30.000Z",
      last_heartbeat_timestamp: "2026-10-17T15:59:50.000Z",
      lease_expiration_timestamp: "2026-10-17T16:01:20.000Z",
      state: "Reserving",
    },
    active_reservation: {
      reservation_id: "recOut1::op-1",
      platform_output_record_id: "recOut1",
      fencing_generation: 7,
      state: "Reserving",
      action: "reserve",
      selected_iso: "2026-10-18T10:30:00.000Z",
      previous_iso: null,
    },
    quarantine: null,
    waiters: [],
    recent_reservations: [],
    ...overrides,
  };
}

test("healthy lane has no lock/queue findings", () => {
  assert.deepEqual(scheduleReservationSnapshotFindings(snapshot(), now), []);
});

test("Recovery Required lane raises QA-SCHEDULE-LOCK-HUNG and Needs Eyes when reservation evidence is missing", () => {
  const row = snapshot({
    lock: {
      ...snapshot().lock,
      state: "Recovery Required",
      lease_expiration_timestamp: "2026-10-17T15:59:00.000Z",
    },
    active_reservation: null,
    quarantine: { reason: "ambiguous external write", since: "2026-10-17T15:59:00.000Z" },
  });
  const findings = scheduleReservationSnapshotFindings(row, now);
  const hung = findings.find((x) => x.signature === SCHEDULE_RESERVATION_SIGNATURES.LOCK_HUNG);
  assert.ok(hung);
  assert.equal(hung.needs_eyes, true);
  assert.equal(hung.fencing_generation, 7);
});

test("slow live owner is contention, not hung", () => {
  const row = snapshot({
    lock: {
      ...snapshot().lock,
      last_heartbeat_timestamp: "2026-10-17T15:58:50.000Z",
      lease_expiration_timestamp: "2026-10-17T16:01:20.000Z",
      state: "Reserving",
    },
  });
  const findings = scheduleReservationSnapshotFindings(row, now);
  assert.ok(findings.some((x) => x.signature === SCHEDULE_RESERVATION_SIGNATURES.LOCK_CONTENTION));
  assert.equal(findings.some((x) => x.signature === SCHEDULE_RESERVATION_SIGNATURES.LOCK_HUNG), false);
});

test("30-second waiting emits contention and two-minute waiting emits queue stalled", () => {
  const base = snapshot({
    waiters: [{
      owner_operation_id: "waiting-op",
      platform_output_record_id: "recWait",
      first_waiting_timestamp: "2026-10-17T15:59:20.000Z",
      last_waiting_timestamp: "2026-10-17T15:59:55.000Z",
    }],
  });
  let findings = scheduleReservationSnapshotFindings(base, now);
  assert.ok(findings.some((x) => x.signature === SCHEDULE_RESERVATION_SIGNATURES.LOCK_CONTENTION));
  assert.ok(!findings.some((x) => x.signature === SCHEDULE_RESERVATION_SIGNATURES.QUEUE_STALLED));

  const stalled = snapshot({
    waiters: [{
      owner_operation_id: "waiting-op",
      platform_output_record_id: "recWait",
      first_waiting_timestamp: "2026-10-17T15:57:30.000Z",
      last_waiting_timestamp: "2026-10-17T15:59:55.000Z",
    }],
  });
  findings = scheduleReservationSnapshotFindings(stalled, now);
  assert.ok(findings.some((x) => x.signature === SCHEDULE_RESERVATION_SIGNATURES.QUEUE_STALLED));
});

test("same-platform committed collision is urgent and is never auto-moved", () => {
  const row = snapshot({
    lock: null,
    active_reservation: null,
    recent_reservations: [
      { platform_output_record_id: "recA", reservation_id: "a", output_type: "Reel", scheduled_iso: "2026-10-18T10:30:00.000Z" },
      { platform_output_record_id: "recB", reservation_id: "b", output_type: "Multi-Image Post", scheduled_iso: "2026-10-18T10:45:00.000Z" },
    ],
  });
  const collisions = scheduleReservationCollisionFindings(row, now);
  assert.equal(collisions.length, 1);
  assert.equal(collisions[0].signature, SCHEDULE_RESERVATION_SIGNATURES.COLLISION);
  assert.equal(collisions[0].needs_eyes, true);
  assert.match(collisions[0].proposed_recovery_action, /Do not silently move/);
});

test("documented Story main +10 companion pair is not classified as collision", () => {
  const row = snapshot({
    lock: null,
    active_reservation: null,
    recent_reservations: [
      { platform_output_record_id: "recMain", reservation_id: "main", output_type: "Reel", content_item_id: "recContent1", scheduled_iso: "2026-10-18T10:30:00.000Z" },
      { platform_output_record_id: "recStory", reservation_id: "story", output_type: "Story", content_item_id: "recContent1", scheduled_iso: "2026-10-18T10:40:00.000Z" },
    ],
  });
  assert.deepEqual(scheduleReservationCollisionFindings(row, now), []);
});

test("unrelated Story exactly +10 minutes is still a collision", () => {
  const row = snapshot({
    lock: null,
    active_reservation: null,
    recent_reservations: [
      { platform_output_record_id: "recMainOther", reservation_id: "main-other", output_type: "Reel", content_item_id: "recContentA", scheduled_iso: "2026-10-18T10:30:00.000Z" },
      { platform_output_record_id: "recStoryOther", reservation_id: "story-other", output_type: "Story", content_item_id: "recContentB", scheduled_iso: "2026-10-18T10:40:00.000Z" },
    ],
  });
  const collisions = scheduleReservationCollisionFindings(row, now);
  assert.equal(collisions.length, 1);
  assert.equal(collisions[0].signature, SCHEDULE_RESERVATION_SIGNATURES.COLLISION);
});

test("two Stories ten minutes apart are still classified as a platform collision", () => {
  const row = snapshot({
    lock: null,
    active_reservation: null,
    recent_reservations: [
      { platform_output_record_id: "recStoryA", reservation_id: "story-a", output_type: "Story", scheduled_iso: "2026-10-18T10:30:00.000Z" },
      { platform_output_record_id: "recStoryB", reservation_id: "story-b", output_type: "Story", scheduled_iso: "2026-10-18T10:40:00.000Z" },
    ],
  });
  const collisions = scheduleReservationCollisionFindings(row, now);
  assert.equal(collisions.length, 1);
  assert.equal(collisions[0].signature, SCHEDULE_RESERVATION_SIGNATURES.COLLISION);
});

test("recovery observation distinguishes committed, not-committed, and ambiguous external writes", () => {
  const row = snapshot({
    active_reservation: {
      ...snapshot().active_reservation,
      state: "Recovery Required",
      action: "move",
      selected_iso: "2026-10-18T17:30:00.000Z",
      previous_iso: "2026-10-18T10:30:00.000Z",
    },
  });
  assert.deepEqual(
    scheduleReservationRecoveryObservation(row, "2026-10-18T17:30:00.000Z"),
    { observation: "committed", authoritative_iso: "2026-10-18T17:30:00.000Z" },
  );
  assert.deepEqual(
    scheduleReservationRecoveryObservation(row, "2026-10-18T10:30:00.000Z"),
    { observation: "not_committed", authoritative_iso: "2026-10-18T10:30:00.000Z" },
  );
  assert.equal(
    scheduleReservationRecoveryObservation(row, "2026-10-18T12:00:00.000Z").observation,
    "ambiguous",
  );
});

test("reservation drift reports authoritative/ledger mismatch and published drift requires Needs Eyes", () => {
  const row = snapshot({ lock: null, active_reservation: null });
  const reservation = {
    platform_output_record_id: "recA",
    reservation_id: "resA",
    fencing_generation: 6,
    scheduled_iso: "2026-10-18T10:30:00.000Z",
  };
  const open = scheduleReservationDriftFinding(row, reservation, {
    id: "recA",
    fields: { Scheduled_Post_Date: "2026-10-18T17:30:00.000Z", Output_Status: "Approved for Publishing" },
  }, now);
  assert.equal(open.signature, SCHEDULE_RESERVATION_SIGNATURES.RESERVATION_DRIFT);
  assert.equal(open.needs_eyes, false);

  const published = scheduleReservationDriftFinding(row, reservation, {
    id: "recA",
    fields: { Scheduled_Post_Date: "2026-10-18T17:30:00.000Z", Output_Status: "Published", Published_At: "2026-10-18T17:31:00Z" },
  }, now);
  assert.equal(published.needs_eyes, true);
});


test("held seed drift priority uses full live lane, exact canonical owner and bounded budget",async()=>{
  const rec=n=>"rec"+String(n).padStart(14,"0");
  const u=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
  const seeds=[1,2,3].map(n=>({airtable_record_id:rec(n),content_profile_id:u(10),content_item_id:u(20),platform:"Instagram",studio_output_type:"Reel"}));
  const slot=n=>({platform_output_record_id:rec(n),reservation_id:"res"+n,content_item_id:rec(20),output_type:"Reel",scheduled_iso:"2026-12-15T10:30:00Z",fencing_generation:n});
  const lane={ok:true,schema:"studio.schedule-reservation-lane.1",lane:{content_profile_id:rec(10),platform:"instagram"},lock:null,quarantine:null,active_reservation:null,waiters:[],recent_reservations:[slot(1),slot(2),slot(3)]};
  let calls=0;
  const read=async path=>{
    if(path.startsWith("platform_outputs?")){
      assert.match(path,/do_not_publish=eq.true/);
      assert.match(path,/scheduled_post_date=is.null/);
      assert.match(path,/studio_scheduled_at=is.null/);
      assert.match(path,/youtube_scheduled_publish_at=is.null/);
      return seeds;
    }
    if(path.startsWith("content_profiles?"))return [{id:u(10),airtable_record_id:rec(10)}];
    if(path.startsWith("content_items?"))return [{id:u(20),airtable_record_id:rec(20),content_profile_id:u(10)}];
    throw Error("unexpected read");
  };
  const rows=await heldSeedDriftPriority({read,readLane:async args=>{calls++;assert.deepEqual(args,{content_profile_id:rec(10),platform:"instagram"});return lane;}},2);
  assert.equal(calls,1);
  assert.deepEqual(rows.map(x=>x.reservation.platform_output_record_id),[rec(1),rec(2)]);
  const normal=[{lane:lane.lane,recent_reservations:[slot(3),slot(1)]}];
  assert.deepEqual(orderedReservationDriftCandidates(normal,rows).map(x=>[x.reservation.platform_output_record_id,x.priority]),[[rec(1),true],[rec(2),true],[rec(3),false]]);
  for(const bad of [
    {...lane,quarantine:{reason:"ambiguous"}},
    {...lane,lock:{owner_operation_id:"other"}},
    {...lane,active_reservation:{platform_output_record_id:rec(1)},recent_reservations:[slot(1)]},
    {...lane,waiters:[{platform_output_record_id:rec(1)}],recent_reservations:[slot(1)]},
    {...lane,lane:{...lane.lane,platform:"facebook"}},
    {...lane,recent_reservations:[{...slot(1),content_item_id:rec(21)}]},
    {...lane,recent_reservations:[{...slot(1),output_type:"Story"}]},
    {...lane,recent_reservations:[slot(1),slot(1)]},
    {...lane,recent_reservations:[{...slot(1),fencing_generation:0}]},
  ])assert.deepEqual(await heldSeedDriftPriority({read,readLane:async()=>bad},12),[]);
  assert.deepEqual(await heldSeedDriftPriority({read,readLane:async()=>{throw Error("unavailable");}},12),[]);
});

test("priority drift recheck preserves exact system hold and all provider and Factory fences",()=>{
  const fields={Do_Not_Publish:true,Publish_Hold_Source:"pipeline",Publish_Hold_Actor:"system",
    Publish_Hold_Reason:"Recovery fanout requires separate safety verification before publishing.",
    Output_Status:"In Production",Review_Status:"Pending Review",Publish_Status:"Not Ready",
    Auto_Publish_Enabled:false};
  assert.equal(stillHeldSeedDriftCandidate({fields}),true);
  for(const patch of [
    {Do_Not_Publish:false},{Publish_Hold_Actor:"owner"},{Publish_Hold_Source:"owner"},{Review_Status:"Approved"},
    {Auto_Publish_Enabled:true},{Scheduled_Post_Date:"2026-12-15"},{Studio_Scheduled_At:"2026-12-15"},
    {YouTube_Scheduled_Publish_At:"2026-12-15"},{SM_Factory_Supabase_Approval_Receipt:{}},
    {Platform_Post_ID:"existing"},{Instagram_Reel_Container_ID:"existing"},{Final_File_URL:"existing"},
    {Publish_Attempt_Count:1},{Remotion_Job_ID:"existing"},{Publish_Hold_Released_At:"2026-12-15"},
  ])assert.equal(stillHeldSeedDriftCandidate({fields:{...fields,...patch}}),false,JSON.stringify(patch));
});


import { recoverFactoryDeleteReservation } from "./schedule-reservation-quality.mjs";

test("Factory Delete recovers only the exact quarantined reservation with canonical evidence", async () => {
  const original = snapshot();
  const lane = original.lane;
  const state = { ...original, ok: true,
    lock: { ...original.lock, state: "Recovery Required" },
    quarantine: { reservation_id: original.lock.reservation_id, fencing_generation: 7 },
  };
  const reads = [], writes = [];
  const args = {
    lane,
    readLane: async () => state,
    readOutput: async id => { reads.push(id); return { id, fields: { Scheduled_Post_Date: original.active_reservation.selected_iso } }; },
    reconcile: async body => { writes.push(body); return { ok: true, reconciled: true }; },
  };
  assert.equal(await recoverFactoryDeleteReservation(args), true);
  assert.deepEqual(reads, ["recOut1"]);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].expected_reservation_id, original.lock.reservation_id);
  assert.equal(writes[0].expected_fencing_generation, 7);
  assert.equal(writes[0].expected_platform_output_record_id, "recOut1");
  assert.equal(writes[0].observation, "committed");
  reads.length = writes.length = 0;
  assert.equal(await recoverFactoryDeleteReservation({ ...args, readLane: async () => ({ ...state, quarantine: { ...state.quarantine, fencing_generation: 6 } }) }), false);
  assert.equal(reads.length, 0);
  assert.equal(writes.length, 0);
  assert.equal(await recoverFactoryDeleteReservation({ ...args, readOutput: async id => ({ id, fields: { Scheduled_Post_Date: "2026-10-19T10:30:00Z" } }) }), false);
  assert.equal(writes.length, 0);
  assert.equal(await recoverFactoryDeleteReservation({ ...args, readOutput: async id => ({ id, fields: { Scheduled_Post_Date: original.active_reservation.selected_iso, Studio_Scheduled_At: "2026-10-19T10:30:00Z" } }) }), false);
  assert.equal(writes.length, 0);
  assert.equal(await recoverFactoryDeleteReservation({ ...args, reconcile: async () => ({ ok: true, reconciled: false }) }), false);
  // A third date counts only once the old write is a day old.
  const started = "2026-10-17T15:00:00.000Z", aged = { ...state, active_reservation: { ...state.active_reservation, commit_started_timestamp: started } };
  const moved = { ...args, readLane: async () => aged, readOutput: async id => ({ id, fields: { Scheduled_Post_Date: "2026-10-22T10:30:00Z" } }) };
  assert.equal(await recoverFactoryDeleteReservation({ ...moved, nowMs: Date.parse(started) + 23 * 3600000 }), false);
  assert.equal(writes.length, 0);
  assert.equal(await recoverFactoryDeleteReservation({ ...moved, nowMs: Date.parse(started) + 25 * 3600000 }), true);
  assert.equal(writes[0].observation, "superseded"); assert.equal(writes[0].authoritative_iso, "2026-10-22T10:30:00.000Z");
});

test("guarded Quality owner restores only bounded quarantined reconciliation before its return",()=>{
 const w=readFileSync(new URL("./worker.js",import.meta.url),"utf8");
 const q=w.indexOf('if(lane==="quality"){');
 const end=w.indexOf("return {status:result?.status",q);
 assert.ok(q>=0&&end>q);
 const lane=w.slice(q,end);
 assert.match(lane,/studioRecoverEmptyPlatformOutputCron/);
 assert.match(lane,/studioScheduleReservationQualitySweep\(env,\{limit:100,quarantineOnly:true,healthy:capacityHealthy\}\)/);
 const f=readFileSync(new URL("./worker-functions-04.mjs",import.meta.url),"utf8");
 const start=f.indexOf("if (options.quarantineOnly === true)");
 const stop=f.indexOf("const maxDriftReads =",start);
 const guarded=f.slice(start,stop);
 assert.match(guarded,/ordered\.slice\(0,2\)/);
 assert.match(guarded,/recoverFactoryDeleteReservation\(/);
 assert.match(guarded,/readScheduleReservationLane\(env,args\)/);
 assert.match(guarded,/reconcileScheduleReservation\(env,args\)/);
 assert.match(guarded,/return report;/);
 assert.doesNotMatch(guarded,/studioReconcileReservationDriftAtomic|supabaseRest\(/);
});
