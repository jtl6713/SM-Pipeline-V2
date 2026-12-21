import test from "node:test";
import assert from "node:assert/strict";
import {TARGETS,runExactRematch,exactAction,safeObservation} from "./issue3334-two-exact-rematch.mjs";
const now=()=>Date.parse("2026-12-16T22:00:00Z");
function fixture(t,opts={}){
 const profile="recT2rbKX3MF7cVFU",writes=[];
 const assets=t.old.map(id=>({media_asset_record_id:id,source:"idea_photo_wait",media_kind:"photo",google_drive_file_id:"id",location:"wrong"}));
 const i={id:t.idea,candidate_id:t.number,title:t.title,content_profile_links:[profile],status:"Generated",production_mode:"automatic",production_source:"idea",content_type:t.type,carousel_slide_count_min:t.min,carousel_slide_count_max:t.max,is_on_hold:false,photo_listening_paused:false,production_notes:"",photo_wait_status:"Ready",photo_match:{action:"ready",selected:t.old.map(id=>({id,confidence:"high"}))},matched_media_asset_links:[...t.old],production_request_id:t.request,production_request_links:[t.request],...opts.idea};
 const r={id:t.request,production_request_id:t.business,idea_candidate_links:[t.idea],idea_record_id:t.idea,active:true,status:"Draft",studio_production_job:{},production_notes:"origin=autonomous",studio_master_assets:assets,...opts.request};
 const get=async p=>{
  if(p.startsWith("/api/operations/profiles?"))return {ok:true,selected_only:true,profiles:[{id:profile,active:true,autonomous_produce_enabled:!opts.disabled}]};
  if(p==="/api/ideas/"+t.idea)return {record:structuredClone(i)};
  if(p==="/api/production-requests/"+t.request+"?fields=producer-progress")return {ok:true,record:{id:t.request,status:r.status,updated_at:opts.changedRevision?"2026-12-16T22:00:00Z":t.requestUpdated,revision:opts.revision?{id:"fpr-123",state:"pending"}:null,receipt:null,historical_disposition:null,job:opts.activeJob?{id:"fpr-123",step:"running"}:null}};
  if(p==="/api/admin/ready-production-diagnostic?ideas="+t.idea)return {ok:true,read_only:true,source:"worker_r2_binding",heartbeat:{updated_at:opts.stale?"2026-12-15T00:00:00Z":new Date(now()).toISOString()},jobs:[{idea_id:t.idea,found:true,status:opts.live?"running":"retry_wait",lease_expires_ms:opts.live?now()+60000:0,production_request_id:t.request,last_error:opts.error||"Photo-ready media needs correction: "+t.old[0],next_attempt_ms:opts.shortBackoff?now()+1000:now()+20*60*1000}]};
  throw Error("unknown_path");
 };
 const post=async(p,b)=>{
  writes.push([p,b]);assert.equal(p,"/api/ideas/"+t.idea+"/match-photos");assert.deepEqual(b,{force:false});
  if(opts.ambiguous)throw Error("timeout_unknown");
  const ids=[...t.verified].slice(0,t.max);
  if(opts.wrong)ids[0]=t.old[0];
  i.matched_media_asset_links=ids;
  r.studio_master_assets=ids.map(id=>({media_asset_record_id:id,source:"idea_photo_wait",media_kind:"photo",google_drive_file_id:"id",location:t.number===2664?"Chicago Cultural Center, The Loop":"Pilsen, Chicago",name:t.number===2664?"Tiffany Dome":"Pilsen murals"}));
  if(opts.wrong)r.studio_master_assets[0].location="Wicker Park";
  return {ok:true,record:i,production_request:r,photo_wait:{action:"ready"}};
 };
 return {get,post,writes};
}
test("remaining exact Idea uses exactly one nonforced authorized matcher and verify fresh masters",async()=>{for(const t of TARGETS){const f=fixture(t);const r=await runExactRematch(t,f.get,f.post,now,async()=>{});assert.equal(r.matched,true,JSON.stringify(r));assert.equal(f.writes.length,1);}});
test("no mutation with changed selection, hold, manual mode, changed draft revision, producer revision, live claim, stale heartbeat or disabled profile",async()=>{const t=TARGETS[0];for(const opts of [{idea:{matched_media_asset_links:["different"]}},{idea:{is_on_hold:true}},{idea:{production_mode:"manual"}},{request:{status:"Promoted"}},{activeJob:true},{changedRevision:true},{revision:true},{live:true},{stale:true},{disabled:true},{shortBackoff:true},{error:"different"}]){const f=fixture(t,opts);const r=await runExactRematch(t,f.get,f.post,now,async()=>{});assert.equal(r.attempted,false,JSON.stringify(r));assert.equal(f.writes.length,0);}});
test("ambiguous result never retried and incorrect actual place never counted",async()=>{for(const opts of [{ambiguous:true},{wrong:true}]){const f=fixture(TARGETS[0],opts);const r=await runExactRematch(TARGETS[0],f.get,f.post,now,async()=>{});assert.equal(r.matched,false);assert.equal(f.writes.length,1);}});
test("bridge only accepts exact authenticated method/path and no arbitrary parameters",()=>{const token="x".repeat(48),r=(method,path,secret=token)=>new Request("https://example.test"+path,{method,headers:{"X-3334-Acceptance-Token":secret}});assert.equal(exactAction(r("GET","/ready"),token),"ready");assert.equal(exactAction(r("POST","/match/2663"),token).idea,TARGETS[0].idea);for(const request of [r("POST","/match/9999"),r("GET","/match/2664"),r("POST","/match/2664"),r("POST","/match/2663?idea=other"),r("POST","/match/2663","wrong"),r("POST","/ready")])assert.equal(exactAction(request,token),null)});

test("a live Pilsen claim is read-only until the existing producer releases it",async()=>{
  const opts={live:true};const f=fixture(TARGETS[0],opts);let waits=0;
  const result=await runExactRematch(TARGETS[0],f.get,f.post,now,async()=>{assert.equal(f.writes.length,0);waits++;opts.live=false});
  assert.equal(waits,1);assert.equal(result.matched,true,JSON.stringify(result));assert.equal(f.writes.length,1);
});

test("read-only observation exposes only the fixed pair and never the raw ownership token or last error",()=>{
 const pack={ok:true,read_only:true,source:"worker_r2_binding",heartbeat:{status:"running"},jobs:[{idea_id:"recInsSQeg8uYfbb9",found:true,status:"running",lease_expires_ms:now()+1000,owner:"private-token",last_error:"private-error"},{idea_id:"reclVjWmg8dEgeIl0",found:false}]};
 const r=safeObservation(pack,now());assert.equal(r.jobs[0].lease_active,true);assert.equal(r.jobs.length,2);assert.doesNotMatch(JSON.stringify(r),/private-token|private-error/);
 assert.throws(()=>safeObservation({...pack,jobs:[pack.jobs[0],{idea_id:"other"}]},now()));
});
