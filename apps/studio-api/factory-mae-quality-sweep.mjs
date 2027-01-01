// QA-SCHEDULE-FAR-FACTORY: one finite, owner-authorized pre-1601 backlog
// sweep. New approvals already use day-first MAE. No perpetual calendar census.
import {supabaseRest,studioSupabaseConfigured,readSupabasePipelineSetting} from "./supabase-pipeline-reads.mjs";
import {factoryBatchLock,factoryBatchUnlock} from "./factory-approval-queue.mjs";
import {withOutputApprovalLock} from "./output-approval-lease.mjs";
import {runAtomicScheduleTransaction} from "./schedule-reservation-transaction.mjs";
import {scheduleReservationLaneEnabled} from "./schedule-reservation-authority.mjs";
import {publicationSeason} from "./seasonal-schedule.mjs";
import {renderingReviewHoldPresent} from "./rendering-review-publication-hold.mjs";
import {maeScheduleNextSlot,maeZonedDateTimeParts,maeZonedWallToUtcMs,maeNormalizeTimeZone,maeTimeZoneFromTheme,
  MAE_SCHEDULE_GAP_MS,MAE_SCHEDULE_HORIZON_SETTING} from "./mae-schedule.mjs";

export const SWEEP_KEY="studio/state/factory-approvals/v2/quality/mae-pre1601-sweep-v1.json";
export const ADVANCE_RECEIPT="SM_Quality_Factory_MAE_Advance_v2";
const A="SM_Factory_Supabase_Approval_Receipt", PRIOR="SM_Quality_Factory_MAE_Advance_v1";
const CUTOFF="2027-01-01T06:58:30.000Z", FROM="2027-01-08T00:00:00.000Z", UNTIL="2027-04-03T00:00:00.000Z";
const EXPIRES=Date.parse("2027-01-04T07:00:00Z"), DAY=86400000, LEAD=35*60000, PAGE=25;
const PROFILE_IDS=["recT2rbKX3MF7cVFU","recF7UAn0LkMZZrWZ","recgtK8Z7eNADNtVy","recpNlNn6U6eq0M9r"];
const PLATFORMS=["Facebook","Instagram","YouTube","TikTok"];
const ROUTES={"Facebook":["Facebook Photo Set","Facebook Reel","Facebook Story"],"Instagram":["Instagram Carousel","Instagram Reel","Instagram Story"],
  "YouTube":["YouTube Short"],"TikTok":["TikTok Video","TikTok Slideshow"]};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, REC=/^rec[A-Za-z0-9]{14}$/;
const ms=x=>Date.parse(String(x??"")), iso=x=>new Date(x).toISOString(), e=encodeURIComponent;
const exactStamp=(a,b)=>ms(a)===ms(b)&&Number.isFinite(ms(a))&&[a,b].every(v=>!/[.][0-9]{3}[0-9]*[1-9][0-9]*(?:Z|[+-])/.test(String(v)));
const absent=x=>x==null||x===false||["","null","{}","[]"].includes(typeof x==="object"?JSON.stringify(x):String(x).trim());
const ordered=x=>Array.isArray(x)?x.map(ordered):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,ordered(x[k])])):x;
const same=(x,y)=>JSON.stringify(ordered(x))===JSON.stringify(ordered(y));
const aField=(alias,key)=>alias+":error_messages->"+A+"->>"+key;
const DISCOVERY=["id","airtable_record_id","output_number","platform_output_type","content_item_airtable_id","scheduled_post_date","studio_scheduled_at","updated_at",
  aField("request_id","request_id"),aField("authority","authority"),aField("actor","actor_provenance"),
  aField("actor_id","approval_actor_record_id"),aField("approved_at","approved_at"),aField("original_slot","scheduled_for"),
  aField("receipt_id","output_record_id"),aField("receipt_number","output_number"),aField("receipt_profile","profile_record_id"),
  aField("scheduled","scheduled"),aField("published","published"),aField("key_date","key_date"),
  "current_key_date:error_messages->>Studio_Key_Date"].join(",");
const SCALARS="id,airtable_record_id,output_number,content_profile_id,content_item_id,content_item_airtable_id,platform,platform_output_type,studio_output_type,output_status,review_status,publish_status,publish_method,render_status,do_not_publish,auto_publish_enabled,publish_retry_eligible,publish_hold_reason,publish_hold_released_at,publish_hold_set_at,publish_next_retry_at,test_run_id,published_at,platform_post_url,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,youtube_stage,tiktok_draft_status,fb_publish_status,ig_carousel_status,selected_clip_count,image_count,assets_ready_count,image_output_selected,updated_at";
const PROFILE_FIELDS="id,airtable_record_id,market_name,tz_upper:platform_setup->>Timezone,tz_lower:platform_setup->>timezone";
const EXACT=SCALARS+",output_title,output_caption,platform_publish_response,platform_publish_response_text,error_messages"+
  ",content:content_items!platform_outputs_content_item_id_fkey(id,airtable_record_id,content_profile_id,production_request_id)"+
  ",profile:content_profiles!platform_outputs_content_profile_id_fkey("+PROFILE_FIELDS+")";
const VERIFY=SCALARS+",approval:error_messages->"+A+",advance:error_messages->"+ADVANCE_RECEIPT;
const QUIET="&output_status=eq."+e("Approved for Publishing")+"&review_status=eq.Approved&publish_status=eq."+e("Ready to Schedule")+
  "&publish_method=eq.Automated&auto_publish_enabled=eq.true&do_not_publish=eq.false&test_run_id=is.null&published_at=is.null&platform_post_url=is.null";
const identity=c=>"platform_outputs?id=eq."+e(c.id)+"&airtable_record_id=eq."+e(c.recordId)+"&output_number=eq."+c.number;
const zoneOf=p=>maeNormalizeTimeZone(p.tz_upper||p.tz_lower||maeTimeZoneFromTheme(p.market_name));

export function distantCandidate(row,lane,now){
  if(!UUID.test(row?.id)||!REC.test(row.airtable_record_id)||!Number.isSafeInteger(row.output_number)||
    !ROUTES[lane.platform]?.includes(row.platform_output_type)||!REC.test(row.content_item_airtable_id)||
    !row.request_id||row.authority!=="supabase"||row.actor!=="authenticated_factory_submission"||!REC.test(row.actor_id)||
    row.receipt_id!==row.airtable_record_id||Number(row.receipt_number)!==row.output_number||
    row.receipt_profile!==lane.profileId||row.scheduled!=="true"||row.published!=="false"||row.key_date||row.current_key_date||
    !(ms(row.approved_at)<ms(CUTOFF))||!exactStamp(row.updated_at,row.approved_at)||
    ms(row.original_slot)!==ms(row.scheduled_post_date)||ms(row.studio_scheduled_at)!==ms(row.scheduled_post_date)||
    !(ms(row.scheduled_post_date)>=now+7*DAY))return null;
  return {id:row.id,recordId:row.airtable_record_id,number:row.output_number,type:row.platform_output_type,content:row.content_item_airtable_id,revision:row.updated_at,old:row.scheduled_post_date,request:row.request_id};
}
const stageOk=(value,allowed)=>absent(value)||allowed.includes(value);
const remoteKeys=["Platform_Post_ID","Platform_Media_ID","Manual_Published_URL","YouTube_Video_ID","YouTube_Upload_Job_ID",
 "IG_Story_Container_ID","IG_Story_Post_ID","Instagram_Reel_Container_ID","IG_Carousel_Parent_Container_ID","IG_Carousel_Published_Media_ID",
 "IG_Child_Container_ID","FB_Post_ID","FB_Photo_ID","FB_Video_ID","FB_Slideshow_Meta_Video_ID","TikTok_Draft_Publish_ID","TikTok_Publish_ID",
 "Platform_Publish_Response","Platform_Publish_Response_JSON","FB_Slideshow_Response_JSON","FB_Photo_Response_JSON","FB_Video_Response_JSON",
 "IG_Story_Response_JSON","IG_Carousel_Parent_Response_JSON","IG_Carousel_Publish_Response_JSON","TikTok_Draft_Response_JSON","YouTube_Response_JSON",
 "Studio_Publish_Dispatch_At","Studio_Publish_Dispatch_Note","Publish_Started_At","Last_Publish_Attempt_At","Publish_Locked_By","Publish_Locked_At",
 "IG_Story_Locked_By","IG_Story_Locked_At","IG_Story_Last_Attempt_At","Publish_Error_Stage","Publish_Error_Message","Replace_Transaction_ID",
 "Replace_Fingerprint","Manual_Fallback_Required","Studio_Publish_Now_Receipt","Studio_Manual_Schedule_Override","Manual_Schedule_Override",
 "Scheduled_Post_Date_Override","Studio_Key_Date","Studio_3096_Historical_MAE_Receipt","Studio_3096_Historical_Qualification",
 "SM_Quality_Factory_MAE_Advance_v1",ADVANCE_RECEIPT];
const countKeys=["Studio_Publish_Dispatch_Count","Publish_Attempt_Count","IG_Carousel_Parent_Poll_Attempt_Count","IG_Story_Attempt_Count","TikTok_Draft_Attempt_Count"];
export function distantBookingSafe(r,c,lane,now){
  const b=r?.error_messages,a=b?.[A],p=r?.profile,content=r?.content;
  if(!r||!b||typeof b!=="object"||Array.isArray(b)||r.id!==c.id||r.airtable_record_id!==c.recordId||r.output_number!==c.number||
    r.content_profile_id!==lane.uuid||r.platform!==lane.platform||!ROUTES[r.platform]?.includes(r.platform_output_type)||r.platform_output_type!==c.type||r.content_item_airtable_id!==c.content||
    !p||p.id!==lane.uuid||p.airtable_record_id!==lane.profileId||zoneOf(p)!==lane.zone||
    !content||content.id!==r.content_item_id||content.content_profile_id!==lane.uuid||!REC.test(content.airtable_record_id)||
    r.content_item_airtable_id!==content.airtable_record_id||!a||a.request_id!==c.request||a.authority!=="supabase"||
    a.actor_provenance!=="authenticated_factory_submission"||!REC.test(a.approval_actor_record_id)||
    a.profile_record_id!==lane.profileId||a.output_record_id!==c.recordId||a.output_number!==c.number||
    a.scheduled!==true||a.published!==false||a.key_date||a.scheduled_timezone!==lane.zone||
    !exactStamp(a.approved_at,c.revision)||!exactStamp(r.updated_at,c.revision)||!(ms(a.approved_at)<ms(CUTOFF))||
    ms(r.scheduled_post_date)!==ms(c.old)||ms(r.studio_scheduled_at)!==ms(c.old)||ms(a.scheduled_for)!==ms(c.old)||
    !(ms(c.old)>=now+7*DAY)||r.output_status!=="Approved for Publishing"||r.review_status!=="Approved"||
    r.publish_status!=="Ready to Schedule"||r.publish_method!=="Automated"||r.do_not_publish!==false||r.auto_publish_enabled!==true||
    !["Rendered","Native Photo Route"].includes(r.render_status)||
    ![r.publish_hold_reason,r.publish_hold_set_at,r.publish_next_retry_at,r.test_run_id,r.published_at,r.platform_post_url,
      r.platform_publish_response,r.platform_publish_response_text].every(absent)||
    (!absent(r.publish_hold_released_at)&&!(ms(r.publish_hold_released_at)<=ms(a.approved_at)))||
    renderingReviewHoldPresent(k=>b[k])||b.SM_2618_Creative_QA_Hold?.publishing_permitted===false||
    [PRIOR,ADVANCE_RECEIPT].some(k=>Object.hasOwn(b,k))||remoteKeys.some(k=>!absent(b[k]))||countKeys.some(k=>Number(b[k]||0)!==0)||publicationSeason(r))return false;
  // Explicit initial platform stages only: provider upload/container/inbox
  // preparation and prior recovery receipts are never rolled back.
  if(!stageOk(r.youtube_stage,["Not Selected","YT0"])||
    !stageOk(r.tiktok_draft_status,["Not Selected","Ready for Assets","Waiting for Schedule","Ready for Delivery"])||
    !stageOk(r.fb_publish_status,["Not Selected","Ready for Assets","Ready to Schedule"])||
    !stageOk(r.ig_carousel_status,["Not Selected","Ready for Asset Prep"]))return false;
  if(r.platform==="YouTube"?ms(r.youtube_scheduled_publish_at)!==ms(c.old):!absent(r.youtube_scheduled_publish_at))return false;
  if(r.platform_output_type==="Facebook Photo Set"||r.platform_output_type==="Instagram Carousel"){
    if(r.render_status!=="Native Photo Route"||!Number.isInteger(r.image_count)||r.image_count<2||r.image_count>10||
      r.image_count!==r.assets_ready_count||r.selected_clip_count!==r.image_count)return false;
  }
  return true;
}

export async function findEarlierMaeSlot(rest,lane,c,clock,horizon, durable=[]){
  const latest=ms(c.old)-DAY;
  if(!Number.isInteger(horizon)||horizon<1||horizon>90||latest<=clock+LEAD)return "";
  const localDay=t=>{const d=maeZonedDateTimeParts(new Date(t),lane.zone);return Date.UTC(d.year,d.month-1,d.day);};
  const days=Math.min(horizon,1+Math.round((localDay(latest)-localDay(clock))/DAY));
  if(days<1)return "";
  // Read the nearest 14 civil days first, then only new ranges if all
  // their MAE edges are occupied. No full-calendar reread per booking.
  // At most nine keyset pages / 1500 rows within the original safe horizon.
  const occupied=durable.map(r=>ms(r.scheduled_iso)).filter(Number.isFinite);
  let lower=clock-MAE_SCHEDULE_GAP_MS, first=true, pageCount=0, rowCount=0;
  const civil=localDay(clock);
  for(let span=Math.min(14,days);;span=Math.min(span+14,days)){
    const endCivil=new Date(civil+span*DAY);
    const midnight=maeZonedWallToUtcMs(endCivil.getUTCFullYear(),endCivil.getUTCMonth()+1,endCivil.getUTCDate(),0,0,lane.zone);
    const upper=Math.min(latest+MAE_SCHEDULE_GAP_MS,midnight+MAE_SCHEDULE_GAP_MS);
    if(upper>lower){
      const base="platform_outputs?content_profile_id=eq."+e(lane.uuid)+"&platform=eq."+e(lane.platform)+
        "&scheduled_post_date="+(first?"gte.":"gt.")+e(iso(lower))+"&scheduled_post_date=lte."+e(iso(upper))+
        "&select=id,scheduled_post_date&order=scheduled_post_date.asc,id.asc&limit=500";
      let cursor="";
      for(;;){
        if(++pageCount>9)throw Error("bounded occupancy incomplete");
        const rows=await rest(base+cursor);
        if(!Array.isArray(rows)||rows.length>500||rows.some(r=>!UUID.test(r.id)||!Number.isFinite(ms(r.scheduled_post_date))))
          throw Error("incomplete occupancy");
        rowCount+=rows.length;if(rowCount>1500)throw Error("bounded occupancy row budget");
        for(const r of rows)if(r.id!==c.id)occupied.push(ms(r.scheduled_post_date));
        if(rows.length<500)break;
        const last=rows.at(-1),t=e(last.scheduled_post_date);
        cursor="&or=(scheduled_post_date.gt."+t+",and(scheduled_post_date.eq."+t+",id.gt."+e(last.id)+"))";
      }
      first=false;lower=upper;
    }
    const result=maeScheduleNextSlot({now:new Date(clock),timeZone:lane.zone,horizonDays:span,occupiedMs:occupied,
      platformOccupiedMs:occupied,preferEarlierMaeDay:true,priorityOnly:true,leadMs:LEAD});
    if(result.ok&&ms(result.iso)<=latest)return result.iso;
    if(span===days)return "";
  }
}
function checkedRead(rows,c){
  if(!Array.isArray(rows)||rows.length!==1||rows[0].id!==c.id||rows[0].airtable_record_id!==c.recordId)
    throw Error("exact output missing or ambiguous");
  return rows[0];
}
class NoMove extends Error{constructor(reason){super(reason);this.name="NoMove";}}
export async function advanceDistantFactoryBooking(env,lane,c,{rest=(q,o)=>supabaseRest(env,q,o),now=Date.now,
  setting=()=>readSupabasePipelineSetting(env,MAE_SCHEDULE_HORIZON_SETTING),atomic=runAtomicScheduleTransaction}={}){
  try{
    const result=await atomic(env,{content_profile_id:lane.profileId,platform:lane.platform,platform_output_record_id:c.recordId,
      output_type:c.type,content_item_id:c.content,operation_id:"quality-mae-pre1601:"+c.recordId+":"+ms(c.revision)},{
      legacy:async()=>{throw Error("atomic authority required");},
      plan:async({occupied_reservations=[]})=>{
        const r=checkedRead(await rest(identity(c)+"&select="+EXACT+"&limit=2"),c);
        if(JSON.stringify(r.error_messages||{}).length>128*1024||!distantBookingSafe(r,c,lane,now()))
          throw new NoMove("retained_changed_or_protected");
        if(r.content.production_request_id){
          if(!UUID.test(r.content.production_request_id))throw new NoMove("retained_source_unverified");
          const owner=await rest("production_requests?id=eq."+e(r.content.production_request_id)+"&select=id,idea_candidates(airtable_record_id,key_date:payload->Studio_Key_Date)&limit=2");
          if(!Array.isArray(owner)||owner.length!==1||owner[0].id!==r.content.production_request_id||
            !Object.hasOwn(owner[0],"idea_candidates")||Array.isArray(owner[0].idea_candidates)||owner[0].idea_candidates?.key_date)
            throw new NoMove("retained_key_date_or_source_unverified");
        }
        const saved=await setting(),h=Number(saved?.fields?.Setting_Value);
        if(!Number.isInteger(h)||h<1||h>90)throw new NoMove("retained_horizon_unverified");
        const slot=await findEarlierMaeSlot(rest,lane,c,now(),h,occupied_reservations);
        if(!slot)throw new NoMove("no_earlier_mae_capacity");
        return {action:"move",previousIso:iso(ms(c.old)),selectedIso:slot,row:r};
      },
      write:async(plan,{signal,token})=>{
        if(ms(plan.selectedIso)<=now()+30*60000||ms(plan.selectedIso)>ms(c.old)-DAY)throw Error("slot lead/cutoff changed");
        const r=plan.row,proof={authority:"quality_atomic_mae_advance",signature:"QA-SCHEDULE-FAR-FACTORY",
          request_id:c.request,original_scheduled_for:iso(ms(c.old)),scheduled_for:plan.selectedIso,
          reservation_id:token.reservation_id,fencing_generation:token.fencing_generation,at:iso(now())};
        const body={scheduled_post_date:plan.selectedIso,studio_scheduled_at:plan.selectedIso,updated_at:proof.at,
          ...(r.platform==="YouTube"?{youtube_scheduled_publish_at:plan.selectedIso}:{}),
          error_messages:{...r.error_messages,[ADVANCE_RECEIPT]:proof}};
        const q=identity(c)+QUIET+"&content_profile_id=eq."+e(lane.uuid)+"&platform=eq."+e(lane.platform)+
          "&updated_at=eq."+e(r.updated_at)+"&scheduled_post_date=eq."+e(r.scheduled_post_date)+
          "&studio_scheduled_at=eq."+e(r.studio_scheduled_at)+"&select=id";
        const changed=await rest(q,{method:"PATCH",body,headers:{Prefer:"return=representation"},signal});
        if(!Array.isArray(changed)||changed.length!==1||changed[0].id!==c.id)throw Error("schedule CAS unconfirmed");
        return proof;
      },
      verify:async(proof,plan)=>{
        const r=checkedRead(await rest(identity(c)+"&select="+VERIFY+"&limit=2"),c);
        const unchanged=SCALARS.split(",").filter(k=>!["scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","updated_at"].includes(k));
        if(unchanged.some(k=>!same(r[k],plan.row[k]))||!same(r.approval,plan.row.error_messages[A])||!same(r.advance,proof)||
          ms(r.scheduled_post_date)!==ms(plan.selectedIso)||ms(r.studio_scheduled_at)!==ms(plan.selectedIso)||
          (lane.platform==="YouTube"?ms(r.youtube_scheduled_publish_at)!==ms(plan.selectedIso):!absent(r.youtube_scheduled_publish_at)))
          throw Error("schedule or approval readback unconfirmed");
        return iso(ms(r.scheduled_post_date));
      },
    });
    if(result?.atomic_schedule&&result.value?.scheduled_for)return {status:"moved",proof:result.value};
    return {status:"retained_ambiguous"};
  }catch(error){
    // Planning denials are known pre-write. All uncertain write/commit failures
    // are retained for independent reconciliation, never automatically replayed.
    if(error instanceof NoMove)return {status:error.message};
    if(error?.schedule_reservation_phase==="acquire"&&error?.code==="lane_busy")return {status:"deferred_busy"};
    return {status:"retained_ambiguous",backoff:true,phase:String(error?.schedule_reservation_phase||"unknown").slice(0,30)};
  }
}
const makeLane=(p,platform)=>({profileId:p.airtable_record_id,uuid:p.id,zone:zoneOf(p),platform,cursor:null,pending:[],
  done:false,sourceDone:false,examined:0,candidates:0,moved:0,noEarlier:0,retained:0,attempts:0,failures:0});
const finish=(lane,r)=>{if(r.status==="moved")lane.moved++;else if(r.status==="no_earlier_mae_capacity")lane.noEarlier++;else lane.retained++;};
export async function runFactoryMaeQualitySweep(env,{busyProfiles=[],now=Date.now,rest=(q,o)=>supabaseRest(env,q,o),
  advance=advanceDistantFactoryBooking,lockProfile=factoryBatchLock,unlockProfile=factoryBatchUnlock,lockOutput=withOutputApprovalLock,
  laneEnabled=scheduleReservationLaneEnabled}={}){
  const bucket=env?.STUDIO_MEDIA;
  if(now()>=EXPIRES||!studioSupabaseConfigured(env)||!bucket?.get||!bucket?.put)return "inactive";
  const object=await bucket.get(SWEEP_KEY);
  const state=object?await object.json():{version:1,lanes:null,next:0,nextAt:0,owner:null,expires:0,inflight:null,complete:false};
  if(state.complete||state.nextAt>now()||state.owner&&state.expires>now())return "idle";
  let etag=object?.etag||null;
  async function save(){
    const options={onlyIf:etag?{etagMatches:etag}:new Headers({"If-None-Match":"*"})};
    const saved=await bucket.put(SWEEP_KEY,JSON.stringify(state),options);
    if(!saved)return false;
    etag=saved.etag;return true;
  }
  const owner=crypto.randomUUID();state.owner=owner;state.expires=now()+10*60000;state.nextAt=now()+60000;
  if(!await save())return "busy";
  let lane=null,profileLocked=false;
  try{
    if(!state.lanes){
      const rows=await rest("content_profiles?airtable_record_id=in.("+PROFILE_IDS.map(e).join(",")+")&select="+PROFILE_FIELDS+"&limit=5");
      if(!Array.isArray(rows)||rows.length!==4||new Set(rows.map(p=>p.airtable_record_id)).size!==4||
        rows.some(p=>!UUID.test(p.id)||!PROFILE_IDS.includes(p.airtable_record_id)))throw Error("profile scope unavailable");
      state.lanes=PROFILE_IDS.flatMap(id=>PLATFORMS.map(platform=>makeLane(rows.find(p=>p.airtable_record_id===id),platform)));
      if(!await save())throw Error("sweep lease lost");
    }
    if(state.inflight){
      const old=state.lanes[state.inflight.lane];old.retained++;
      old.last={number:state.inflight.c.number,status:"retained_ambiguous_restart"};
      state.inflight=null;
      if(!await save())throw Error("sweep lease lost");
    }
    const n=state.lanes.length;
    for(let offset=0;offset<n;offset++){
      const index=(state.next+offset)%n,l=state.lanes[index];
      if(l.done||busyProfiles.includes(l.profileId))continue;
      if(!laneEnabled(env,l.profileId,l.platform)){l.done=true;l.unavailable="atomic_lane_disabled";continue;}
      lane=l;state.next=(index+1)%n;break;
    }
    if(!lane){state.complete=state.lanes.every(l=>l.done);return state.complete?"complete":"busy";}
    profileLocked=await lockProfile(bucket,lane.profileId,owner,now());
    if(!profileLocked)return "busy";
    if(!lane.pending.length&&!lane.sourceDone){
      const cursor=lane.cursor;
      const query="platform_outputs?content_profile_id=eq."+e(lane.uuid)+"&platform=eq."+e(lane.platform)+
        "&scheduled_post_date=gte."+e(FROM)+"&scheduled_post_date=lt."+e(UNTIL)+"&updated_at=lt."+e(CUTOFF)+QUIET+
        "&select="+DISCOVERY+"&order=scheduled_post_date.desc,id.desc&limit="+PAGE+
        (cursor?"&or=(scheduled_post_date.lt."+e(cursor.at)+",and(scheduled_post_date.eq."+e(cursor.at)+",id.lt."+e(cursor.id)+"))":"");
      const rows=await rest(query);
      if(!Array.isArray(rows)||rows.length>PAGE||rows.some(r=>!UUID.test(r.id)||!Number.isFinite(ms(r.scheduled_post_date)))||
        new Set(rows.map(r=>r.id)).size!==rows.length)throw Error("bounded discovery unverified");
      const last=rows.at(-1);
      if(last)lane.cursor={at:last.scheduled_post_date,id:last.id};
      lane.sourceDone=rows.length<PAGE;lane.examined+=rows.length;
      if(lane.examined>=1000&&!lane.sourceDone){lane.sourceDone=true;lane.unavailable="bounded_discovery_cap";}
      lane.pending=rows.map(r=>distantCandidate(r,lane,now())).filter(Boolean);lane.candidates+=lane.pending.length;
      lane.failures=0;
    }
    if(!lane.pending.length){lane.done=lane.sourceDone;return "discovered";}
    const c=lane.pending[0];
    // Claim the exact output before removing it from discovery. If the shared
    // approval mutex is busy the candidate stays queued and no DB write occurs.
    return await lockOutput(bucket,c.recordId,async()=>{
      lane.pending.shift();state.inflight={lane:state.lanes.indexOf(lane),c};lane.attempts++;
      if(!await save())throw Error("sweep lease lost");
      let r=await advance(env,lane,c,{rest,now});
      // Explicit pre-acquire contention can be retried twice. No other
      // ambiguous mutation is ever put back on the queue.
      if(r.status==="deferred_busy"&&(c.busyRetries||0)<2){
        c.busyRetries=(c.busyRetries||0)+1;lane.pending.push(c);state.inflight=null;
        if(!await save())throw Error("sweep lease lost");return "deferred_busy";
      }
      if(r.status==="deferred_busy")r={status:"retained_lane_busy"};
      if(r.backoff)state.nextAt=now()+5*60000;
      finish(lane,r);lane.last={number:c.number,status:r.status,proof:r.proof||null};state.inflight=null;
      lane.done=lane.sourceDone&&!lane.pending.length;
      const audit=SWEEP_KEY.replace(/\.json$/,"/")+c.recordId+".json";
      await bucket.put(audit,JSON.stringify({output_number:c.number,profile:lane.profileId,platform:lane.platform,original:c.old,...r}),
        {onlyIf:new Headers({"If-None-Match":"*"})});
      if(!await save())throw Error("sweep result settlement lost");
      console.log("Factory Quality distant MAE",c.number,r.status,r.proof?.scheduled_for||"");
      return r.status;
    });
  }catch(error){
    // No retry storm: pause globally after pressure; finite lane failure cap.
    state.nextAt=now()+(error?.code==="OUTPUT_APPROVAL_LOCK_BUSY"?60000:5*60000);
    if(!state.lanes){state.initFailures=(state.initFailures||0)+1;if(state.initFailures>=3){state.complete=true;state.unavailable="profile_scope_unverified";}}
    if(lane&&error?.code!=="OUTPUT_APPROVAL_LOCK_BUSY"){
      lane.failures++;if(lane.failures>=3){lane.done=true;lane.unavailable="repeated_read_or_settlement_failure";}
    }
    console.warn("Factory Quality distant MAE paused",String(error?.message||error).slice(0,100));
    return "retained";
  }finally{
    if(profileLocked)await unlockProfile(bucket,lane.profileId,owner);
    state.owner=null;state.expires=0;state.nextAt=Math.max(state.nextAt,now()+60000);state.complete=state.complete||(Array.isArray(state.lanes)&&state.lanes.every(l=>l.done)&&!state.inflight);
    await save();
  }
}
