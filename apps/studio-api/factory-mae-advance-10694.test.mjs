import test from "node:test";
import assert from "node:assert/strict";
import {advanceFactoryMae10694,maeAdvance10694Eligible,MAE_ADVANCE_PROFILE} from "./factory-mae-advance-10694.mjs";
import {SCHEDULE_RESERVATION_FLAG,scheduleReservationLaneKey} from "./schedule-reservation-authority.mjs";
const old="2027-03-31T09:30:00.000Z", approved="2027-01-01T06:17:00.692Z", next="2027-01-01T18:00:00.000Z";
const id="recg9sZggvNOGQO54", uuid="7b8504a1-34ab-4f20-8ac3-082bfba046e4", req="8ea1d5b4-d385-42e7-85bf-359b868d744b";
function row(){return {
 id:uuid,airtable_record_id:id,output_number:10694,content_profile_id:"65e9071a-d2fd-4898-88a4-111bf8a3bfb5",
 content_item_id:"3ca60cda-05b6-473c-8e83-6d5b7a66d5c6",content_item_airtable_id:"recYzY6G9RbazfB8C",
 platform:"Facebook",platform_output_type:"Facebook Photo Set",studio_output_type:"Multi-Image Post",output_title:"Rainy Day: Frost Science",
 output_status:"Approved for Publishing",review_status:"Approved",publish_status:"Ready to Schedule",publish_method:"Automated",
 render_status:"Native Photo Route",fb_publish_status:"Ready for Assets",selected_clip_count:9,image_count:9,assets_ready_count:9,
 image_output_selected:true,do_not_publish:false,auto_publish_enabled:true,publish_retry_eligible:false,publish_hold_released_at:"2027-01-01T05:00:56.707Z",
 scheduled_post_date:old,studio_scheduled_at:old,updated_at:approved,error_messages:{
 SM_Factory_Supabase_Approval_Receipt:{authority:"supabase",actor_provenance:"authenticated_factory_submission",request_id:req,output_record_id:id,
 profile_record_id:MAE_ADVANCE_PROFILE,output_number:10694,approved_at:approved,scheduled:true,published:false,scheduled_for:old,scheduled_timezone:"America/New_York"},
 SM_Quality_Native_Gallery_Count_Reconciliation_v1:{request_id:req,output_record_id:id,verified_slide_count:9,authority:"verified_final_gallery"}
 }};}
function fixture(current=row(), {ambiguous=false}={}) {
 let stored=structuredClone(current),claim=null; const requests=[];
 const env={SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"fixture",[SCHEDULE_RESERVATION_FLAG]:"true",
 STUDIO_SCHEDULE_RESERVATION_LANE_ALLOWLIST:scheduleReservationLaneKey(MAE_ADVANCE_PROFILE,"Facebook"),
 STUDIO_MEDIA:{get:async()=>claim,put:async(k,value,o)=>{if(o?.onlyIf&&claim)return null;claim=JSON.parse(value);return {etag:"1"};}}};
 const deps={now:()=>Date.parse("2027-01-01T07:00Z"),lockProfile:async()=>true,unlockProfile:async()=>{},lockOutput:async(b,i,f)=>f(),
 planSlot:async(e,entry,timing,opts)=>{assert.equal(entry.row.id,uuid);assert.deepEqual(opts.durableOccupiedMs,[Date.parse("2027-01-01T12:00Z")]);assert.equal(opts.includePreviousGap,true);return {iso:next};},
 rest:async(q,o)=>{requests.push({q,o});assert.match(q,new RegExp("id=eq\\."+uuid));if(o?.method==="PATCH"){
 assert.match(q,/updated_at=eq\./);assert.deepEqual(Object.keys(o.body).sort(),["error_messages","scheduled_post_date","studio_scheduled_at","updated_at"]);
 stored={...stored,...structuredClone(o.body)};if(ambiguous)throw Error("ambiguous write");return [{id:uuid}];}return [structuredClone(stored)];},
 transaction:async(e,args,cb)=>{assert.equal(args.platform_output_record_id,id);const token={reservation_id:"test",fencing_generation:1};
 const plan=await cb.plan({occupied_reservations:[{scheduled_iso:"2027-01-01T12:00Z"}]});assert.equal(plan.action,"move");assert.equal(plan.previousIso,old);
 const value=await cb.write(plan,{token});assert.equal(await cb.verify(value,plan),next);return {atomic_schedule:true,value};}};
 return {env,deps,requests,get stored(){return stored;},get claim(){return claim;}};
}
test("exact untouched native gallery moves once through atomic lane; original approval, counts and retry policy preserved",async()=>{
 const f=fixture();assert.equal(maeAdvance10694Eligible(f.stored),true);
 assert.equal(await advanceFactoryMae10694(f.env,f.deps),"committed");assert.equal(f.stored.scheduled_post_date,next);
 assert.deepEqual(f.stored.error_messages.SM_Factory_Supabase_Approval_Receipt,row().error_messages.SM_Factory_Supabase_Approval_Receipt);
 assert.equal(f.stored.publish_retry_eligible,false);assert.equal(f.stored.assets_ready_count,9);assert.equal(f.claim.state,"committed");
 assert.equal(f.requests.length,3);assert.equal(await advanceFactoryMae10694(f.env,f.deps),"settled");assert.equal(f.requests.length,3);
});
test("changed row, hold, provider evidence, Key Date and invalid counts cannot move",async()=>{
 for(const mutation of [r=>r.updated_at="2027-01-01T07:01Z",r=>r.do_not_publish=true,r=>r.error_messages.FB_Post_ID="recorded",
 r=>r.error_messages.Studio_Key_Date="2027-03-31",r=>r.assets_ready_count=8]){
 const r=row();mutation(r);const f=fixture(r);assert.equal(await advanceFactoryMae10694(f.env,f.deps),"retained");assert.equal(f.requests.length,1);
 }
});
test("disabled/expired scope reads no Supabase; ambiguous write never replays",async()=>{
 const f=fixture();f.env[SCHEDULE_RESERVATION_FLAG]="false";assert.equal(await advanceFactoryMae10694(f.env,f.deps),"inactive");assert.equal(f.requests.length,0);
 const g=fixture();assert.equal(await advanceFactoryMae10694(g.env,{...g.deps,now:()=>Date.parse("2027-01-04T00:00Z")}),"inactive");assert.equal(g.requests.length,0);
 const h=fixture(row(),{ambiguous:true});assert.equal(await advanceFactoryMae10694(h.env,h.deps),"retained");assert.equal(h.requests.length,2);
 assert.equal(await advanceFactoryMae10694(h.env,h.deps),"settled");assert.equal(h.requests.length,2);
});
