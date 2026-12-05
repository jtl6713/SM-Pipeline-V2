import test from "node:test";
import assert from "node:assert/strict";
import {GALLERY_EXPIRED_CHECKED_AT,GALLERY_EXPIRED_SCOPE,GALLERY_EXPIRED_PENDING,galleryExpiredEntry,recoverGalleryExpiredMae,galleryExpiredPrior,galleryExpiredBooking,selectExpiredGalleryCandidates,expiredGalleryPrewriteDeferral,verifyExpiredGalleryBytes,chicagoGalleryQuarantineProbe,reconcileChicagoGalleryQuarantine} from "./gallery-expired-mae.mjs";
import {HISTORICAL_MEDIA_KEYS,historicalSnapshot,HISTORICAL_RECEIPT,HISTORICAL_PROOF} from "./historical-backlog-mae.mjs";
import {scheduleReservationId} from "./schedule-reservation-authority.mjs";
const now=()=>Date.parse(GALLERY_EXPIRED_CHECKED_AT)+60000,archive="Studio_3096_Gallery_Expired_Archived_v1";
const clips=x=>x.slides.map((v,i)=>({order:i+1,url:v.url,googleDriveFileId:v.drive,mediaAssetRecordId:v.family,aspect_ratio:"4:5",source:"legacy_approved_slide_reconstruction"}));
function make(x){
 const r=Object.fromEntries(HISTORICAL_MEDIA_KEYS.map(k=>[k,null]));
 const cl=clips(x);
 Object.assign(r,{id:x.id,airtable_record_id:x.rid,output_number:x.n,content_profile_id:x.uuid,content_item_id:"11111111-1111-4111-8111-111111111111",content_item_airtable_id:x.item,platform:x.platform,platform_output_type:x.type,studio_output_type:x.studio_type,fb_image_publish_mode:x.fb_mode,fb_resolved_publish_mode:x.fb_resolved,aspect_ratio:"4:5",selected_assets:x.reconstruct?null:{aspect_ratio:"4:5",selected_clips:cl},render_clip_list:x.reconstruct?null:cl,selected_clip_count:x.count,image_count:x.count,output_caption:"original approved caption",review_status:"Approved",output_status:"Approved for Publishing",publish_status:x.publish_status,render_status:"Native Photo Route",publish_method:"Automated",auto_publish_enabled:x.auto,publish_retry_eligible:x.retry,do_not_publish:false,scheduled_post_date:x.slot,studio_scheduled_at:x.secondary,fb_publish_status:x.fb_stage,ig_carousel_status:x.stage,
 error_messages:{Review_Decision_At:x.approval,Studio_Publish_Dispatch_Count:x.dispatch_count,...(x.old_historical?{[HISTORICAL_RECEIPT]:{state:"committed",reservation_id:x.rid+"::old",fencing_generation:1,scheduled_for:x.slot},[HISTORICAL_PROOF]:{old:true}}:{}),...(x.note==null?{}:{Studio_Publish_Dispatch_Note:x.note}),...(x.attempts==null?{}:{Publish_Attempt_Count:x.attempts}),...(x.parent?{IG_Carousel_Parent_Container_ID:x.parent,IG_Carousel_Parent_Response_JSON:{id:x.parent,status:"FINISHED"}}:{})}});
 return {row:r,record:{id:x.rid,fields:{}},profileId:x.profile,profileUuid:x.uuid,profileTimeZone:x.tz};
}
function fixture(x,{fenced=false,ledger=true,wrongChild=false,wrongOwner=false,noPrior=false}={}){
 let e=make(x),p,committed=false,phases=[];
 let slides=x.slides.map((v,i)=>({airtable_record_id:v.id,current_order:i+1,deleted_from_carousel:false,ig_child_container_id:v.child,fields:{"Platform Output":[x.rid],PO_Output_ID:[x.n],"Slide Number":i+1,"Final Image URL":clips(x)[i].url,Asset_4x5_Public_URL:clips(x)[i].url,Asset_4x5_Public_Status:"Ready","Review Status":"Final Approved",Shared_Asset_Approved:true,Asset_4x5_File_URL:"https://drive.google.com/file/d/"+v.drive+"/view",...(x.reconstruct?{}:{"Google Drive File ID":v.drive,Asset_Family_Key:v.family}),...(v.child?{IG_Child_Container_ID:v.child,IG_Child_Container_Status:"IN_PROGRESS"}:{})}}));
 if(wrongChild)slides[0].ig_child_container_id="unexpected";
 const assets=x.slides.map(v=>({airtable_record_id:v.family,active:true,do_not_use:false,asset_status:"Available",google_drive_file_id:v.drive,metadata:{rights_status:"Owned",content_profile_airtable_id:wrongOwner?"wrong":x.profile}}));
 const lane=()=>({ok:true,schema:"studio.schedule-reservation-lane.1",lane:{content_profile_id:x.profile,platform:x.platform.toLowerCase()},lock:{},recent_reservations:committed&&ledger?[{reservation_id:p.reservation_id,platform_output_record_id:x.rid,fencing_generation:7,output_type:x.type,content_item_id:x.item,scheduled_iso:p.scheduled_for,committed_timestamp:new Date(now()+1).toISOString()}]:noPrior?[]:[{reservation_id:x.rid+"::old",platform_output_record_id:x.rid,fencing_generation:1,output_type:x.prior_type??x.type,content_item_id:x.item,scheduled_iso:x.slot,committed_timestamp:new Date(Date.parse(x.slot)-60000).toISOString()}]});
 const deps={read:async()=>structuredClone(e),readLane:async()=>lane(),claim:async()=>true,release:async()=>{},lock:fn=>fn(),fence:async()=>fenced,enabled:()=>true,verifyBytes:async()=>true,
 rest:async(q,o)=>{if(q.startsWith("carousel_slides?"))return structuredClone(slides);if(q.startsWith("media_assets?"))return structuredClone(assets);if(!q.startsWith("rpc/"))return [];const {p_expected_bag,p_phase,p_receipt}=o.body;assert.deepEqual(p_expected_bag,e.row.error_messages);phases.push(p_phase);
 const r=e.row;
 if(p_phase==="reserve"){p=p_receipt;assert.equal(r.auto_publish_enabled,true);Object.assign(r,{scheduled_post_date:p.scheduled_for,studio_scheduled_at:p.scheduled_for,auto_publish_enabled:false,publish_retry_eligible:false});r.error_messages[GALLERY_EXPIRED_PENDING]=p;}
 else{assert.equal(committed,true);assert.equal(ledger,true);const orig={...r.error_messages};delete orig[GALLERY_EXPIRED_PENDING];const b=Object.fromEntries(Object.entries(orig).filter(([k])=>k!==HISTORICAL_PROOF&&k!==HISTORICAL_RECEIPT));b[archive]={original_bag:orig};
 if(x.reconstruct){r.selected_assets={aspect_ratio:"4:5",selected_clips:clips(x)};r.render_clip_list=clips(x);}
 slides=slides.map((s,i)=>({...s,ig_child_container_id:null,fields:{...Object.fromEntries(Object.entries(s.fields).filter(([k])=>!k.startsWith("IG_Child_Container_"))),"Google Drive File ID":x.slides[i].drive,Asset_Family_Key:x.slides[i].family}}));
 r.publish_status="Ready to Schedule";r.ig_carousel_status=x.platform==="Instagram"?"Ready for Asset Prep":null;
 r.error_messages={...b,[HISTORICAL_RECEIPT]:p_receipt,[HISTORICAL_PROOF]:{version:"3096-historical-qualification-v1",authorization_comment:"7264651050",output_record_id:x.rid,profile_record_id:x.profile,checked_at:GALLERY_EXPIRED_CHECKED_AT,original_scheduled_at:x.slot,original_approval_at:x.approval,source_commit:p_receipt.qualification_commit,workflow_run:p_receipt.qualification_run,historical_nonpublication_proved:false,provider_disposition:"no_known_success_or_active_operation",technical:{original_approved_revision:true,full_decode:true,geometry_duration_audio:true,source_ownership:true,sha256:x.hashes},media:historicalSnapshot(r),original_history:b}};r.publish_retry_eligible=true;r.auto_publish_enabled=true;}return [{id:x.id}];},
 atomic:async(args,cbs)=>{const owner_operation_id="expired-gallery-mae-3096:"+x.rid+":"+x.hashes[0],reservation_id=scheduleReservationId(x.rid,owner_operation_id),fencing_generation=7;assert.equal(args.owner_operation_id,owner_operation_id);if(noPrior)assert.equal(args.expired_gallery_prior_reservation,null);
 const plan=await cbs.plan({token:{platform_output_record_id:x.rid,owner_operation_id},reservation_id,fencing_generation,expired_gallery_prior_verified:true,occupied_reservations:[]});await cbs.write(plan,{});assert.equal(e.row.publish_retry_eligible,false);assert.equal(e.row.auto_publish_enabled,false);await cbs.verify();committed=true;return {atomic_schedule:true,commit:true,reservation_id,fencing_generation};}};
 return {deps,phases,get:()=>e};
}
test("exact six, 32 slides, original flags and remote IDs",()=>{assert.equal(GALLERY_EXPIRED_SCOPE.length,6);assert.equal(GALLERY_EXPIRED_SCOPE.reduce((n,x)=>n+x.count,0),32);assert.equal(GALLERY_EXPIRED_SCOPE.filter(x=>x.reconstruct).length,0);
 assert.equal(galleryExpiredEntry(make(GALLERY_EXPIRED_SCOPE[1]),Date.parse("2026-12-02T15:27:47.917Z")).reason,"gallery_expired_original_slot_or_proof_changed");
 for(const x of GALLERY_EXPIRED_SCOPE){assert.equal(galleryExpiredEntry(make(x),now()).ok,true);for(const change of [e=>e.row.output_number++,e=>e.row.error_messages.Platform_Media_ID="known",e=>e.row.publish_hold_reason="owner",e=>e.row.error_messages.Publish_Locked_By="active",e=>e.row.auto_publish_enabled=false,e=>e.row.error_messages.IG_Carousel_Parent_Container_ID="changed"]){const e=make(x);change(e);assert.equal(galleryExpiredEntry(e,now()).ok,false);}}
});
test("all six exact packages archive only after matching committed ledger",async()=>{for(const x of GALLERY_EXPIRED_SCOPE){const f=fixture(x);const o=await recoverGalleryExpiredMae({},x.rid,{horizonDays:30,now},f.deps);assert.equal(o.rescheduled,true);assert.deepEqual(f.phases,["reserve","finalize"]);assert.equal(f.get().row.error_messages.Publish_Attempt_Count??null,x.attempts);assert.equal(f.get().row.error_messages.Studio_Publish_Dispatch_Count,x.dispatch_count);}});
test("fence, changed child, wrong source or ambiguous commit never rearm",async()=>{for(const opts of [{fenced:true},{wrongChild:true},{wrongOwner:true},{ledger:false}]){const x=GALLERY_EXPIRED_SCOPE[0],f=fixture(x,opts);const o=await recoverGalleryExpiredMae({},x.rid,{horizonDays:30,now},f.deps);assert.equal(o.rescheduled,undefined);assert.equal(f.get().row.publish_retry_eligible,opts.ledger===false?false:x.retry);assert.equal(f.get().row.auto_publish_enabled,opts.ledger===false?false:true);assert.deepEqual(f.phases,opts.ledger===false?["reserve"]:[]);}});

test("original explicit FB mode is preserved, absent or conflicting mode fails closed",()=>{for(const x of GALLERY_EXPIRED_SCOPE.filter(v=>v.platform==="Facebook")){assert.equal(galleryExpiredEntry(make(x),now()).ok,true);for(const change of [r=>r.fb_image_publish_mode=null,r=>r.fb_image_publish_mode="Slideshow Reel",r=>r.fb_resolved_publish_mode="Slideshow Reel",r=>r.studio_output_type="Reel"]){const e=make(x);change(e.row);assert.equal(galleryExpiredEntry(e,now()).ok,false);}}});


test("missing/changed prior booking and changed public bytes cannot enter reserve",async()=>{
 for(const x of GALLERY_EXPIRED_SCOPE){
  const f=fixture(x);
  const lane=await f.deps.readLane();
  assert.ok(galleryExpiredPrior(f.get(),lane));
  assert.equal(galleryExpiredPrior(f.get(),{...lane,recent_reservations:[]}),null);
  assert.equal(galleryExpiredPrior(f.get(),{...lane,quarantine:{reason:"ambiguous"}}),null);
  assert.equal(galleryExpiredPrior(f.get(),{...lane,recent_reservations:[{...lane.recent_reservations[0],scheduled_iso:"2026-12-03T00:00:00.000Z"}]}),null);
  f.deps.verifyBytes=async()=>false;
  const result=await recoverGalleryExpiredMae({},x.rid,{horizonDays:30,now},f.deps);
  assert.equal(result.rescheduled,undefined);assert.deepEqual(f.phases,[]);
 }
 const bytes=new Uint8Array(128).fill(7);
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
 const x={slides:[{url:"https://example.invalid/approved.jpg",sha256:digest}]};
 const response=()=>new Response(bytes,{headers:{"content-type":"image/jpeg","content-length":String(bytes.length)}});
 assert.equal(await verifyExpiredGalleryBytes(x,async()=>response()),true);
 assert.equal(await verifyExpiredGalleryBytes({slides:[{...x.slides[0],sha256:"0".repeat(64)}]},async()=>response()),false);
});

test("approved gallery byte proof works without AbortSignal.timeout and retains redirect, length, MIME and exact hash guards",async t=>{
 const bytes=new Uint8Array(128).fill(17);
 const sha256=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
 const x={slides:[{url:"https://media.chicagoshining.com/studio/previews/repairs/issue2890/approved.jpg",sha256}]};
 t.mock.method(AbortSignal,"timeout",()=>{throw Error("runtime timeout API unavailable");});
 const good=()=>new Response(bytes,{headers:{"content-type":"image/jpeg","content-length":"128"}});
 assert.equal(await verifyExpiredGalleryBytes(x,async(url,options)=>{
   assert.equal(url,x.slides[0].url);assert.equal(options.redirect,"manual");
   assert.equal(options.headers?.Accept,"image/jpeg");
   assert.match(String(options.headers?.["User-Agent"]||""),/ChicagoShiningGalleryProof/);
   assert.ok(options.signal instanceof AbortSignal);assert.equal(options.signal.aborted,false);return good();
 }),true);
 // Stale R2 object must fall through to the public JPEG proof.
 const stale=new Uint8Array(128).fill(9);
 let httpCalls=0;
 assert.equal(await verifyExpiredGalleryBytes(x,async()=>{httpCalls+=1;return good();},{bucket:{get:async()=>({arrayBuffer:async()=>stale.buffer})}}),true);
 assert.equal(httpCalls,1);
 assert.equal(await verifyExpiredGalleryBytes(x,async()=>{throw Error("http must not run on exact R2 hit");},{bucket:{get:async()=>({arrayBuffer:async()=>bytes.buffer})}}),true);
 // Missing Content-Length is OK when the JPEG body hashes exactly.
 assert.equal(await verifyExpiredGalleryBytes(x,async()=>new Response(bytes,{headers:{"content-type":"image/jpeg"}})),true);
 for(const response of [
   new Response(bytes,{status:302,headers:{"content-type":"image/jpeg","content-length":"128"}}),
   new Response(bytes,{headers:{"content-type":"text/html","content-length":"128"}}),
   new Response(bytes,{headers:{"content-type":"image/jpeg","content-length":"129"}}),
   {ok:true,redirected:true,headers:new Headers({"content-type":"image/jpeg","content-length":"128"}),arrayBuffer:async()=>bytes.buffer}
 ])assert.equal(await verifyExpiredGalleryBytes(x,async()=>response),false);
 await assert.rejects(verifyExpiredGalleryBytes(x,async()=>{throw Error("transport unavailable");}),/transport unavailable/);
});
test("exact three absent-ledger galleries recover; known prior, wrong lane and quarantine fail closed",async()=>{
 for(const x of GALLERY_EXPIRED_SCOPE){
  const f=fixture(x,{noPrior:true});const lane=await f.deps.readLane();
  assert.equal(galleryExpiredBooking(f.get(),lane).ok,!(x.old_historical||x.prior_type));
  assert.equal(galleryExpiredBooking(f.get(),{...lane,recent_reservations:null}).ok,false);
  assert.equal(galleryExpiredBooking(f.get(),{...lane,active_reservation:{committed:false}}).ok,false);
  assert.equal(galleryExpiredBooking(f.get(),{...lane,quarantine:{reason:"unknown"}}).ok,false);
  assert.equal(galleryExpiredBooking(f.get(),{...lane,lock:{owner_operation_id:"other"}}).ok,false);
  assert.equal(galleryExpiredBooking(f.get(),{...lane,recent_reservations:[{platform_output_record_id:x.rid,scheduled_iso:"wrong"}]}).ok,false);
  const out=await recoverGalleryExpiredMae({},x.rid,{horizonDays:30,now},f.deps);
  assert.equal(out.rescheduled,!(x.old_historical||x.prior_type)||undefined);assert.deepEqual(f.phases,(x.old_historical||x.prior_type)?[]:["reserve","finalize"]);
 }
});

test("one exact gallery read failure cannot suppress the other approved candidates",async()=>{
 const good=new Map(GALLERY_EXPIRED_SCOPE.map(x=>[x.rid,make(x)]));
 const broken=GALLERY_EXPIRED_SCOPE[0];
 const out=await selectExpiredGalleryCandidates({at:now(),read:async ids=>{
   if(ids.length>1||ids[0]===broken.rid)throw Error("read unavailable");
   return new Map(ids.map(id=>[id,good.get(id)]));
 },laneEnabled:()=>true,fence:async()=>false,checked:async()=>false,readLane:async ({content_profile_id,platform})=>({
   ok:true,schema:"studio.schedule-reservation-lane.1",
   lane:{content_profile_id,platform:platform.toLowerCase()},lock:null,recent_reservations:[]
 })});
 assert.equal(out.candidates.length,3);
 assert.deepEqual(out.reasons[0],{output:broken.n,reason:"gallery_expired_exact_read_unavailable"});
 assert.ok(out.candidates.every(c=>!(c.x.old_historical||c.x.prior_type)));
});
test("one prewrite refusal can advance siblings; pending and uncertain commits cannot",()=>{
 const g={state:"bound"};
 assert.equal(expiredGalleryPrewriteDeferral(g,{status:"deferred",reason:"gallery_expired_provider_or_package_unverified"}),true);
 for(const state of ["pending_commit",null])assert.equal(expiredGalleryPrewriteDeferral({state},{status:"deferred",reason:"gallery_expired_profile_busy"}),false);
 for(const reason of ["gallery_expired_durable_commit_unverified","gallery_expired_pending_state_changed","gallery_expired_provider_fence_present","unknown"])assert.equal(expiredGalleryPrewriteDeferral(g,{status:"deferred",reason}),false);
});

test("released lock's retained unrelated committed reservation is idle, not a live owner",async()=>{
 for(const x of GALLERY_EXPIRED_SCOPE.filter(x=>!(x.old_historical||x.prior_type))){
  const f=fixture(x,{noPrior:true}),lane=await f.deps.readLane();
  const other="recAAAAAAAAAAAAAA",rid=other+"::completed-operation";
  const active={reservation_id:rid,platform_output_record_id:other,content_profile_id:x.profile,platform:x.platform.toLowerCase(),fencing_generation:17,state:"Released",committed:true};
  const lock={reservation_id:rid,owner_operation_id:null,platform_output_record_id:null,fencing_generation:17,state:"Released",external_commit_possible:false,lease_expired:true};
  const released={...lane,lock,active_reservation:active};
  assert.deepEqual(galleryExpiredBooking(f.get(),released),{ok:true,prior:null});
  for(const patch of [{state:"Verifying"},{committed:false},{fencing_generation:16},{platform_output_record_id:x.rid},{content_profile_id:"other"},{reservation_id:"different"}])
   assert.equal(galleryExpiredBooking(f.get(),{...released,active_reservation:{...active,...patch}}).ok,false);
  for(const patch of [{owner_operation_id:"other"},{state:"Recovery Required"},{external_commit_possible:true},{lease_expired:false},{fencing_generation:16},{reservation_id:"different"},{platform_output_record_id:other}])
   assert.equal(galleryExpiredBooking(f.get(),{...released,lock:{...lock,...patch}}).ok,false);
  assert.equal(galleryExpiredBooking(f.get(),{...released,recent_reservations:[{platform_output_record_id:x.rid}]}).ok,false);
  assert.equal(galleryExpiredBooking(f.get(),{...released,quarantine:{reason:"ambiguous"}}).ok,false);
 }
});

test("expired immediate legacy output types require exact prior receipt and never admit absent ledger",async()=>{for(const x of GALLERY_EXPIRED_SCOPE.filter(x=>x.prior_type)){const f=fixture(x),l=await f.deps.readLane();assert.equal(galleryExpiredPrior(f.get(),l).prior_output_type,x.prior_type);assert.equal(galleryExpiredPrior(f.get(),{...l,recent_reservations:[{...l.recent_reservations[0],output_type:x.type}]}),null);assert.equal(galleryExpiredBooking(f.get(),{...l,recent_reservations:[]}).ok,false);}});

test("Chicago exact interrupted move admits only fenced no-commit probe with original prior ledger",async()=>{
 const x=GALLERY_EXPIRED_SCOPE.find(x=>x.n===11129),e=make(x),id=x.rid+"::gallery-unreserved:"+x.rid;
 const at=now();
 const a={reservation_id:id,state:"Recovery Required",fencing_generation:7755,platform_output_record_id:x.rid,content_profile_id:x.profile,platform:"instagram",output_type:x.type,content_item_id:x.item,action:"move",committed:false,previous_iso:x.slot,selected_iso:"2026-12-08T09:31:00.000Z",commit_started_timestamp:new Date(at-10*60*1000).toISOString()};
 const lane={ok:true,schema:"studio.schedule-reservation-lane.1",lane:{content_profile_id:x.profile,platform:"instagram"},active_reservation:a,lock:{reservation_id:id,state:"Recovery Required",owner_operation_id:"gallery-unreserved:"+x.rid,fencing_generation:7755,platform_output_record_id:x.rid,external_commit_possible:true,lease_expired:true},quarantine:{reservation_id:id,fencing_generation:7755},recent_reservations:[{reservation_id:x.rid+"::schedule:"+x.rid+":2026-11-30T09:31:00+00:00->immediate",platform_output_record_id:x.rid,output_type:"Carousel",fencing_generation:7690,content_item_id:x.item,scheduled_iso:x.slot,committed_timestamp:"2026-12-05T00:52:11.720Z"}]};
 const p=chicagoGalleryQuarantineProbe(e,lane,at);assert.equal(p.observation,"not_committed");assert.equal(p.expected_fencing_generation,7755);
 const retry=structuredClone(lane);retry.lock.fencing_generation=retry.active_reservation.fencing_generation=retry.quarantine.fencing_generation=7758;
 assert.equal(chicagoGalleryQuarantineProbe(e,retry,at).expected_fencing_generation,7758);
 retry.active_reservation.selected_iso="2026-12-09T09:31:00.000Z";assert.equal(chicagoGalleryQuarantineProbe(e,retry,at),null);
 const older=structuredClone(lane);older.lock.fencing_generation=older.active_reservation.fencing_generation=older.quarantine.fencing_generation=7754;assert.equal(chicagoGalleryQuarantineProbe(e,older,at),null);
 for(const change of [l=>l.lock.lease_expired=false,l=>l.active_reservation.selected_iso=x.slot,l=>l.recent_reservations=[],l=>l.quarantine.fencing_generation++,l=>l.active_reservation.committed=true,l=>l.active_reservation.content_item_id="wrong"]){const v=structuredClone(lane);change(v);assert.equal(chicagoGalleryQuarantineProbe(e,v,at),null);}
 const changed=structuredClone(e);changed.row.studio_scheduled_at=a.selected_iso;assert.equal(chicagoGalleryQuarantineProbe(changed,lane,at),null);
 let calls=0;const deps={read:async()=>structuredClone(e),readLane:async()=>structuredClone(lane),claim:async()=>true,release:async()=>{},lock:f=>f(),fence:async()=>false,enabled:()=>true,reconcile:async(args)=>{calls++;assert.deepEqual(args,p);throw Object.assign(Error("stable observation needed"),{code:"recovery_still_ambiguous"});}};
 assert.equal((await reconcileChicagoGalleryQuarantine({},x.rid,{now:()=>at},deps)).status,"reconciliation_probe_recorded");assert.equal(calls,1);
 assert.equal((await reconcileChicagoGalleryQuarantine({},x.rid,{now:()=>at},{...deps,fence:async()=>true})).reason,"chicago_gallery_quarantine_unverified");assert.equal(calls,1);
 const recovered=structuredClone(lane);recovered.lock={...recovered.lock,owner_operation_id:null,state:"Released",external_commit_possible:false,fencing_generation:7756};recovered.quarantine=null;recovered.active_reservation={...a,state:"Reconciled",owner_operation_id:p.recovery_operation_id,fencing_generation:7756,authoritative_iso:x.slot};
 assert.equal(galleryExpiredPrior(e,recovered).reservation_id,lane.recent_reservations[0].reservation_id);
 recovered.active_reservation.authoritative_iso=null;recovered.active_reservation.recovery_probe={observation:"not_committed",authoritative_iso:x.slot};
 assert.equal(galleryExpiredPrior(e,recovered).reservation_id,lane.recent_reservations[0].reservation_id);
 // Live Facebook 11130 status projections omit content_item_id after reconcile.
 recovered.active_reservation.content_item_id=null;
 assert.equal(galleryExpiredPrior(e,recovered).reservation_id,lane.recent_reservations[0].reservation_id);
 recovered.active_reservation.content_item_id="wrong";
 assert.equal(galleryExpiredPrior(e,recovered),null);
 recovered.active_reservation.content_item_id=x.item;
 recovered.active_reservation.authoritative_iso=a.selected_iso;recovered.active_reservation.recovery_probe=null;assert.equal(galleryExpiredPrior(e,recovered),null);
});

import {runOutageMaeRebookCron} from "./overdue-mae-recovery.mjs";
test("final Chicago gallery pair runs before ordinary work under one tick, each exact lane once",async()=>{
 const scope=GALLERY_EXPIRED_SCOPE.filter(x=>[11129,11130].includes(x.n));
 for(const scenario of ["success","ambiguous","fenced","single"]){
 const fs=new Map(scope.map(x=>[x.rid,fixture(x)])),objects=new Map(),attempts=[];
 const env={STUDIO_3096_HISTORICAL_MAE_ENABLED:"true",STUDIO_MEDIA:{get:async k=>scenario==="fenced"&&k==="studio/state/initial-publish-fence/v1/"+scope[0].rid+".json"?{}:objects.has(k)?{text:async()=>objects.get(k)}:null,put:async(k,v)=>{if(objects.has(k))return null;objects.set(k,v);return {};}}};
 if(scenario==="single")env.STUDIO_3159_MAE_SINGLE_TRANSACTION="true";
 const deps={horizonDays:60,now,sourceOk:()=>true,healthy:()=>true,rest:async()=>[],read:async ids=>new Map(ids.map(id=>[id,fs.get(id)?.get()])),laneEnabled:()=>true,readLane:async ({platform})=>fs.get(scope.find(x=>x.platform===platform).rid).deps.readLane(),recoverChicagoGallery:async(id)=>{attempts.push(id);if(scenario==="ambiguous")throw Error("uncertain");return {output:fs.get(id).get().row.output_number,rescheduled:true};},recover:async()=>{throw Error("ordinary must not preempt exact owner scope");}};
 const out=await runOutageMaeRebookCron(env,deps);
 assert.equal(out.committed_count,scenario==="ambiguous"?0:scenario==="success"?2:1);
 // Ambiguous throws on the first gallery must still attempt the sibling lane.
 assert.equal(attempts.length,scenario==="success"||scenario==="ambiguous"?2:1);
 assert.equal([...objects.keys()].filter(k=>k.includes("/tick/")).length,1);
 const after=attempts.length;
 await runOutageMaeRebookCron(env,deps);assert.equal(attempts.length,after,"never replay same tick");
 }
});

test("Chicago Facebook 11130 reuses reconciled selected_iso via maeScheduleConflicts import",async()=>{
 const x=GALLERY_EXPIRED_SCOPE.find(v=>v.n===11130),f=fixture(x);
 const id=x.rid+"::gallery-unreserved:"+x.rid;
 const prior={reservation_id:"recpycdsTXLBTD5s6::schedule:recpycdsTXLBTD5s6:2026-12-01T04:06:00+00:00->immediate",platform_output_record_id:x.rid,fencing_generation:115,output_type:"Multi-Image Post",content_item_id:x.item,scheduled_iso:x.slot,committed_timestamp:"2026-12-05T00:52:07.841Z"};
 const lane={ok:true,schema:"studio.schedule-reservation-lane.1",lane:{content_profile_id:x.profile,platform:"facebook"},quarantine:null,
  lock:{reservation_id:id,state:"Released",owner_operation_id:null,fencing_generation:131,platform_output_record_id:x.rid,external_commit_possible:false,lease_expired:true},
  active_reservation:{reservation_id:id,state:"Reconciled",fencing_generation:131,platform_output_record_id:x.rid,content_profile_id:x.profile,platform:"facebook",output_type:x.type,content_item_id:null,action:"move",committed:false,previous_iso:x.slot,selected_iso:"2026-12-29T04:25:00.000Z",authoritative_iso:x.slot,owner_operation_id:null},
  recent_reservations:[prior]};
 assert.equal(galleryExpiredBooking(f.get(),lane).ok,true);
 let selectedIso=null;
 const baseRest=f.deps.rest;
 f.deps.readLane=async()=>structuredClone(lane);
 f.deps.rest=async(q,o)=>{
  if(String(q).startsWith("platform_outputs?"))return [];
  return baseRest(q,o);
 };
 f.deps.atomic=async(args,cbs)=>{
  const owner_operation_id="expired-gallery-mae-3096:"+x.rid+":"+x.hashes[0];
  const reservation_id=scheduleReservationId(x.rid,owner_operation_id),fencing_generation=132;
  const plan=await cbs.plan({token:{platform_output_record_id:x.rid,owner_operation_id},reservation_id,fencing_generation,expired_gallery_prior_verified:true,occupied_reservations:[]});
  selectedIso=plan.selectedIso;
  await cbs.write(plan,{});
  return {atomic_schedule:true,commit:true,reservation_id,fencing_generation};
 };
 const out=await recoverGalleryExpiredMae({},x.rid,{horizonDays:90,now},f.deps);
 assert.equal(selectedIso,"2026-12-29T04:25:00.000Z");
 assert.ok(out.status==="deferred"||out.rescheduled===true,out.reason||out.status);
});
