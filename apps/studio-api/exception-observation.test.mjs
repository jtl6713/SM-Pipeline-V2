import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {pinHomeExceptionObservation,handleExceptionObservationRequest} from "./exception-observation.mjs";

const id="5cc2f50e-6b39-4d1a-aed1-d47028088772";
const observation={id,observed_at:"2026-11-29T18:40:00.000Z"};
const verified={generation:"manual-fixture",at:Date.parse(observation.observed_at)+1000,complete:true,schemaVersion:6,readSource:"supabase",
 exception_observation_id:id,exception_observed_at:observation.observed_at,rows:[{id:"recAAAAAAAAAAAAAA",failed:0,approved_past_due:2,approved_missing_date:0}]};

test("pins the actual published generation and verifies exact R2 readback",async()=>{
 let stored=null,writes=0;
 const env={STUDIO_MEDIA:{put:async(_k,v)=>{stored=v;writes++},get:async()=>({json:async()=>JSON.parse(stored)})}};
 await pinHomeExceptionObservation(env,verified,observation);
 assert.equal(writes,1);
 assert.deepEqual(JSON.parse(stored),verified);
 await pinHomeExceptionObservation(env,verified,null);
 assert.equal(writes,1);
 await assert.rejects(()=>pinHomeExceptionObservation(env,verified,{...observation,id:"different"}),/binding not verified/);
 assert.equal(writes,1);
});

test("pin rejects wrong clock and failed durable readback",async()=>{
 let writes=0;
 const env={STUDIO_MEDIA:{put:async()=>{writes++},get:async()=>({json:async()=>({...verified,generation:"other"})})}};
 await assert.rejects(()=>pinHomeExceptionObservation(env,verified,{...observation,observed_at:"different"}),/binding not verified/);
 assert.equal(writes,0);
 await assert.rejects(()=>pinHomeExceptionObservation(env,verified,observation),/readback failed/);
 assert.equal(writes,1);
});

test("observation endpoint refuses unscoped capture, invalid release and stale-cache reads",async()=>{
 class HttpError extends Error{constructor(status,message){super(message);this.status=status;}}
 const deps={HttpError,mapOutput:()=>{throw Error("unexpected mapping")},respond:()=>{throw Error("unexpected response")}};
 const call=(q,method="GET")=>handleExceptionObservationRequest(new Request("https://example.test/counts?"+q,{method}),{},deps);
 await assert.rejects(()=>call("observation_action=capture&observation_id="+id,"POST"),/Invalid exception observation action/);
 await assert.rejects(()=>call("observation_action=release&observation_id=invalid","POST"),/Invalid exception observation action/);
 await assert.rejects(()=>call("observation_id="+id),/fresh=1/);
 await assert.rejects(()=>call("observation_action=publish","POST"),/Invalid exception observation action/);
});

test("SQL capture is bounded, service-only, independently scoped and never changes business rows",()=>{
 const sql=fs.readFileSync(new URL("./migrations/20261129_atomic_exception_observation_3096.sql",import.meta.url),"utf8");
 assert.match(sql,/security invoker set search_path = ''/i);
 assert.match(sql,/revoke all on function public\.capture_studio_exception_observation\(\) from public,anon,authenticated/i);
 assert.match(sql,/pg_try_advisory_xact_lock/);
 assert.match(sql,/limit 12001/);
 assert.match(sql,/source_count>12000/);
 assert.match(sql,/home_failure_candidate/);
 assert.match(sql,/p\.scheduled_post_date<=at_time/);
 assert.match(sql,/from public\.platform_outputs p/);
 assert.doesNotMatch(sql,/(?:update|delete from|insert into) public\.platform_outputs/i);
});
