import test from "node:test";
import assert from "node:assert/strict";
import {distantCandidate,distantBookingSafe,findEarlierMaeSlot,advanceDistantFactoryBooking,runFactoryMaeQualitySweep,SWEEP_KEY,ADVANCE_RECEIPT} from "./factory-mae-quality-sweep.mjs";
import {maeZonedWallToUtcMs} from "./mae-schedule.mjs";

const now=Date.parse("2027-01-01T08:00:00Z"), old="2027-03-30T20:30:00.000Z", approved="2026-12-31T03:00:00.000Z";
const profileId="recT2rbKX3MF7cVFU",uuid="3d0d5221-9e53-4513-972c-67b70963a97d",recordId="recg9sZggvNOGQO54",id="7b8504a1-34ab-4f20-8ac3-082bfba046e4",content="recYzY6G9RbazfB8C",request="req-original-approval",actor="recaKAksAFrEv21RO";
const lane={profileId,uuid,zone:"America/Chicago",platform:"Facebook"};
const makeDiscovery=(l=lane)=>({id,airtable_record_id:recordId,output_number:12345,platform_output_type:l.platform==="YouTube"?"YouTube Short":"Facebook Photo Set",content_item_airtable_id:content,
  scheduled_post_date:old,studio_scheduled_at:old,updated_at:approved,request_id:request,authority:"supabase",actor:"authenticated_factory_submission",actor_id:actor,
  approved_at:approved,original_slot:old,receipt_id:recordId,receipt_number:"12345",receipt_profile:profileId,scheduled:"true",published:"false"});
const makeRow=(l=lane)=>({
 id,airtable_record_id:recordId,output_number:12345,content_profile_id:uuid,content_item_id:"3ca60cda-05b6-473c-8e83-6d5b7a66d5c6",content_item_airtable_id:content,
 platform:l.platform,platform_output_type:l.platform==="YouTube"?"YouTube Short":"Facebook Photo Set",studio_output_type:l.platform==="YouTube"?"Short":"Multi-Image Post",output_title:"City sights",
 output_status:"Approved for Publishing",review_status:"Approved",publish_status:"Ready to Schedule",publish_method:"Automated",
 render_status:l.platform==="YouTube"?"Rendered":"Native Photo Route",fb_publish_status:l.platform==="YouTube"?null:"Ready for Assets",
 selected_clip_count:9,image_count:9,assets_ready_count:9,image_output_selected:true,do_not_publish:false,auto_publish_enabled:true,publish_retry_eligible:false,
 scheduled_post_date:old,studio_scheduled_at:old,youtube_scheduled_publish_at:l.platform==="YouTube"?old:null,updated_at:approved,
 content:{id:"3ca60cda-05b6-473c-8e83-6d5b7a66d5c6",airtable_record_id:content,content_profile_id:uuid,production_request_id:null},
 profile:{id:uuid,airtable_record_id:profileId,market_name:"Chicago",tz_upper:"America/Chicago"},
 error_messages:{SM_Factory_Supabase_Approval_Receipt:{authority:"supabase",actor_provenance:"authenticated_factory_submission",approval_actor_record_id:actor,
 request_id:request,output_record_id:recordId,profile_record_id:profileId,output_number:12345,approved_at:approved,
 scheduled:true,published:false,scheduled_for:old,scheduled_timezone:l.zone},unchanged:"preserved"}
});
test("candidate discovery excludes changed schedules, late new approvals, unauthenticated and key-date",()=>{
 assert.ok(distantCandidate(makeDiscovery(),lane,now));
 for(const mutation of [r=>r.updated_at="2027-01-01T02:00Z",r=>r.original_slot="2027-02-01",r=>r.key_date="2027-03-30",
  r=>r.actor="legacy_batch_actor_not_captured",r=>r.receipt_profile="recother",r=>r.scheduled_post_date="2027-01-03T00:00Z"]){
  const r=makeDiscovery();mutation(r);assert.equal(distantCandidate(r,lane,now),null);
 }
});
test("exact qualification protects genuine holds, changed ownership, provider activity, seasons, gallery counters and existing correction",()=>{
 const c=distantCandidate(makeDiscovery(),lane,now);
 assert.equal(distantBookingSafe(makeRow(),c,lane,now),true);
 for(const mutation of [r=>r.do_not_publish=true,r=>r.error_messages.FB_Post_ID="remote",r=>r.error_messages.Publish_Attempt_Count=1,
   r=>r.error_messages.Studio_Key_Date="2027-03-30",r=>r.output_title="Centennial Fountain",r=>r.content.content_profile_id="wrong",
   r=>r.assets_ready_count=8,r=>r.updated_at="2027-01-01T02:00Z",r=>r.fb_publish_status="Published",r=>r.error_messages[ADVANCE_RECEIPT]={} ,r=>r.publish_next_retry_at="2027-01-04"]){
   const r=makeRow();mutation(r);assert.equal(distantBookingSafe(r,c,lane,now),false);
 }
});
test("earlier MAE uses only nearest indexed occupancy slice when possible and respects durable spacing",async()=>{
 const c=distantCandidate(makeDiscovery(),lane,now),calls=[];
 // 05:30 Central 11:30 UTC occupied; 11:30 Central and evening occupied.
 const occupied=[11.5,17.5,22.5].map((h,i)=>({id:"00000000-0000-0000-0000-"+String(i+1).padStart(12,"0"),scheduled_post_date:new Date(Date.UTC(2027,0,1,h, h%1?30:0)).toISOString()}));
 const slot=await findEarlierMaeSlot(async q=>{calls.push(q);return occupied;},lane,c,now,90,[{scheduled_iso:"2027-01-01T13:00Z"}]);
 assert.equal(slot,"2027-01-01T19:00:00.000Z");assert.equal(calls.length,1);assert.match(calls[0],/select=id,scheduled_post_date/);
});
test("genuine capacity ends without overflow or changing the original slot",async()=>{
 const c={...distantCandidate(makeDiscovery(),lane,now),old:"2027-01-09T00:00:00Z"};
 const rows=[];for(let day=1;day<=9;day++)for(const [h,m] of [[5,30],[7,0],[11,30],[13,0],[16,30],[18,0]])
 rows.push({id:"00000000-0000-0000-0000-"+String(rows.length+1).padStart(12,"0"),scheduled_post_date:new Date(maeZonedWallToUtcMs(2027,1,day,h,m,lane.zone)).toISOString()});
 assert.equal(await findEarlierMaeSlot(async()=>rows,lane,c,now,90), "");
});
function txnFixture(l=lane,{mutate=null,ambiguous=false}={}){
 let current=makeRow(l);if(mutate)mutate(current);const calls=[];
 const atomic=async(env,args,cb)=>{
   assert.equal(args.platform_output_record_id,recordId);assert.equal(args.content_item_id,content);assert.equal(args.output_type,current.platform_output_type);
   const plan=await cb.plan({occupied_reservations:[]});
   const proof=await cb.write(plan,{token:{reservation_id:"test-reservation",fencing_generation:19}});
   assert.equal(await cb.verify(proof,plan),proof.scheduled_for);return {atomic_schedule:true,value:proof};
 };
 const rest=async(q,o)=>{
   calls.push({q,o});
   if(o?.method==="PATCH"){assert.match(q,/updated_at=eq\./);assert.equal(o.headers.Prefer,"return=representation");Object.assign(current,structuredClone(o.body));
     if(ambiguous)throw Error("unknown write");return [{id}];}
   if(q.includes("select=id,scheduled_post_date"))return [];
   if(q.includes("advance:error_messages"))return [{...current,approval:current.error_messages.SM_Factory_Supabase_Approval_Receipt,advance:current.error_messages[ADVANCE_RECEIPT]}];
   return [structuredClone(current)];
 };
 return {c:distantCandidate(makeDiscovery(l),l,now),calls,get row(){return current;},deps:{now:()=>now,setting:async()=>({fields:{Setting_Value:"90"}}),atomic,rest}};
}
test("atomic move preserves original approval and prior metadata; YouTube clocks move together",async()=>{
 for(const l of [lane,{...lane,platform:"YouTube"}]){
   const f=txnFixture(l);const r=await advanceDistantFactoryBooking({},l,f.c,f.deps);
   assert.equal(r.status,"moved");assert.equal(f.row.error_messages.SM_Factory_Supabase_Approval_Receipt.scheduled_for,old);
   assert.equal(f.row.error_messages.unchanged,"preserved");assert.equal(f.row.publish_retry_eligible,false);
   assert.equal(f.row.scheduled_post_date,r.proof.scheduled_for);assert.equal(f.row.studio_scheduled_at,r.proof.scheduled_for);
   if(l.platform==="YouTube")assert.equal(f.row.youtube_scheduled_publish_at,r.proof.scheduled_for);
   assert.equal(f.calls.filter(x=>x.o?.method==="PATCH").length,1);
 }
});
test("changed or ambiguous candidate never blindly retries",async()=>{
 const f=txnFixture(lane,{mutate:r=>r.error_messages.FB_Post_ID="sent"});
 assert.equal((await advanceDistantFactoryBooking({},lane,f.c,f.deps)).status,"retained_changed_or_protected");
 assert.equal(f.calls.length,1);
 const g=txnFixture(lane,{ambiguous:true});assert.equal((await advanceDistantFactoryBooking({},lane,g.c,g.deps)).status,"retained_ambiguous");
 assert.equal(g.calls.filter(x=>x.o?.method==="PATCH").length,1);
});
function bucketFixture(){
 const map=new Map();let version=0;
 const bucket={get:async k=>{const x=map.get(k);return x?{etag:x.etag,json:async()=>JSON.parse(x.v)}:null;},
 put:async(k,v,o)=>{const old=map.get(k);if(o?.onlyIf instanceof Headers&&old)return null;if(o?.onlyIf?.etagMatches!==undefined&&old?.etag!==o.onlyIf.etagMatches)return null;
 const etag=String(++version);map.set(k,{etag,v});return {etag};}};
 return {bucket,state:()=>JSON.parse(map.get(SWEEP_KEY).v),map};
}
test("finite sweep admits one exact item, skips disabled lanes and does zero SQL when complete or throttled",async()=>{
 const f=bucketFixture(),env={SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"fixture",STUDIO_MEDIA:f.bucket};let clock=now,reads=0,moves=0;
 const profiles=["recT2rbKX3MF7cVFU","recF7UAn0LkMZZrWZ","recgtK8Z7eNADNtVy","recpNlNn6U6eq0M9r"].map((p,i)=>({id:i===0?uuid:"00000000-0000-0000-0000-"+String(i).padStart(12,"0"),airtable_record_id:p,tz_upper:"America/Chicago"}));
 const deps={now:()=>clock,laneEnabled:(e,p,platform)=>p===profileId&&platform==="Facebook",lockProfile:async()=>true,unlockProfile:async()=>{},lockOutput:async(b,i,f)=>f(),
 rest:async q=>{reads++;if(q.startsWith("content_profiles"))return profiles;assert.match(q,/order=scheduled_post_date.desc,id.desc&limit=25/);return [makeDiscovery()];},
 advance:async()=>{moves++;return {status:"moved",proof:{scheduled_for:"2027-01-01T11:30Z"}};}};
 assert.equal(await runFactoryMaeQualitySweep(env,deps),"moved");assert.equal(reads,2);assert.equal(moves,1);
 assert.equal(await runFactoryMaeQualitySweep(env,deps),"idle");assert.equal(reads,2);
 clock+=61000;assert.equal(await runFactoryMaeQualitySweep(env,deps),"complete");assert.equal(reads,2);
 clock+=61000;assert.equal(await runFactoryMaeQualitySweep(env,deps),"idle");assert.equal(reads,2);
 assert.equal(f.state().lanes[0].moved,1);assert.equal(f.state().lanes[0].candidates,1);assert.equal(f.state().lanes[0].attempts,1);
 assert.equal(f.state().lanes.filter(l=>l.unavailable).length,15);
});

test("earliest window expansion reads only new ranges, never rescans the first 14 days",async()=>{
 const c=distantCandidate(makeDiscovery(),lane,now),calls=[];
 const rows=[];for(let d=1;d<=14;d++)for(const [h,m] of [[5,30],[7,0],[11,30],[13,0],[16,30],[18,0]])
  rows.push({id:"00000000-0000-0000-0000-"+String(rows.length+1).padStart(12,"0"),scheduled_post_date:new Date(maeZonedWallToUtcMs(2027,1,d,h,m,lane.zone)).toISOString()});
 const slot=await findEarlierMaeSlot(async q=>{calls.push(q);return calls.length===1?rows:[];},lane,c,now,90);
 assert.equal(slot,"2027-01-15T11:30:00.000Z");assert.equal(calls.length,2);
 const first=new URL("https://fixture/"+calls[0]).searchParams.getAll("scheduled_post_date");
 const second=new URL("https://fixture/"+calls[1]).searchParams.getAll("scheduled_post_date");
 assert.equal(second[0].slice(3),first[1].slice(4));assert.match(second[0],/^gt\./);
});
test("unknown source Key Date and unavailable saved horizon never cause a schedule write",async()=>{
 const f=txnFixture(lane,{mutate:r=>r.content.production_request_id="3ca60cda-05b6-473c-8e83-6d5b7a66d5c6"});
 const base=f.deps.rest;
 f.deps.rest=async(q,o)=>q.startsWith("production_requests")?[{id:"3ca60cda-05b6-473c-8e83-6d5b7a66d5c6",idea_candidates:{key_date:{date:"2027-03-30"}}}]:base(q,o);
 assert.equal((await advanceDistantFactoryBooking({},lane,f.c,f.deps)).status,"retained_key_date_or_source_unverified");
 assert.equal(f.calls.filter(x=>x.o?.method==="PATCH").length,0);
 const g=txnFixture();g.deps.setting=async()=>null;assert.equal((await advanceDistantFactoryBooking({},lane,g.c,g.deps)).status,"retained_horizon_unverified");assert.equal(g.calls.length,1);
});
