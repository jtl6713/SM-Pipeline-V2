// #3159: Supabase-authoritative status-only reconciliation. No create, upload,
// schedule, provider retry, or broad legacy mutation callback exists here.
import { recoveryBlock,receiptBlock,recoverySnapshot } from "./exception-recovery-autonomous.mjs";
import { overdueMaeExactSelector } from "./overdue-mae-recovery.mjs";
import { historicalSame } from "./historical-backlog-mae.mjs";
import {FBS4_SCOPE,fbs4ExactBlock,exactFbs4Patch} from "./fbs4-exact-receipt-3096.mjs";
const prefix="studio/state/3159-public-receipts/v1/";
const FIVE=300000,HOUR=3600000,MINUTE=60000,RECENT=30*MINUTE;
const idOk=id=>/^rec[A-Za-z0-9]{14}$/.test(String(id||""));
const same=historicalSame;
const ms=v=>Date.parse(String(v||""));
const str=(row,key)=>String(row?.fields?.[key]??"").trim();
const empty=v=>v==null||v==="";
// A skipped Reel resume can retain only Platform_Media_ID. It may be a
// container, NOT a published media ID. Permit ONLY an account-owned exact
// public membership GET in this narrow state; never resume/create/publish
// from the candidate identity or infer nonpublication from a missing match.
export function stagedReceiptSource(entry,source){
  const r=entry?.row,s=source?.row,b=r?.error_messages;
  if(r?.platform!=="Instagram"||r.platform_output_type!=="Instagram Reel"||
    r.output_status!=="Approved for Publishing"||r.publish_status!=="Publishing"||
    r.review_status!=="Approved"||r.do_not_publish!==false||r.test_run_id||
    !idOk(r.airtable_record_id)||s?.id!==r.airtable_record_id||
    entry.profileId!==source?.profile_id||s.fields?.Content_Profile?.length!==1||
    s.fields.Content_Profile[0]!==entry.profileId||
    str(s,"Platform")!=="Instagram"||str(s,"Platform_Output_Type")!=="Instagram Reel"||
    b?.Publish_Error_Stage!=="RESCUE_SKIP"||b?.Publish_Error_Message!=="skipped: container_in_progress"||
    str(s,"Platform_Post_ID")||str(s,"IG_Carousel_Published_Media_ID")||
    b.Platform_Post_ID||b.IG_Carousel_Published_Media_ID) return s;
  const id=str(s,"Platform_Media_ID");
  if(!/^\d{6,35}$/.test(id)||b.Platform_Media_ID!==id)return s;
  // Synthetic identity is local to the status-only verifier. Canonical state
  // is unchanged until provider membership, permalink and time are verified.
  return {...s,fields:{...s.fields,Platform_Post_ID:id}};
}
export function stagedReceiptPatch(entry,source,receipt,now){
  const r=entry?.row,s=source?.row;
  if(r?.platform==="Facebook")return exactFbs4Patch(entry,source,receipt,now);
  const deny=reason=>({ok:false,reason});
  if(!r||!s||!idOk(r.airtable_record_id)||s.id!==r.airtable_record_id||
    entry.profileId!==source.profile_id||s.fields?.Content_Profile?.[0]!==entry.profileId||
    r.do_not_publish!==false||r.review_status!=="Approved"||r.test_run_id||
    !["Approved for Publishing","Published","Awaiting Public Release"].includes(r.output_status)||
    !["Instagram","YouTube"].includes(r.platform)||r.platform!==str(s,"Platform")||
    !r.error_messages||typeof r.error_messages!=="object"||Array.isArray(r.error_messages))
    return deny("canonical_approved_identity_required");
  if(r.output_status==="Published"&&r.publish_status==="Published"&&r.published_at&&r.platform_post_url)
    return deny("already_complete");
  const verificationSource=stagedReceiptSource(entry,source);
  const blocked=recoveryBlock(verificationSource,now)||receiptBlock(verificationSource,receipt,now);
  if(verificationSource!==s && receipt?.evidence!=="account_scoped_graph_media_membership_exact_id_permalink_timestamp")
    return deny("exact_instagram_public_membership_required");
  if(blocked)return deny(blocked);
  if(receipt.verified_public!==true||receipt.verified_delivery!==true||receipt.ownership_verified!==true||
    !receipt.remote_id||!receipt.permalink||!Number.isFinite(ms(receipt.published_at)))
    return deny("verified_public_receipt_required");
  if(str(s,"Platform_Media_ID")&&str(s,"Platform_Media_ID")!==receipt.remote_id)
    return deny("conflicting_media_identity");
  // Never replace a valid existing time or URL. Provider verifier has already
  // checked matching remote identity, account, timestamp and permalink.
  const published=r.published_at||receipt.published_at,url=r.platform_post_url||receipt.permalink;
  const evidence={version:"3159-public-receipt-v1",record_id:r.airtable_record_id,profile_id:source.profile_id,
    platform:r.platform,remote_id:receipt.remote_id,verified_public:true,verified_delivery:true,ownership_verified:true,
    provider_published_at:receipt.published_at,provider_permalink:receipt.permalink,checked_at:receipt.checked_at,
    evidence:receipt.evidence,recorded_at:new Date(now).toISOString(),provider_writes:0};
  const bag={...r.error_messages,Published_At:published,Platform_Post_URL:url,Output_Status:"Published",
    Publish_Status:"Published",Publish_Retry_Eligible:false,Platform_Post_ID:receipt.remote_id,
    Platform_Media_ID:receipt.remote_id,SM_3159_Verified_Public_Receipt:evidence};
  if(r.platform==="Instagram"&&r.platform_output_type==="Instagram Carousel"){
    bag.IG_Carousel_Status="Published";
    bag.IG_Carousel_Published_Media_ID=receipt.remote_id;
  }
  return {ok:true,body:{output_status:"Published",publish_status:"Published",published_at:published,
    platform_post_url:url,publish_retry_eligible:false,updated_at:new Date(now).toISOString(),
    ...(r.platform==="Instagram"&&r.platform_output_type==="Instagram Carousel"?{ig_carousel_status:"Published"}:{}),
    error_messages:bag}};
}
// A full history bag can exceed the safe URL budget. Only this independently
// proven terminal Reel has a narrowly scoped, body-CAS equivalent. Never
// degrade to a timestamp-only selector or replay an uncertain write.
const TERMINAL_BODY_KEYS=Object.freeze(["id","airtable_record_id","output_number","content_item_id","content_profile_id","content_item_airtable_id","platform","platform_output_type","output_status","publish_status","review_status","render_status","publish_method","auto_publish_enabled","publish_retry_eligible","do_not_publish","test_run_id","publish_hold_reason","publish_hold_set_at","publish_hold_released_at","fb_publish_status","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url","publish_next_retry_at","updated_at","error_messages","platform_publish_response","asset_set_revision","final_file_url","publish_asset_url","studio_preview_url","platform_publish_response_text","publish_hold_source","publish_hold_release_actor"]);
export function terminalFbs4BodyCasRequest(row,patch){
  if(row?.platform!=="Facebook"||row.platform_output_type!=="Facebook Reel"||
    row.output_status!=="Published"||row.publish_status!=="Failed"||
    row.error_messages?.Publish_Error_Stage!=="FBS3_FINISH"||!patch?.ok||
    patch.body?.published_at!==row.published_at||patch.body?.platform_post_url!==row.platform_post_url||
    patch.body?.fb_publish_status!=="Published"||patch.body?.publish_status!=="Published"||
    TERMINAL_BODY_KEYS.some(k=>!Object.hasOwn(row,k)))return null;
  const receipt=patch.body.error_messages?.SM_3159_Verified_Public_Receipt;
  if(receipt?.version!=="3096-fbs4-public-receipt-v1"||receipt.record_id!==row.airtable_record_id||
    receipt.verified_public!==true||receipt.verified_delivery!==true||receipt.ownership_verified!==true||
    receipt.provider_writes!==0)return null;
  const body={p_expected:Object.fromEntries(TERMINAL_BODY_KEYS.map(k=>[k,row[k]??null])),p_receipt:receipt};
  return new TextEncoder().encode(JSON.stringify(body)).length<=256*1024?body:null;
}

async function claim(bucket,key,data){
  const wrote=await bucket.put(key,JSON.stringify(data),{onlyIf:new Headers({"If-None-Match":"*"}),httpMetadata:{contentType:"application/json"}});
  if(!wrote)return false;
  const found=await bucket.get(key);
  return !!found&&same(JSON.parse(await found.text()),data);
}
// Keep existing hourly attempt fence. Only an explicit exact provider processing
// result authorizes a bounded GET-only recheck, after two minutes. Unknown,
// failed or ambiguous reads cannot open a new attempt. Each retry is immutable.
async function receiptProbePermit(bucket,id,hour,at,recent){
 const first=prefix+"checked/"+id+"/"+hour+".json";
 if(!await bucket.get(first))return {key:first,attempt:0};
 if(!recent)return null;
 for(let attempt=1;attempt<=2;attempt++){
  const key=prefix+"checked/"+id+"/"+hour+"/retry-"+attempt+".json";
  if(await bucket.get(key))continue;
  const prior=await bucket.get(prefix+"processing/"+id+"/"+hour+"/"+(attempt-1)+".json");
  if(!prior)return null;
  const p=JSON.parse(await prior.text());
  if(p.id!==id||p.hour!==hour||p.attempt!==attempt-1||!Number.isFinite(p.next_at)||p.next_at>at)return null;
  return {key,attempt};
 }
 return null;
}
export async function runStagedPublicReceiptRecovery({bucket,rest,read,readSource,verifyRemote,lock,now=Date.now,accelerated=false,recentOnly=false}){
  if(!bucket||![rest,read,readSource,verifyRemote,lock].every(fn=>typeof fn==="function"))
    return {status:"unavailable",reason:"canonical_dependencies_required"};
  // Saved exact remote ID only. Never infer delivery from caption matches or
  // missing inventory. No date gate needed because this lane cannot publish.
  const query="platform_outputs?test_run_id=is.null&do_not_publish=eq.false&review_status=eq.Approved"+
    "&output_status=in.(Approved%20for%20Publishing,Published,Awaiting%20Public%20Release)"+
    "&and=(or(published_at.is.null,platform_post_url.is.null,platform_post_url.eq.,publish_status.neq.Published,output_status.neq.Published),"+
    "or(and(platform.eq.Instagram,or(error_messages->>Platform_Post_ID.not.is.null,error_messages->>IG_Carousel_Published_Media_ID.not.is.null,and(platform_output_type.eq.Instagram%20Reel,publish_status.eq.Publishing,error_messages->>Publish_Error_Stage.eq.RESCUE_SKIP,error_messages->>Platform_Media_ID.not.is.null))),and(platform.eq.YouTube,or(error_messages->>YouTube_Video_ID.not.is.null,error_messages->>Platform_Post_ID.not.is.null))))"+
    "&select=airtable_record_id&order=updated_at.asc,airtable_record_id.asc&limit=40";
  // #3096: the old first page can be entirely historical Published metadata
  // repairs. Prioritize actually overdue approved rows carrying an exact saved
  // remote identity. Keep a single existing immutable tick and all status-only
  // verification/CAS gates. Fall back to the older metadata queue only if no
  // priority record consumed the tick.
  const cutoff=now();
  const priority=query.replace("output_status=in.(Approved%20for%20Publishing,Published,Awaiting%20Public%20Release)",
    "output_status=eq.Approved%20for%20Publishing&published_at=is.null&scheduled_post_date=lte."+encodeURIComponent(new Date(cutoff).toISOString()))
    .replace("order=updated_at.asc,airtable_record_id.asc","order=scheduled_post_date.asc,airtable_record_id.asc");
  let inspected=0;
  const seen=new Set();
  const fbs4="platform_outputs?airtable_record_id=in.("+FBS4_SCOPE.map(x=>x.id).join(",")+")&output_status=eq.Approved%20for%20Publishing&publish_status=eq.Publishing&published_at=is.null&select=airtable_record_id&order=scheduled_post_date.asc&limit=4";
  const recurringFbs4="platform_outputs?platform=eq.Facebook&platform_output_type=eq.Facebook%20Reel&test_run_id=is.null&do_not_publish=eq.false&review_status=eq.Approved&scheduled_post_date=lte."+encodeURIComponent(new Date(cutoff).toISOString())+"&or=(and(output_status.eq.Approved%20for%20Publishing,publish_status.eq.Publishing,published_at.is.null,error_messages->>FB_Slideshow_Status.eq.Reel%20Processing),and(output_status.eq.Published,publish_status.eq.Failed,published_at.not.is.null,platform_post_url.not.is.null,error_messages->>FB_Slideshow_Status.eq.Retry%20Pending,error_messages->>Publish_Error_Stage.eq.FBS3_FINISH))&error_messages->>FB_Slideshow_Meta_Video_ID=not.is.null&error_messages->>Platform_Post_ID=not.is.null&select=airtable_record_id&order=scheduled_post_date.asc,airtable_record_id.asc&limit=40";
  // The fresh lane uses the same canonical output lock and hourly fence.
  // Select recent due rows with saved exact provider identities before old
  // repair inventory. No extra publisher or provider mutation is introduced.
  const recentFilter="&scheduled_post_date=gte."+encodeURIComponent(new Date(cutoff-RECENT).toISOString());
  const recentFb=recurringFbs4.replace("&select=airtable_record_id",recentFilter+"&select=airtable_record_id");
  const recentOther=priority.replace("&select=airtable_record_id",recentFilter+"&publish_status=eq.Publishing&select=airtable_record_id");
  const inventoryList=accelerated?[recentFb,recentOther,...(recentOnly?[]:[fbs4,recurringFbs4,priority,query])]:[fbs4,recurringFbs4,priority,query];
  for(const inventory of inventoryList){
  const rows=await rest(inventory);
  if(!Array.isArray(rows)||rows.length>40)throw Error("staged_receipt_inventory_unavailable");
  for(const item of rows){
    const id=item.airtable_record_id;
    if(!idOk(id)||seen.has(id))continue;
    seen.add(id);inspected++;
    const hour=Math.floor(now()/HOUR);
    const recent=accelerated&&(inventory===recentFb||inventory===recentOther);
    if(!await receiptProbePermit(bucket,id,hour,now(),recent))continue;
    let result;
    try{
      result=await lock(id,async()=>{
        const entry=await read(id),source=await readSource(id);
        if(!entry?.row||source?.row?.id!==id||entry.profileId!==source.profile_id)return {status:"skipped"};
        const block=entry.row.platform==="Facebook"?fbs4ExactBlock(entry,source,now()):recoveryBlock(stagedReceiptSource(entry,source),now());
        if(block)return {status:"skipped",reason:block};
        if(entry.row.output_status==="Published"&&entry.row.publish_status==="Published"&&entry.row.published_at&&entry.row.platform_post_url)
          return {status:"skipped"};
        const probeAt=now();
        if(Math.floor(probeAt/HOUR)!==hour)return {status:"skipped"};
        if(recent&&(!Number.isFinite(ms(entry.row.scheduled_post_date))||ms(entry.row.scheduled_post_date)>probeAt||ms(entry.row.scheduled_post_date)<probeAt-RECENT))return {status:"skipped"};
        const permit=await receiptProbePermit(bucket,id,hour,probeAt,recent);
        if(!permit)return {status:"skipped"};
        const slot=Math.floor(probeAt/FIVE),minute=Math.floor(probeAt/MINUTE);
        // One shared minute budget across fresh and fallback candidates. The
        // original five-minute fence remains on historical fallback work.
        if(accelerated&&!await claim(bucket,prefix+"minute/"+minute+".json",{id,minute}))return {status:"budget_used"};
        if(!recent&&!await claim(bucket,prefix+"tick/"+slot+".json",{id,slot}))return {status:"budget_used"};
        if(!await claim(bucket,permit.key,{id,hour}))return {status:"budget_used"};
        const receipt=await verifyRemote(stagedReceiptSource(entry,source));
        const latest=await read(id),after=await readSource(id);
        // Check exact raw snapshot and ownership again after provider GET.
        if(!latest?.row||!after?.row||!same(entry.row,latest.row)||
          entry.profileId!==latest.profileId||source.profile_id!==after.profile_id||
          !same(recoverySnapshot(source.row),recoverySnapshot(after.row)))
          return {status:"state_changed_no_write"};
        const patch=stagedReceiptPatch(latest,after,receipt,now());
        if(!patch.ok){
          // Only the account-scoped FBS4 GET adapter's exact processing signal
          // can permit another probe. No resend, retry-count reset or status write.
          if(recent&&entry.row.platform==="Facebook"&&receipt?.evidence==="fbs4_exact_video_processing"&&permit.attempt<2)
            await claim(bucket,prefix+"processing/"+id+"/"+hour+"/"+permit.attempt+".json",{id,hour,attempt:permit.attempt,next_at:now()+2*MINUTE});
          return {status:"unverified_no_write",reason:patch.reason};
        }
        // Existing full-bag/updated_at CAS protects concurrent provider stamps.
        // No provider operation can occur after the canonical write.
        let selector,bodyCas;
        try{selector=overdueMaeExactSelector(latest.row);}
        catch(error){
          if(error?.message!=="overdue_mae_exact_selector_too_large")throw error;
          bodyCas=terminalFbs4BodyCasRequest(latest.row,patch);
          if(!bodyCas)return {status:"oversized_receipt_no_write"};
        }
        const written=selector?await rest(selector,{method:"PATCH",body:patch.body,headers:{Prefer:"return=representation"}})
          :await rest("rpc/studio_4874_fbs4_terminal_receipt_cas",{method:"POST",body:bodyCas});
        if(!Array.isArray(written)||written.length!==1||written[0].id!==latest.row.id)
          return {status:"cas_unconfirmed_no_replay"};
        const verified=await read(id),v=verified?.row;
        if(!v||v.id!==latest.row.id||v.output_status!=="Published"||v.publish_status!=="Published"||
          ms(v.published_at)!==ms(patch.body.published_at)||v.platform_post_url!==patch.body.platform_post_url||
          !same(v.error_messages?.SM_3159_Verified_Public_Receipt,patch.body.error_messages.SM_3159_Verified_Public_Receipt)||
          v.do_not_publish!==latest.row.do_not_publish||v.auto_publish_enabled!==latest.row.auto_publish_enabled||
          v.review_status!==latest.row.review_status||v.scheduled_post_date!==latest.row.scheduled_post_date||
          v.studio_scheduled_at!==latest.row.studio_scheduled_at||v.youtube_scheduled_publish_at!==latest.row.youtube_scheduled_publish_at)
          return {status:"readback_unconfirmed_no_replay"};
        return {status:"verified_public_reconciled",output:v.output_number,provider_writes:0};
      });
    }catch{return {status:"reconciliation_unconfirmed_no_replay"};}
    if(result.status!=="skipped")return result;
  }
  }
  return {status:"no_eligible_receipt",inspected};
}
