import test from "node:test";
import assert from "node:assert/strict";
import {
  ScheduleReservationLane,
  SCHEDULE_RESERVATION_AMBIGUOUS_SETTLE_MS,
  SCHEDULE_RESERVATION_RECOVERY_STABLE_MS,
  SCHEDULE_RESERVATION_STATES,
  SCHEDULE_RESERVATION_SUPERSEDED_MS,
  scheduleReservationAuthorityEnabled,
  scheduleReservationLaneKey,
  scheduleReservationId,
} from "./schedule-reservation-authority.mjs";

class FakeStorage {
  constructor() {
    this.map = new Map();
  }
  async get(key) {
    const value = this.map.get(key);
    return value == null ? value : structuredClone(value);
  }
  async put(key, value) {
    this.map.set(key, structuredClone(value));
  }
  async delete(key) {
    this.map.delete(key);
  }
  async transaction(fn) {
    const before = new Map([...this.map.entries()].map(([k, v]) => [k, structuredClone(v)]));
    try {
      return await fn(this);
    } catch (error) {
      this.map = before;
      throw error;
    }
  }
}

function makeLane(nowMs = Date.parse("2026-10-17T15:00:00.000Z")) {
  const state = { storage: new FakeStorage() };
  const lane = new ScheduleReservationLane(state, {});
  let clock = nowMs;
  lane._now = () => clock;
  return {
    lane,
    state,
    now: () => clock,
    setNow: (value) => { clock = Number(value); },
    advance: (ms) => { clock += Number(ms); },
  };
}

const base = {
  content_profile_id: "recChicagoProfile",
  platform: "TikTok",
};

function op(output, operation) {
  return {
    ...base,
    platform_output_record_id: output,
    owner_operation_id: operation,
    reservation_id: scheduleReservationId(output, operation),
  };
}

async function post(lane, path, body) {
  const response = await lane.fetch(new Request(`https://lane${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }));
  const json = await response.json();
  return { status: response.status, body: json };
}

async function get(lane, path = "/status") {
  const response = await lane.fetch(new Request(`https://lane${path}`));
  return { status: response.status, body: await response.json() };
}

test("reservation authority is disabled by default and lane key is profile + platform", () => {
  assert.equal(scheduleReservationAuthorityEnabled({}), false);
  assert.equal(scheduleReservationAuthorityEnabled({ STUDIO_SCHEDULE_RESERVATION_AUTHORITY_ENABLED: "false" }), false);
  assert.equal(scheduleReservationAuthorityEnabled({ STUDIO_SCHEDULE_RESERVATION_AUTHORITY_ENABLED: "true" }), true);
  assert.equal(scheduleReservationLaneKey("recChicagoProfile", "TikTok"), "recChicagoProfile::tiktok");
  assert.equal(scheduleReservationLaneKey("recChicagoProfile", "Reel"), "recChicagoProfile::reel");
});

test("one owner acquires a lane and a competing owner waits instead of scheduling from stale occupancy", async () => {
  const { lane } = makeLane();
  const a = op("recOutA", "op-a");
  const b = op("recOutB", "op-b");
  const acquired = await post(lane, "/acquire", a);
  assert.equal(acquired.status, 200);
  assert.equal(acquired.body.fencing_generation, 1);

  const blocked = await post(lane, "/acquire", b);
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.code, "lane_busy");

  const status = await get(lane);
  assert.equal(status.body.lock.platform_output_record_id, "recOutA");
  assert.equal(status.body.waiters.length, 1);
  assert.equal(status.body.waiters[0].state, SCHEDULE_RESERVATION_STATES.WAITING);
});

test("expired pre-write owner is fenced and replaced with a higher generation", async () => {
  const { lane, advance } = makeLane();
  const a = op("recOutA", "op-a");
  const b = op("recOutB", "op-b");
  const first = await post(lane, "/acquire", { ...a, lease_ms: 30_000 });
  assert.equal(first.body.fencing_generation, 1);
  await post(lane, "/reserve", {
    ...a,
    fencing_generation: 1,
    selected_iso: "2026-10-18T10:30:00.000Z",
  });

  advance(31_000);
  const second = await post(lane, "/acquire", b);
  assert.equal(second.status, 200);
  assert.equal(second.body.fencing_generation, 2);

  const staleRelease = await post(lane, "/release", { ...a, fencing_generation: 1 });
  assert.equal(staleRelease.status, 409);
  assert.equal(staleRelease.body.code, "fenced_owner");
});

test("Verifying owner that expires quarantines the lane instead of handing it to a contender", async () => {
  const { lane, advance } = makeLane();
  const a = op("recOutA", "op-a");
  const b = op("recOutB", "op-b");
  await post(lane, "/acquire", { ...a, lease_ms: 30_000 });
  await post(lane, "/reserve", {
    ...a,
    fencing_generation: 1,
    selected_iso: "2026-10-18T10:30:00.000Z",
  });
  await post(lane, "/begin-verify", { ...a, fencing_generation: 1, lease_ms: 30_000 });
  advance(31_000);

  const blocked = await post(lane, "/acquire", b);
  assert.equal(blocked.status, 423);
  assert.equal(blocked.body.code, "recovery_required");

  const status = await get(lane);
  assert.equal(status.body.lock.state, SCHEDULE_RESERVATION_STATES.RECOVERY_REQUIRED);
  assert.ok(status.body.quarantine);
});

test("verified commit is durable before release and becomes occupancy for the next output", async () => {
  const { lane } = makeLane();
  const a = op("recOutA", "op-a");
  const iso = "2026-10-18T10:30:00.000Z";
  await post(lane, "/acquire", a);
  await post(lane, "/reserve", { ...a, fencing_generation: 1, selected_iso: iso });
  await post(lane, "/begin-verify", { ...a, fencing_generation: 1 });
  const committed = await post(lane, "/commit", {
    ...a,
    fencing_generation: 1,
    authoritative_iso: iso,
  });
  assert.equal(committed.status, 200);
  assert.equal(committed.body.reservation.state, SCHEDULE_RESERVATION_STATES.COMMITTED);

  let status = await get(lane);
  assert.equal(status.body.lock.state, SCHEDULE_RESERVATION_STATES.COMMITTED);
  assert.equal(status.body.recent_reservations.length, 1);
  assert.equal(status.body.recent_reservations[0].scheduled_iso, iso);

  const released = await post(lane, "/release", { ...a, fencing_generation: 1 });
  assert.equal(released.status, 200);

  const b = op("recOutB", "op-b");
  const next = await post(lane, "/acquire", b);
  assert.equal(next.status, 200);
  assert.equal(next.body.fencing_generation, 2);
  assert.deepEqual(next.body.occupied_reservations.map((x) => x.scheduled_iso), [iso]);

  status = await get(lane);
  assert.equal(status.body.lock.platform_output_record_id, "recOutB");
});

test("authoritative mismatch never releases the lane", async () => {
  const { lane } = makeLane();
  const a = op("recOutA", "op-a");
  await post(lane, "/acquire", a);
  await post(lane, "/reserve", {
    ...a,
    fencing_generation: 1,
    selected_iso: "2026-10-18T10:30:00.000Z",
  });
  await post(lane, "/begin-verify", { ...a, fencing_generation: 1 });
  const mismatch = await post(lane, "/commit", {
    ...a,
    fencing_generation: 1,
    authoritative_iso: "2026-10-18T17:30:00.000Z",
  });
  assert.equal(mismatch.status, 423);
  assert.equal(mismatch.body.code, "authoritative_verification_mismatch");

  const status = await get(lane);
  assert.equal(status.body.lock.state, SCHEDULE_RESERVATION_STATES.RECOVERY_REQUIRED);
  assert.ok(status.body.quarantine);
});

test("stale owner cannot commit after a recovery generation fences it", async () => {
  const { lane, advance } = makeLane();
  const a = op("recOutA", "op-a");
  const iso = "2026-10-18T10:30:00.000Z";
  await post(lane, "/acquire", { ...a, lease_ms: 30_000 });
  await post(lane, "/reserve", { ...a, fencing_generation: 1, selected_iso: iso });
  await post(lane, "/begin-verify", { ...a, fencing_generation: 1, lease_ms: 30_000 });
  advance(31_000);

  const recovery = await post(lane, "/reconcile", {
    ...base,
    recovery_operation_id: "qa-recovery-1",
    observation: "committed",
    authoritative_iso: iso,
  });
  assert.equal(recovery.status, 200);
  assert.equal(recovery.body.fencing_generation, 2);
  assert.equal(recovery.body.reconciled, true);

  const stale = await post(lane, "/commit", {
    ...a,
    fencing_generation: 1,
    authoritative_iso: iso,
  });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.code, "fenced_owner");
});

test("a lane locked by a replaced date reopens after a day, never sooner or on a matching date", async () => {
  const start = Date.parse("2026-12-14T09:35:59.000Z");
  const { lane, setNow } = makeLane(start);
  const a = op("recOutA", "op-a"), selected = "2026-12-14T10:30:00.000Z", later = "2026-12-18T09:35:53.019Z";
  await post(lane, "/acquire", { ...a, lease_ms: 30_000 });
  await post(lane, "/reserve", { ...a, fencing_generation: 1, selected_iso: selected });
  await post(lane, "/begin-verify", { ...a, fencing_generation: 1, lease_ms: 30_000 });
  await post(lane, "/fail", { ...a, fencing_generation: 1, error: "schedule_miss_cas_miss" });
  const heal = (authoritative_iso) => post(lane, "/reconcile", { ...base, recovery_operation_id: "qa-recovery-1", observation: "superseded", authoritative_iso });
  setNow(start + SCHEDULE_RESERVATION_SUPERSEDED_MS - 60_000);
  assert.equal((await heal(later)).status, 423);
  setNow(start + SCHEDULE_RESERVATION_SUPERSEDED_MS + 60_000);
  assert.equal((await heal(selected)).status, 423);
  assert.equal((await heal("")).status, 423);
  const healed = await heal(later);
  assert.equal(healed.status, 200); assert.equal(healed.body.reconciled, true); assert.equal(healed.body.committed, false);
  assert.equal((await post(lane, "/acquire", { ...op("recOutB", "op-b"), lease_ms: 30_000 })).status, 200);
});

test("ambiguous no-write recovery needs a settle window and two stable reads", async () => {
  const start = Date.parse("2026-10-17T15:00:00.000Z");
  const { lane, setNow, advance } = makeLane(start);
  const a = op("recOutA", "op-a");
  await post(lane, "/acquire", { ...a, lease_ms: 30_000 });
  await post(lane, "/reserve", {
    ...a,
    fencing_generation: 1,
    selected_iso: "2026-10-18T10:30:00.000Z",
  });
  await post(lane, "/begin-verify", { ...a, fencing_generation: 1, lease_ms: 30_000 });
  advance(31_000);

  const early = await post(lane, "/reconcile", {
    ...base,
    recovery_operation_id: "qa-recovery-1",
    observation: "not_committed",
    authoritative_iso: "",
  });
  assert.equal(early.status, 423);
  assert.equal(early.body.code, "recovery_still_ambiguous");

  setNow(start + SCHEDULE_RESERVATION_AMBIGUOUS_SETTLE_MS + 1);
  const firstStable = await post(lane, "/reconcile", {
    ...base,
    recovery_operation_id: "qa-recovery-1",
    observation: "not_committed",
    authoritative_iso: "",
  });
  assert.equal(firstStable.status, 423);

  advance(SCHEDULE_RESERVATION_RECOVERY_STABLE_MS + 1);
  const secondStable = await post(lane, "/reconcile", {
    ...base,
    recovery_operation_id: "qa-recovery-1",
    observation: "not_committed",
    authoritative_iso: "",
  });
  assert.equal(secondStable.status, 200);
  assert.equal(secondStable.body.reconciled, true);
  assert.equal(secondStable.body.committed, false);

  const status = await get(lane);
  assert.equal(status.body.quarantine, null);
  assert.equal(status.body.lock.state, SCHEDULE_RESERVATION_STATES.RELEASED);
});

test("move replaces an output occupancy only after the replacement is verified", async () => {
  const { lane } = makeLane();
  const first = op("recOutA", "op-a");
  const oldIso = "2026-10-18T10:30:00.000Z";
  const newIso = "2026-10-18T17:30:00.000Z";

  await post(lane, "/acquire", first);
  await post(lane, "/reserve", { ...first, fencing_generation: 1, selected_iso: oldIso });
  await post(lane, "/begin-verify", { ...first, fencing_generation: 1 });
  await post(lane, "/commit", { ...first, fencing_generation: 1, authoritative_iso: oldIso });
  await post(lane, "/release", { ...first, fencing_generation: 1 });

  const move = op("recOutA", "op-move");
  const acquireMove = await post(lane, "/acquire", move);
  assert.equal(acquireMove.body.occupied_reservations.length, 0, "current output must exclude its old occupancy while moving");
  await post(lane, "/reserve", {
    ...move,
    fencing_generation: 2,
    action: "move",
    previous_iso: oldIso,
    selected_iso: newIso,
  });

  let status = await get(lane);
  assert.equal(status.body.recent_reservations[0].scheduled_iso, oldIso, "old occupancy remains until replacement commit");

  await post(lane, "/begin-verify", { ...move, fencing_generation: 2 });
  await post(lane, "/commit", { ...move, fencing_generation: 2, authoritative_iso: newIso });
  await post(lane, "/release", { ...move, fencing_generation: 2 });

  status = await get(lane);
  assert.equal(status.body.recent_reservations.length, 1);
  assert.equal(status.body.recent_reservations[0].scheduled_iso, newIso);
});

test("vacate removes committed occupancy only after authoritative schedule is confirmed blank", async () => {
  const { lane } = makeLane();
  const first = op("recOutA", "op-a");
  const iso = "2026-10-18T10:30:00.000Z";
  await post(lane, "/acquire", first);
  await post(lane, "/reserve", { ...first, fencing_generation: 1, selected_iso: iso });
  await post(lane, "/begin-verify", { ...first, fencing_generation: 1 });
  await post(lane, "/commit", { ...first, fencing_generation: 1, authoritative_iso: iso });
  await post(lane, "/release", { ...first, fencing_generation: 1 });

  const cancel = op("recOutA", "op-cancel");
  await post(lane, "/acquire", cancel);
  await post(lane, "/reserve", {
    ...cancel,
    fencing_generation: 2,
    action: "vacate",
    previous_iso: iso,
  });
  await post(lane, "/begin-verify", { ...cancel, fencing_generation: 2 });
  await post(lane, "/commit", { ...cancel, fencing_generation: 2, authoritative_iso: "" });
  await post(lane, "/release", { ...cancel, fencing_generation: 2 });

  const status = await get(lane);
  assert.equal(status.body.recent_reservations.length, 0);
});


test("alarm safely releases a verified committed owner without losing occupancy", async () => {
  const { lane, advance } = makeLane();
  const a = op("recOutA", "op-a");
  const iso = "2026-10-18T10:30:00.000Z";
  await post(lane, "/acquire", { ...a, lease_ms: 30_000 });
  await post(lane, "/reserve", { ...a, fencing_generation: 1, selected_iso: iso });
  await post(lane, "/begin-verify", { ...a, fencing_generation: 1, lease_ms: 30_000 });
  await post(lane, "/commit", { ...a, fencing_generation: 1, authoritative_iso: iso });

  advance(31_000);
  await lane.alarm();

  const status = await get(lane);
  assert.equal(status.body.lock.state, SCHEDULE_RESERVATION_STATES.RELEASED);
  assert.equal(status.body.lock.owner_operation_id, null);
  assert.equal(status.body.quarantine, null);
  assert.equal(status.body.recent_reservations.length, 1);
  assert.equal(status.body.recent_reservations[0].scheduled_iso, iso);

  const b = op("recOutB", "op-b");
  const next = await post(lane, "/acquire", b);
  assert.equal(next.status, 200);
  assert.deepEqual(next.body.occupied_reservations.map((row) => row.scheduled_iso), [iso]);
});


test("crash after authoritative write before ledger confirmation preserves and reconciles the committed slot", async () => {
  const { lane, advance } = makeLane();
  const a = op("recCrashAfter", "op-crash-after");
  const b = op("recNext", "op-next");
  const iso = "2026-10-18T10:30:00.000Z";

  await post(lane, "/acquire", { ...a, lease_ms: 30_000 });
  await post(lane, "/reserve", { ...a, fencing_generation: 1, selected_iso: iso });
  await post(lane, "/begin-verify", { ...a, fencing_generation: 1, lease_ms: 30_000 });

  // Simulate Airtable accepting the PATCH, then the Worker dying before /commit.
  const authoritativeIso = iso;
  advance(31_000);
  const blocked = await post(lane, "/acquire", b);
  assert.equal(blocked.status, 423);

  const recovery = await post(lane, "/reconcile", {
    ...base,
    recovery_operation_id: "qa-recovery-crash-after",
    observation: "committed",
    authoritative_iso: authoritativeIso,
  });
  assert.equal(recovery.status, 200);
  assert.equal(recovery.body.reconciled, true);
  assert.equal(recovery.body.committed, true);

  const next = await post(lane, "/acquire", b);
  assert.equal(next.status, 200);
  assert.deepEqual(next.body.occupied_reservations.map((row) => row.scheduled_iso), [iso]);
});

test("exact recovery target CAS rejects changed generation or output before fencing",async()=>{
  const {lane,advance}=makeLane(),a=op("recOutA","op-a");
  const old="2026-10-17T12:00:00.000Z",next="2026-10-18T10:30:00.000Z";
  await post(lane,"/acquire",a);
  await post(lane,"/reserve",{...a,fencing_generation:1,action:"move",previous_iso:old,selected_iso:next});
  await post(lane,"/begin-verify",{...a,fencing_generation:1});
  await post(lane,"/fail",{...a,fencing_generation:1,error:"ambiguous"});
  advance(SCHEDULE_RESERVATION_AMBIGUOUS_SETTLE_MS+1);
  const probe={...base,recovery_operation_id:"exact-recovery",observation:"not_committed",authoritative_iso:old,
    expected_reservation_id:a.reservation_id,expected_fencing_generation:1,expected_platform_output_record_id:a.platform_output_record_id};
  const before=(await get(lane)).body;
  for(const change of [{expected_fencing_generation:2},{expected_platform_output_record_id:"other"},{expected_reservation_id:"other"}]){
    const bad=await post(lane,"/reconcile",{...probe,...change});
    assert.equal(bad.status,409);assert.equal(bad.body.code,"recovery_target_changed");
    assert.deepEqual((await get(lane)).body,before);
  }
  const first=await post(lane,"/reconcile",probe);
  assert.equal(first.status,423);assert.equal(first.body.code,"recovery_still_ambiguous");
  advance(SCHEDULE_RESERVATION_RECOVERY_STABLE_MS+1);
  const stale=await post(lane,"/reconcile",probe);
  assert.equal(stale.status,409);assert.equal(stale.body.code,"recovery_target_changed");
  const final=await post(lane,"/reconcile",{...probe,expected_fencing_generation:2});
  assert.equal(final.status,200);assert.equal(final.body.committed,false);
  assert.equal((await get(lane)).body.quarantine,null);
});

test("pre-due acquire re-verifies full prior ledger and cannot move or vacate it",async()=>{
 const {lane,state}=makeLane(),iso="2026-10-18T10:40:00.000Z";
 const original={...op("recOutA","op-a"),output_type:"TikTok Video",content_item_id:"recContentA"};
 await post(lane,"/acquire",original);
 await post(lane,"/reserve",{...original,fencing_generation:1,selected_iso:iso});
 await post(lane,"/begin-verify",{...original,fencing_generation:1});
 await post(lane,"/commit",{...original,fencing_generation:1,authoritative_iso:iso});
 await post(lane,"/release",{...original,fencing_generation:1});
 const prior=(await get(lane)).body.recent_reservations[0];
 const next={...op("recOutA","predue-new"),output_type:original.output_type,content_item_id:original.content_item_id};
 const p={reservation_id:prior.reservation_id,fencing_generation:prior.fencing_generation,scheduled_iso:prior.scheduled_iso,committed_timestamp:prior.committed_timestamp};
 for(const expected of [null,{...p,fencing_generation:2},{...p,scheduled_iso:"2026-10-18T10:41:00.000Z"}]){
  const result=await post(lane,"/acquire",{...next,predue_prior_reservation:expected});
  assert.equal(result.body.code,"predue_prior_changed");
 }
 const key="reservation:"+prior.reservation_id,full=await state.storage.get(key);
 await state.storage.put(key,{...full,committed:false});
 assert.equal((await post(lane,"/acquire",{...next,predue_prior_reservation:p})).body.code,"predue_prior_unverified");
 await state.storage.put(key,full);
 const acquired=await post(lane,"/acquire",{...next,predue_prior_reservation:p});
 assert.equal(acquired.status,200);assert.equal(acquired.body.predue_prior_verified,true);
 const fenced={...next,fencing_generation:acquired.body.fencing_generation};
 assert.equal((await post(lane,"/reserve",{...fenced,action:"move",previous_iso:iso,selected_iso:"2026-10-19T10:40:00.000Z"})).body.code,"predue_prior_slot_change");
 assert.equal((await post(lane,"/reserve",{...fenced,action:"vacate",previous_iso:iso})).body.code,"predue_prior_slot_change");
 assert.equal((await post(lane,"/reserve",{...fenced,action:"move",previous_iso:iso,selected_iso:iso})).status,200);
 assert.equal((await get(lane)).body.recent_reservations[0].reservation_id,original.reservation_id);
 await post(lane,"/begin-verify",fenced);
 assert.equal((await post(lane,"/commit",{...fenced,authoritative_iso:iso})).status,200);
 await post(lane,"/release",fenced);
 const recent=(await get(lane)).body.recent_reservations;
 assert.equal(recent.length,1);assert.equal(recent[0].scheduled_iso,iso);assert.equal(recent[0].reservation_id,next.reservation_id);
 assert.deepEqual(await state.storage.get(key),full);
});


test("legacy Facebook Story prior reservation preserves only the same verified slot",async()=>{
 const {lane,state}=makeLane(),iso="2026-10-18T10:40:00.000Z";
 const original={...op("recOutA","legacy-story"),platform:"Facebook",output_type:"Story",content_item_id:"recContentA"};
 assert.equal((await post(lane,"/acquire",original)).status,200);
 const token={...original,fencing_generation:1};
 assert.equal((await post(lane,"/reserve",{...token,selected_iso:iso})).status,200);
 assert.equal((await post(lane,"/begin-verify",token)).status,200);
 assert.equal((await post(lane,"/commit",{...token,authoritative_iso:iso})).status,200);
 assert.equal((await post(lane,"/release",token)).status,200);
 const prior=(await get(lane)).body.recent_reservations[0];
 const next={...op("recOutA","predue-story"),platform:"Facebook",output_type:"Facebook Story",content_item_id:"recContentA"};
 const p={reservation_id:prior.reservation_id,fencing_generation:prior.fencing_generation,scheduled_iso:prior.scheduled_iso,committed_timestamp:prior.committed_timestamp,prior_output_type:"Story"};
 const {prior_output_type,...missing}=p;
 for(const expected of [missing,{...p,prior_output_type:"Reel"},{...p,scheduled_iso:"2026-10-18T10:41:00.000Z"}])assert.equal((await post(lane,"/acquire",{...next,predue_prior_reservation:expected})).body.code,"predue_prior_changed");
 for(const changed of [{...next,output_type:"Facebook Reel"},{...next,content_item_id:"other"}])assert.equal((await post(lane,"/acquire",{...changed,predue_prior_reservation:p})).body.code,"predue_prior_changed");
 const key="reservation:"+prior.reservation_id,full=await state.storage.get(key);
 for(const changed of [{...full,output_type:"Facebook Story"},{...full,committed:false},{...full,action:"vacate"}]){
  await state.storage.put(key,changed);
  assert.equal((await post(lane,"/acquire",{...next,predue_prior_reservation:p})).body.code,"predue_prior_unverified");
 }
 await state.storage.put(key,full);
 const acquired=await post(lane,"/acquire",{...next,predue_prior_reservation:p});assert.equal(acquired.status,200);assert.equal(acquired.body.predue_prior_verified,true);
 const fenced={...next,fencing_generation:acquired.body.fencing_generation};
 assert.equal((await post(lane,"/reserve",{...fenced,action:"move",previous_iso:iso,selected_iso:"2026-10-19T10:40:00.000Z"})).body.code,"predue_prior_slot_change");
 assert.equal((await post(lane,"/reserve",{...fenced,action:"vacate",previous_iso:iso})).body.code,"predue_prior_slot_change");
 assert.equal((await post(lane,"/reserve",{...fenced,action:"move",previous_iso:iso,selected_iso:iso})).status,200);
 assert.equal((await post(lane,"/begin-verify",fenced)).status,200);
 assert.equal((await post(lane,"/commit",{...fenced,authoritative_iso:iso})).status,200);
 assert.equal((await post(lane,"/release",fenced)).status,200);
 const recent=(await get(lane)).body.recent_reservations;assert.equal(recent.length,1);assert.equal(recent[0].scheduled_iso,iso);assert.equal(recent[0].output_type,"Facebook Story");assert.deepEqual(await state.storage.get(key),full);
});


test("exact expired gallery prior ledger is immutable and can only move to a verified future slot",async()=>{
 const {lane,state,setNow}=makeLane(),iso="2026-12-02T00:27:00.000Z",future="2026-12-03T16:30:00.000Z";
 const rid="recQidcyvqmvpwGv7";
 const original={...op(rid,"original-gallery-10014"),content_profile_id:"recgtK8Z7eNADNtVy",platform:"Facebook",output_type:"Facebook Photo Set",content_item_id:"recpmZx0XrDTP2Ry4"};
 setNow(Date.parse("2026-12-01T23:00:00Z"));
 assert.equal((await post(lane,"/acquire",original)).status,200);
 const originalToken={...original,fencing_generation:1};
 assert.equal((await post(lane,"/reserve",{...originalToken,selected_iso:iso})).status,200);
 assert.equal((await post(lane,"/begin-verify",originalToken)).status,200);
 assert.equal((await post(lane,"/commit",{...originalToken,authoritative_iso:iso})).status,200);
 assert.equal((await post(lane,"/release",originalToken)).status,200);
 const prior=(await get(lane)).body.recent_reservations[0],key="reservation:"+prior.reservation_id,full=await state.storage.get(key);
 const owner="expired-gallery-mae-3096:"+rid+":fixture";
 const next={...original,owner_operation_id:owner,reservation_id:scheduleReservationId(rid,owner)};
 const p={reservation_id:prior.reservation_id,fencing_generation:prior.fencing_generation,scheduled_iso:prior.scheduled_iso,committed_timestamp:prior.committed_timestamp};
 assert.equal((await post(lane,"/acquire",{...next,expired_gallery_prior_reservation:p})).body.code,"expired_gallery_scope_unverified");
 setNow(Date.parse("2026-12-02T15:30:00Z"));
 for(const x of [{...next,content_item_id:"other"},{...next,output_type:"Facebook Reel"},{...next,content_profile_id:"other"},{...next,owner_operation_id:"other",reservation_id:scheduleReservationId(rid,"other")}])assert.equal((await post(lane,"/acquire",{...x,expired_gallery_prior_reservation:p})).body.code,"expired_gallery_scope_unverified");
 assert.equal((await post(lane,"/acquire",{...next,expired_gallery_prior_reservation:null})).body.code,"expired_gallery_scope_unverified");
 assert.equal((await post(lane,"/acquire",{...next,predue_prior_reservation:p,expired_gallery_prior_reservation:p})).body.code,"expired_gallery_scope_unverified");
 assert.equal((await post(lane,"/acquire",{...next,expired_gallery_prior_reservation:{...p,fencing_generation:2}})).body.code,"predue_prior_changed");
 await state.storage.put(key,{...full,committed:false});
 assert.equal((await post(lane,"/acquire",{...next,expired_gallery_prior_reservation:p})).body.code,"predue_prior_unverified");
 await state.storage.put(key,full);
 const acquired=await post(lane,"/acquire",{...next,expired_gallery_prior_reservation:p});
 assert.equal(acquired.status,200);assert.equal(acquired.body.expired_gallery_prior_verified,true);assert.equal(acquired.body.predue_prior_verified,false);
 const token={...next,fencing_generation:acquired.body.fencing_generation};
 for(const plan of [{action:"vacate",previous_iso:iso},{action:"reserve",selected_iso:future},{action:"move",previous_iso:"2026-12-02T00:28:00.000Z",selected_iso:future},{action:"move",previous_iso:iso,selected_iso:iso},{action:"move",previous_iso:iso,selected_iso:"2026-12-02T15:40:00.000Z"}])
   assert.equal((await post(lane,"/reserve",{...token,...plan})).body.code,"expired_gallery_future_move_required");
 assert.equal((await post(lane,"/reserve",{...token,action:"move",previous_iso:iso,selected_iso:future})).status,200);
 assert.equal((await get(lane)).body.recent_reservations[0].reservation_id,original.reservation_id);
 assert.equal((await post(lane,"/begin-verify",token)).status,200);
 assert.equal((await post(lane,"/commit",{...token,authoritative_iso:future})).status,200);
 assert.equal((await post(lane,"/release",token)).status,200);
 const recent=(await get(lane)).body.recent_reservations;assert.equal(recent.length,1);assert.equal(recent[0].scheduled_iso,future);assert.equal(recent[0].reservation_id,next.reservation_id);
 assert.deepEqual(await state.storage.get(key),full);
 const newer=await state.storage.get("reservation:"+next.reservation_id);assert.equal(newer.expired_gallery_prior_reservation_id,original.reservation_id);assert.equal(newer.expired_gallery_prior_generation,1);
});

test("exact no-prior gallery acquisition rejects a racing prior and requires future move",async()=>{
 const rid="recX9tOrTfQldqs32",iso="2026-12-02T13:03:00.000Z",future="2026-12-03T16:30:00.000Z";
 const original={...op(rid,"original-gallery"),content_profile_id:"recgtK8Z7eNADNtVy",platform:"Facebook",output_type:"Facebook Photo Set",content_item_id:"recbxdvQZTDm61Ctq"};
 const owner="expired-gallery-mae-3096:"+rid+":fixture",next={...original,owner_operation_id:owner,reservation_id:scheduleReservationId(rid,owner),expired_gallery_prior_reservation:null};
 const f=makeLane();f.setNow(Date.parse("2026-12-02T15:30:00Z"));
 assert.equal((await post(f.lane,"/acquire",{...next,content_item_id:"wrong"})).body.code,"expired_gallery_scope_unverified");
 const acq=await post(f.lane,"/acquire",next);assert.equal(acq.status,200);assert.equal(acq.body.expired_gallery_prior_verified,true);
 const token={...next,fencing_generation:acq.body.fencing_generation};
 assert.equal((await post(f.lane,"/reserve",{...token,action:"move",previous_iso:iso,selected_iso:iso})).body.code,"expired_gallery_future_move_required");
 assert.equal((await post(f.lane,"/reserve",{...token,action:"move",previous_iso:iso,selected_iso:future})).status,200);
 const race=makeLane();race.setNow(Date.parse("2026-12-02T12:00:00Z"));
 assert.equal((await post(race.lane,"/acquire",original)).status,200);
 const ot={...original,fencing_generation:1};
 assert.equal((await post(race.lane,"/reserve",{...ot,selected_iso:iso})).status,200);
 assert.equal((await post(race.lane,"/begin-verify",ot)).status,200);
 assert.equal((await post(race.lane,"/commit",{...ot,authoritative_iso:iso})).status,200);
 assert.equal((await post(race.lane,"/release",ot)).status,200);
 race.setNow(Date.parse("2026-12-02T15:30:00Z"));
 assert.equal((await post(race.lane,"/acquire",next)).body.code,"predue_prior_changed");
});

test("only scoped expired immediate gallery aliases may move their exact committed prior",async()=>{
 for(const x of [{rid:"recbzkRN1wyWoBjOn",platform:"Instagram",type:"Instagram Carousel",prior:"Carousel",iso:"2026-12-05T00:52:09.089Z"},{rid:"recpycdsTXLBTD5s6",platform:"Facebook",type:"Facebook Photo Set",prior:"Multi-Image Post",iso:"2026-12-05T00:52:06.492Z"}]){
  const {lane,setNow}=makeLane();setNow(Date.parse("2026-12-04T23:00:00Z"));
  const original={...op(x.rid,"original-immediate"),content_profile_id:"recT2rbKX3MF7cVFU",platform:x.platform,output_type:x.prior,content_item_id:"recMX8tNjBxznRjRW"};
  assert.equal((await post(lane,"/acquire",original)).status,200);
  const token={...original,fencing_generation:1};
  assert.equal((await post(lane,"/reserve",{...token,selected_iso:x.iso})).status,200);
  assert.equal((await post(lane,"/begin-verify",token)).status,200);
  assert.equal((await post(lane,"/commit",{...token,authoritative_iso:x.iso})).status,200);
  assert.equal((await post(lane,"/release",token)).status,200);
  const p=(await get(lane)).body.recent_reservations[0],expected={reservation_id:p.reservation_id,fencing_generation:p.fencing_generation,scheduled_iso:p.scheduled_iso,committed_timestamp:p.committed_timestamp};
  const owner="expired-gallery-mae-3096:"+x.rid+":fixture",next={...original,output_type:x.type,owner_operation_id:owner,reservation_id:scheduleReservationId(x.rid,owner)};
  setNow(Date.parse("2026-12-05T04:00:00Z"));
  assert.equal((await post(lane,"/acquire",{...next,expired_gallery_prior_reservation:null})).body.code,"expired_gallery_scope_unverified");
  assert.equal((await post(lane,"/acquire",{...next,expired_gallery_prior_reservation:expected})).body.code,"predue_prior_changed");
  assert.equal((await post(lane,"/acquire",{...next,expired_gallery_prior_reservation:{...expected,prior_output_type:"wrong"}})).body.code,"predue_prior_changed");
  const acq=await post(lane,"/acquire",{...next,expired_gallery_prior_reservation:{...expected,prior_output_type:x.prior}});assert.equal(acq.status,200);assert.equal(acq.body.expired_gallery_prior_verified,true);
 }
});

test("Chicago expired gallery acquire accepts canonical full ledger type with legacy recent alias",async()=>{
 for(const x of [{rid:"recbzkRN1wyWoBjOn",platform:"Instagram",type:"Instagram Carousel",prior:"Carousel",iso:"2026-12-05T00:52:09.089Z"},{rid:"recpycdsTXLBTD5s6",platform:"Facebook",type:"Facebook Photo Set",prior:"Multi-Image Post",iso:"2026-12-05T00:52:06.492Z"}]){
  const {lane,state,setNow}=makeLane();setNow(Date.parse("2026-12-04T23:00:00Z"));
  // Durable full ledger stores the canonical type; recent later projects the alias.
  const original={...op(x.rid,"original-immediate"),content_profile_id:"recT2rbKX3MF7cVFU",platform:x.platform,output_type:x.type,content_item_id:"recMX8tNjBxznRjRW"};
  assert.equal((await post(lane,"/acquire",original)).status,200);
  const token={...original,fencing_generation:1};
  assert.equal((await post(lane,"/reserve",{...token,selected_iso:x.iso})).status,200);
  assert.equal((await post(lane,"/begin-verify",token)).status,200);
  assert.equal((await post(lane,"/commit",{...token,authoritative_iso:x.iso})).status,200);
  assert.equal((await post(lane,"/release",token)).status,200);
  const status=(await get(lane)).body,prior=status.recent_reservations[0];
  const key="reservation:"+prior.reservation_id,full=await state.storage.get(key);
  assert.equal(full.output_type,x.type);
  // Status projection alias (live Chicago fence shape).
  status.recent_reservations[0]={...prior,output_type:x.prior};
  await state.storage.put("meta",{...(await state.storage.get("meta")),recent_reservations:status.recent_reservations});
  const expected={reservation_id:prior.reservation_id,fencing_generation:prior.fencing_generation,scheduled_iso:prior.scheduled_iso,committed_timestamp:prior.committed_timestamp,prior_output_type:x.prior};
  const owner="expired-gallery-mae-3096:"+x.rid+":fixture",next={...original,output_type:x.type,owner_operation_id:owner,reservation_id:scheduleReservationId(x.rid,owner)};
  setNow(Date.parse("2026-12-05T17:20:00Z"));
  const acq=await post(lane,"/acquire",{...next,expired_gallery_prior_reservation:expected});
  assert.equal(acq.status,200,acq.body?.code||acq.body?.error);assert.equal(acq.body.expired_gallery_prior_verified,true);
 }
});

test("Chicago expired gallery acquire accepts full prior with scheduled_iso only",async()=>{
 const x={rid:"recbzkRN1wyWoBjOn",platform:"Instagram",type:"Instagram Carousel",prior:"Carousel",iso:"2026-12-05T00:52:09.089Z"};
 const {lane,state,setNow}=makeLane();setNow(Date.parse("2026-12-04T23:00:00Z"));
 const original={...op(x.rid,"original-immediate"),content_profile_id:"recT2rbKX3MF7cVFU",platform:x.platform,output_type:x.type,content_item_id:"recMX8tNjBxznRjRW"};
 assert.equal((await post(lane,"/acquire",original)).status,200);
 const token={...original,fencing_generation:1};
 assert.equal((await post(lane,"/reserve",{...token,selected_iso:x.iso})).status,200);
 assert.equal((await post(lane,"/begin-verify",token)).status,200);
 assert.equal((await post(lane,"/commit",{...token,authoritative_iso:x.iso})).status,200);
 assert.equal((await post(lane,"/release",token)).status,200);
 const prior=(await get(lane)).body.recent_reservations[0];
 const key="reservation:"+prior.reservation_id,full=await state.storage.get(key);
 await state.storage.put(key,{...full,authoritative_iso:null,output_type:x.type});
 await state.storage.put("meta",{...(await state.storage.get("meta")),recent_reservations:[{...prior,output_type:x.prior}]});
 const expected={reservation_id:prior.reservation_id,fencing_generation:prior.fencing_generation,scheduled_iso:prior.scheduled_iso,committed_timestamp:prior.committed_timestamp,prior_output_type:x.prior};
 const owner="expired-gallery-mae-3096:"+x.rid+":fixture",next={...original,output_type:x.type,owner_operation_id:owner,reservation_id:scheduleReservationId(x.rid,owner)};
 setNow(Date.parse("2026-12-05T17:40:00Z"));
 const acq=await post(lane,"/acquire",{...next,expired_gallery_prior_reservation:expected});
 assert.equal(acq.status,200,acq.body?.code||acq.body?.error);assert.equal(acq.body.expired_gallery_prior_verified,true);
});
