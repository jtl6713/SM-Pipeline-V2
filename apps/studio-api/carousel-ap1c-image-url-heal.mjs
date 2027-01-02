/**
 * #4038 1150/1151: AP1C Assets Ready tips stuck on Graph (#100) image_url is
 * required (NYC 10010) monopolized the oldest-first desk and starved Past Due
 * NYC Home tips. Exclude them from AP1C CREATE pulses, refresh public CDN
 * slides, then clear the sticky error only after ensureSlides succeeds.
 *
 * 1151: never clear image_url without a successful slide refresh — clearing
 * alone put 10010 back at the AP1C head and Home Past Due (13→14).
 *
 * Status-only / schedule-free. Never creates Meta objects. Never Approves.
 */
import { patchOutputReceipts, supabaseRest, studioSupabaseConfigured, studioWriteSource } from "./supabase-pipeline-reads.mjs";
import { proposeCarouselProvenanceRepair, repairCarouselSlideProvenance } from "./carousel-provenance-repair.mjs";
import { EXACT_ALIAS, exactAliasDriveObservation, exactAliasExternalObservationFresh } from "./carousel-exact-source-alias-5787.mjs";
import { restoreLegacyCarouselManifest,legacyPrecreationCountMismatch,LEGACY_COUNT_REPAIR } from "./carousel-legacy-manifest-repair.mjs";
import { LEGACY_ORIGIN_ROSTER, LEGACY_ORIGIN_PUBLIC_HEADS, legacyOriginPriorities, legacyOriginAdvance, legacyOriginSettlement, legacyOriginHead } from "./carousel-legacy-origin-4874.mjs";
import { inspectNativeGalleryPublicationPackage } from "./native-gallery-package-guard.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { AP1C_PUBLIC_HEAD_OBSERVATIONS, AP1C_PUBLIC_HEAD_PRIORITY, AP1C_EXACT_CASE_PUBLIC_HEADS } from "./carousel-ap1c-external-head-5787.mjs";
import { renderingReviewHoldPresent, RENDER_REVIEW_HOLD_FIELDS } from "./rendering-review-publication-hold.mjs";

export const AP1C_IMAGE_URL_HEAL_RECEIPT = "Studio_Carousel_Ap1c_Image_Url_Heal_v1";
/** Skip re-clear within 6h after a heal that still left image_url sticky. */
export const AP1C_IMAGE_URL_HEAL_COOLDOWN_MS = 6 * 60 * 60 * 1000;

function bagOf(row) {
  const bag = row?.error_messages;
  return bag && typeof bag === "object" && !Array.isArray(bag) ? { ...bag } : {};
}

export function carouselAp1cImageUrlSticky(row) {
  if (!row || String(row.platform || "") !== "Instagram") return false;
  if (String(row.platform_output_type || "") !== "Instagram Carousel") return false;
  if (row.test_run_id || row.published_at || row.platform_post_url) return false;
  if (String(row.ig_carousel_status || "").trim() !== "Assets Ready") return false;
  const err = String(bagOf(row).IG_Carousel_Error_Message || "");
  return /image_url is required/i.test(err);
}

/** True when a prior heal receipt is still inside the cooldown window. */
export function carouselAp1cImageUrlHealCooling(row, nowMs = Date.now()) {
  const receipt = bagOf(row)[AP1C_IMAGE_URL_HEAL_RECEIPT];
  if (!receipt || typeof receipt !== "object") return false;
  const at = Date.parse(String(receipt.at || ""));
  return Number.isFinite(at) && nowMs - at < AP1C_IMAGE_URL_HEAL_COOLDOWN_MS;
}

export function carouselAp1cImageUrlHealPatch(row, nowMs = Date.now(), {assetPrepOnly = false,orphanedLock = null} = {}) {
  if (!carouselAp1cImageUrlRecoveryCandidate(row, nowMs) || (row.ig_carousel_status === "Ready for Asset Prep" && !assetPrepOnly)) return null;
  if (carouselAp1cImageUrlHealCooling(row, nowMs)) return null;
  const bag = bagOf(row);
  if(orphanedLock&&(!assetPrepOnly||JSON.stringify(orphanedLock)!==JSON.stringify(orphanedAp1cLock(row,nowMs))))return null;
  return {
    body: {
      ig_carousel_status: assetPrepOnly ? "Ready for Asset Prep" : "Assets Ready",
      ...(assetPrepOnly ? {} : {publish_retry_eligible: true}),
      error_messages: {
        ...bag,
        ...(orphanedLock&&assetPrepOnly?{Publish_Locked_At:null,Publish_Locked_By:"",Publish_Started_At:null}:{}),
        IG_Carousel_Error_Stage: "",
        IG_Carousel_Error_Message: "",
        IG_Carousel_Next_Retry_At: "",
        ...(assetPrepOnly ? {} : {Publish_Retry_Eligible: true}),
        [AP1C_IMAGE_URL_HEAL_RECEIPT]: {
          at: new Date(nowMs).toISOString(),
          output_number: row.output_number ?? null,
          airtable_record_id: row.airtable_record_id,
          prior_error: String(bag.IG_Carousel_Error_Message || "").slice(0, 180),
          ...(orphanedLock&&assetPrepOnly?{orphaned_lock:orphanedLock}:{}),
        },
      },
      updated_at: new Date(nowMs).toISOString(),
    },
  };
}

// The existing ensureSlides helper returns its argument when it has no
// clips or when the original producer owns the package. A non-throwing
// placeholder is NOT evidence that any image was staged.
const REC=/^rec[A-Za-z0-9]{14}$/;
const CDN=/^https:\/\/media\.chicagoshining\.com\/studio\/previews\/[A-Za-z0-9_./-]+\.(?:jpg|jpeg|png|webp)$/i;
const CURSOR_KEY="studio/state/recovery-4874/ap1c-image-url-cursor-v2.json";
const CHILD_REJECTION=/^AP1C child creation failed for slide ([1-9]|10)\. HTTP 400: \(#100\) The parameter image_url is required\.?$/i;
const text=value=>String(value??"").trim();
const blocked=reason=>({ok:false,reason});
const AP1C_OUTCOME_REASON=/^[a-z0-9_]{1,80}$/;
const safeCursorOutcome=(result,candidate,nowMs)=>{
  const healed=result?.healed?.[0],deferred=result?.deferred?.[0];
  const reason=healed?.proof||deferred?.reason||result?.skipped||"no_matching_output";
  return {at:new Date(nowMs).toISOString(),output_number:candidate?.output_number??null,
    outcome:healed?"rearmed":deferred?"deferred":result?.skipped?"skipped":"empty",
    reason:AP1C_OUTCOME_REASON.test(reason)?reason:"unverified",
    ...(healed&&Number.isSafeInteger(healed.externalHeadProofCount)&&healed.externalHeadProofCount>0&&healed.externalHeadProofCount<=10?{external_head_r2_match_count:healed.externalHeadProofCount}:{})};
};
// Compact last decision + unique recent outputs, not retry-attempt counts.
// Output numbers and enumerated diagnostics only: no provider payloads/media URLs.
function cursorActivity(cursor,result,candidate,nowMs,last){
  const observation=safeCursorOutcome(result,candidate,nowMs),prior=cursor?.recent;
  const retained=Array.isArray(prior)?[...new Map(prior.slice(-40).filter(r=>r&&Number.isSafeInteger(r.output_number)&&r.output_number>0&&
    typeof r.at==="string"&&Number.isFinite(Date.parse(r.at))&&Date.parse(r.at)<=nowMs&&
    ["rearmed","deferred","skipped"].includes(r.outcome)&&typeof r.reason==="string"&&AP1C_OUTCOME_REASON.test(r.reason)&&r.output_number!==observation.output_number)
    .map(r=>[r.output_number,{at:r.at,output_number:r.output_number,outcome:r.outcome,reason:r.reason,...(r.outcome==="rearmed"&&Number.isSafeInteger(r.external_head_r2_match_count)&&r.external_head_r2_match_count>0&&r.external_head_r2_match_count<=10?{external_head_r2_match_count:r.external_head_r2_match_count}:{})}])).values()]:[];
  const recent=observation.output_number!==null?[...retained.slice(-39),observation]:retained.slice(-40);
  const priorRepairs=Array.isArray(cursor?.provenance_restorations)?cursor.provenance_restorations.slice(-40):[];
  const restorations=new Map(priorRepairs.filter(r=>r&&Number.isSafeInteger(r.output_number)&&r.output_number>0&&
    Number.isSafeInteger(r.slide_count)&&r.slide_count>0&&r.slide_count<=10&&typeof r.at==="string"&&Number.isFinite(Date.parse(r.at))&&Date.parse(r.at)<=nowMs)
    .map(r=>[r.output_number,r]));
  if(candidate&&Number.isSafeInteger(result?.provenanceRestored)&&result.provenanceRestored>0&&result.provenanceRestored<=10){
    restorations.delete(candidate.output_number);restorations.set(candidate.output_number,{output_number:candidate.output_number,slide_count:result.provenanceRestored,at:observation.at});
  }
  return {schema:1,last,last_observation:observation,recent,provenance_restorations:[...restorations.values()].slice(-40),
    ...(Number.isSafeInteger(cursor?.external_priority_last)?{external_priority_last:cursor.external_priority_last}:{}),
    ...(cursor?.external_priority_complete===true?{external_priority_complete:true}:{}),
    ...(Number.isSafeInteger(cursor?.legacy_origin_last)?{legacy_origin_last:cursor.legacy_origin_last}:{}),
    ...(Number.isSafeInteger(cursor?.legacy_origin_pending)?{legacy_origin_pending:cursor.legacy_origin_pending}:{}),
    ...(cursor?.legacy_origin_complete===true?{legacy_origin_complete:true}:{}),
    ...(["attempted","manifest_restored","readback_attempted"].includes(cursor?.exact_alias_10006)?{exact_alias_10006:cursor.exact_alias_10006}:{}),
    ...(["attempted","manifest_restored","readback_attempted"].includes(cursor?.exact_count_8059)?{exact_count_8059:cursor.exact_count_8059}:{}),
    ...(cursor?.exact_alias_10006_evidence_v2===true?{exact_alias_10006_evidence_v2:true}:{})};
}

// Preserve every authorization condition, but retain the actual predicate
// that stopped an already-discovered candidate. A missing/false flag is not
// automatically a user-authorized hold or a permission to change approval.
// Ready to Schedule is not publication authority. A future-dated, already
// approved and explicitly automatic record can recover its media via AP0C,
// never via AP1C directly. The existing AP0C selector remains due-only.
const futureScheduledAP0C=(row,nowMs)=>row?.publish_status==="Ready to Schedule"&&
  Number.isFinite(Date.parse(row.scheduled_post_date))&&Date.parse(row.scheduled_post_date)>nowMs;
// A lock timestamp without an owner is not sufficient on its own. Treat it
// as abandoned only on the future-only AP0C recovery path when all three
// attempt clocks match, the first AP1C request was definitively rejected,
// and the full native package proves no later child/parent/publish activity.
// The seven-day floor is intentionally far beyond any live Worker lease.
// A previous metadata-only schedule recovery can already have returned the
// output to AP0C before the old, definitive AP1C parameter error was cleared.
// Keep the public AP1C exclusion predicate unchanged. Admit this separate
// future-only recovery state to the same bounded sweep, not to AP1C delivery.
function carouselAp1cImageUrlRecoveryCandidate(row, nowMs) {
  if(legacyPrecreationCountMismatch(row)&&futureScheduledAP0C(row,nowMs))return true;
  if (carouselAp1cImageUrlSticky(row)) return true;
  return row?.ig_carousel_status === "Ready for Asset Prep" &&
    futureScheduledAP0C(row, nowMs) &&
    CHILD_REJECTION.test(text(bagOf(row).IG_Carousel_Error_Message)) &&
    carouselAp1cImageUrlSticky({...row, ig_carousel_status:"Assets Ready"});
}
const ORPHAN_LOCK_AGE_MS=7*24*60*60*1000;
function orphanedAp1cLock(row,nowMs){
 const bag=bagOf(row),at=text(bag.Publish_Locked_At),started=text(bag.Publish_Started_At),attempt=text(bag.Last_Publish_Attempt_At);
 const ms=Date.parse(at);
 return futureScheduledAP0C(row,nowMs)&&!text(bag.Publish_Locked_By)&&Number.isFinite(ms)&&nowMs-ms>=ORPHAN_LOCK_AGE_MS&&
   Date.parse(started)===ms&&Date.parse(attempt)===ms&&text(bag.IG_Carousel_Error_Stage)==="AP1C Child Creation"
   ?{locked_at:at,started_at:started,last_attempt_at:attempt}:null;
}
export function carouselAp1cApprovalReason(row,nowMs=Date.now()){
  if(row?.do_not_publish!==false)return row?.do_not_publish===true?"publication_explicitly_disabled":"publication_permission_unknown";
  const bag=bagOf(row);
  if(row.publish_hold_reason||renderingReviewHoldPresent(k=>bag[k]))return "existing_publication_hold";
  if(row.review_status!=="Approved")return "factory_review_not_approved";
  if(row.output_status!=="Approved for Publishing")return "output_not_approved_for_publishing";
  if(row.publish_status!=="Ready to Publish"&&!futureScheduledAP0C(row,nowMs))return "publish_state_not_ready";
  if(row.auto_publish_enabled!==true)return row.auto_publish_enabled===false?"automatic_publishing_disabled":"automatic_publishing_unknown";
  if(row.publish_method!=="Automated")return "automatic_method_not_authorized";
  return null;
}
export function carouselAp1cMediaDecision(row, slides, nowMs=Date.now()) {
  const bag=bagOf(row);
  if(!carouselAp1cImageUrlRecoveryCandidate(row,nowMs)||!REC.test(row.airtable_record_id||""))return blocked("candidate_state_changed");
  const assetPrepOnly=futureScheduledAP0C(row,nowMs);
  const blockedApproval=carouselAp1cApprovalReason(row,nowMs);
  if(blockedApproval)return blocked(blockedApproval);
  if(row.publish_hold_set_at&&(!row.publish_hold_released_at||Date.parse(row.publish_hold_released_at)<Date.parse(row.publish_hold_set_at)))
    return blocked("existing_hold_not_released");
  if(!Number.isFinite(Date.parse(row.scheduled_post_date)))return blocked("schedule_unverified");
  if(Date.parse(row.scheduled_post_date)>nowMs&&!assetPrepOnly)return blocked("not_yet_due");
  if(bag.Manual_Fallback_Required===true)return blocked("manual_fallback_required");
  const orphanedLock=orphanedAp1cLock(row,nowMs);
  if(["Publish_Locked_At","Publish_Locked_By","Publish_Started_At"].some(k=>text(bag[k]))&&!orphanedLock)return blocked("publication_lock_present");
  if(["Platform_Post_ID","Platform_Media_ID","Manual_Published_URL","IG_Carousel_Parent_Container_ID","IG_Carousel_Published_Media_ID",
       "IG_Carousel_Published_At"].some(k=>text(bag[k])))return blocked("saved_provider_evidence_present");
  // Do not bypass retry cooldown or an active creative revision.
  if(carouselAp1cImageUrlHealCooling(row,nowMs)||Date.parse(bag.IG_Carousel_Next_Retry_At||"")>nowMs||
      bag.Studio_Render_Review_Hold_Active===true)return blocked("cooldown_or_creative_revision");
  if(assetPrepOnly&&(["IG_Carousel_Child_Container_ID","IG_Carousel_Child_Container_IDs"].some(k=>text(bag[k])&&!["[]","{}"].includes(text(bag[k])))||
      ["IG_Carousel_Parent_Poll_Attempt_Count","IG_Carousel_Publish_Attempt_Count"].some(k=>Number(bag[k]||0)!==0)))
    return blocked("saved_or_ambiguous_child_activity");
  const rejection=CHILD_REJECTION.exec(text(bag.IG_Carousel_Error_Message)),countRepair=legacyPrecreationCountMismatch(row)&&assetPrepOnly&&Boolean(orphanedLock);
  if((!rejection&&!countRepair)||Number(bag.IG_Carousel_Retry_Count)!==1)return blocked("exact_first_rejection_unverified");
  const pkg=inspectNativeGalleryPublicationPackage(row,slides);
  if(!pkg.applicable||!pkg.eligible)return blocked(pkg.reason||"native_gallery_unverified");
  const sources=slides.map(slide=>slide.fields.Asset_4x5_Public_URL);
  if(sources.some(url=>!CDN.test(url)))return blocked("approved_source_url_unverified");
  const staged=slides.every(slide=>slide.fields.IG_Public_Asset_Status==="Ready"&&
    slide.fields.IG_Public_Asset_URL===slide.fields.Asset_4x5_Public_URL);
  if(staged&&!assetPrepOnly)return {ok:true,stage:"Assets Ready",proof:"exact_existing_approved_ig_assets",urls:sources};
  // AP0C resets child/parent fields; route back only for a definite first
  // child parameter rejection and an exact package with no saved sessions.
  // A missing ID by itself is never proof that a prior Graph call failed.
  let children=bag.IG_Carousel_Children_JSON;
  if(typeof children==="string"&&children.trim()){try{children=JSON.parse(children);}catch{return blocked("saved_child_state_unverified");}}
  if(children&& (typeof children!=="object"||Array.isArray(children)||Object.keys(children).some(k=>!["ready_count","expected_count","verified_at"].includes(k))))return blocked("saved_child_state_unverified");
  if((!countRepair&&Number(rejection[1])!==1)||
      Number(bag.IG_Carousel_Children_Ready_Count||0)!==0||
      slides.some((slide,i)=>{
        const f=slide.fields;
        const count=Number(f.IG_Child_Container_Attempt_Count||0);
        const status=text(f.IG_Child_Container_Status).toLowerCase();
        const reply=text(f.IG_Child_Container_Response_JSON);
        return text(f.IG_Child_Container_ID)||!Number.isSafeInteger(count)||count<0||count>(!countRepair&&i===0?1:0)||
          !["","not created","retry pending","failed","error"].includes(status)||
          (reply&&!(!countRepair&&i===0&&/image_url is required/i.test(reply)&&!/"id"\s*:/.test(reply)));
      }))return blocked("saved_or_ambiguous_child_activity");
  return {ok:true,stage:"Ready for Asset Prep",proof:orphanedLock?"orphaned_ap1c_lock_asset_prep_verified":assetPrepOnly?"future_scheduled_asset_prep_verified":"definite_first_child_rejection_approved_sources",urls:sources,...(assetPrepOnly?{assetPrepOnly:true}:{}),...(orphanedLock?{orphanedLock}:{})};
}
// Bound concurrent CDN requests inside the shared cron's connection budget.
// Cloudflare treats redirect modes and abort signals differently from Node.
// A manual redirect is never followed, and a local controller enforces a
// deadline without relying on AbortSignal.timeout availability.
export const AP1C_PUBLIC_HEAD_TTL_MS=60*60*1000;
const MAX_HEAD_BYTES=5*1024*1024;
const trustedPreview=url=>{
  if(typeof url!=="string"||!CDN.test(url)||url.includes(".."))return null;
  try{const u=new URL(url);return u.origin==="https://media.chicagoshining.com"&&!u.search&&!u.hash&&u.href===url?u.pathname.slice(1):null;}
  catch{return null;}
};
export async function publicJpegAvailable(url,fetcher=(...args)=>fetch(...args)) {
  if(!trustedPreview(url))return {ok:false,reason:"public_source_head_unverified"};
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),4000);
  try {
    const response=await fetcher(url,{method:"HEAD",redirect:"manual",signal:controller.signal,
      headers:{Accept:"image/jpeg,image/png,image/webp"}});
    if(response.status!==200)return {ok:false,reason:Number.isInteger(response.status)&&response.status>=100&&response.status<=599?"public_source_head_http_"+response.status:"public_source_head_invalid_response"};
    return /^image\//i.test(response.headers.get("content-type")||"")?{ok:true}:{ok:false,reason:"public_source_head_non_image"};
  }catch(error){return {ok:false,reason:controller.signal.aborted||error?.name==="TimeoutError"||error?.name==="AbortError"?"public_source_head_timeout":"public_source_head_unverified"};}
  finally{clearTimeout(timer);}
}
function freshExternalProof(proof,nowMs){
  return proof&&Number.isSafeInteger(proof.checkedAt)&&proof.checkedAt<=nowMs&&nowMs-proof.checkedAt<=AP1C_PUBLIC_HEAD_TTL_MS&&
    /^[0-9a-f]{32}(?:-\d+)?$/.test(proof.etag)&&Number.isSafeInteger(proof.size)&&proof.size>0&&proof.size<=MAX_HEAD_BYTES;
}
export function externalPriorityCandidates(cursor,nowMs,observations=AP1C_PUBLIC_HEAD_OBSERVATIONS,roster=AP1C_PUBLIC_HEAD_PRIORITY){
  if(cursor?.external_priority_complete===true)return [];
  const last=Number.isSafeInteger(cursor?.external_priority_last)?cursor.external_priority_last:0;
  return roster.filter(number=>number>last&&observations.some(p=>p.number===number)&&
    observations.filter(p=>p.number===number).every(p=>freshExternalProof(p,nowMs)));
}
export async function exactExternalHeadR2Proof(bucket,row,url,nowMs,observations=AP1C_PUBLIC_HEAD_OBSERVATIONS){
  const key=trustedPreview(url),number=row?.output_number,recordId=row?.airtable_record_id;
  const exactCover=number===LEGACY_COUNT_REPAIR.number&&recordId===LEGACY_COUNT_REPAIR.id&&key===`studio/previews/watermarked/${LEGACY_COUNT_REPAIR.id}/0.jpg`;
  if(!bucket?.head||!key||!REC.test(recordId||"")||!exactCover&&!key.startsWith("studio/previews/lettered/"+recordId+"/"))return false;
  const proof=observations.find(p=>p.number===number&&p.url===url);
  if(!freshExternalProof(proof,nowMs)||key!=="studio/previews/"+(exactCover?"watermarked":"lettered")+"/"+recordId+"/"+(proof.order-1)+".jpg")return false;
  try{
    const head=await bucket.head(key);
    return !!head&&head.key===key&&String(head.etag||"").replace(/^"|"$/g,"")===proof.etag&&head.size===proof.size&&
      (!head.httpMetadata?.contentType||head.httpMetadata.contentType.toLowerCase().split(";")[0]==="image/jpeg");
  }catch{return false;}
}
export async function verifyPublicSources(urls,verifyPublic,{bucket,row,nowMs,observations}={}){
  let externalProofCount=0;
  // Two connections maximum, same number of public HEAD calls as before.
  for(let start=0;start<urls.length;start+=2){
    const batch=urls.slice(start,start+2);
    const checks=await Promise.all(batch.map(async url=>{
      const result=await verifyPublic(url);
      if(result===true||result?.ok===true)return {ok:true};
      // Never turn an actual HTTP refusal, redirect, wrong MIME or missing
      // object into success. Only a transport-only ambiguity can be settled by
      // independent, time-bounded public evidence AND unchanged R2 metadata.
      if(["public_source_head_unverified","public_source_head_timeout"].includes(result?.reason)&&
          await exactExternalHeadR2Proof(bucket,row,url,nowMs,observations))return {ok:true,external:true};
      return {ok:false,reason:typeof result?.reason==="string"&&/^public_source_head_(?:http_[1-5]\d\d|non_image|timeout|unverified|invalid_response)$/.test(result.reason)?result.reason:"public_source_head_unverified"};
    }));
    const failure=checks.find(r=>r.ok!==true);
    if(failure)return {ok:false,reason:failure.reason,externalProofCount};
    externalProofCount+=checks.filter(r=>r.external===true).length;
  }
  return {ok:true,externalProofCount};
}
/**
 * Existing scheduled owner only. One indexed candidate, two exact narrow
 * reads, at most ten CDN HEADs, one conditional output receipt write.
 * The cursor rotates even when a historical record has insufficient proof.
 * No slide creation, approval, media_publish, render or new scheduler.
 */
export async function studioHealIgCarouselAp1cImageUrl(env, options = {}) {
  if(studioWriteSource(env)!=="supabase"||!studioSupabaseConfigured(env))return {healed:[],skipped:"source_unavailable"};
  const bucket=env.STUDIO_MEDIA;
  // The registered public custom domain is the existing QA preview binding
  // (protected #5958). Cursor and lease storage must remain on STUDIO_MEDIA.
  const originBucket=env.QA_RENDER_PREVIEWS;
  if(!bucket?.get||!bucket?.put)return {healed:[],skipped:"cursor_unavailable"};
  const read=options.read||((path)=>supabaseRest(env,path));
  const write=options.write||((path,args)=>patchOutputReceipts(env,path,args));
  const verifyPublic=options.verifyPublic||publicJpegAvailable;
  const patchSlides=options.patchSlides||((path,args)=>supabaseRest(env,path,args));
  const lock=options.lock||((id,fn)=>withOutputApprovalLock(bucket,id,fn));
  const nowMs=Number.isFinite(options.nowMs)?options.nowMs:Date.now();
  const imageUrl=encodeURIComponent('"*image_url is required*"');
  const scope="platform_outputs?test_run_id=is.null&published_at=is.null&platform_post_url=is.null"
    +"&platform=eq.Instagram&platform_output_type=eq."+encodeURIComponent("Instagram Carousel")
    +"&or=(ig_carousel_status.eq."+encodeURIComponent("Assets Ready")+",and(ig_carousel_status.eq."+encodeURIComponent("Ready for Asset Prep")+",publish_status.eq."+encodeURIComponent("Ready to Schedule")+",scheduled_post_date.gt."+encodeURIComponent(new Date(nowMs).toISOString())+"))"
    +"&error_messages->>IG_Carousel_Error_Message.ilike."+imageUrl;
  const fieldSelect=[
    "id","airtable_record_id","output_number","content_profile_id","platform","platform_output_type","studio_output_type",
    "test_run_id","published_at","platform_post_url","ig_carousel_status","do_not_publish","publish_hold_reason",
    "review_status","output_status","publish_status","publish_method","auto_publish_enabled","scheduled_post_date","publish_retry_eligible","publish_hold_set_at","publish_hold_released_at",
    "selected_assets","render_clip_list","selected_clip_count","image_count","studio_scheduled_at","error_messages:studio_home_overview_error_messages","updated_at",
  ].join(",");
  try{return await lock("recAp1cImageUrlRecoverySweep",async()=>{
    const stored=await bucket.get(CURSOR_KEY);
    const cursor=stored?JSON.parse(await stored.text()):{schema:1,last:0};
    if(cursor?.schema!==1||!Number.isSafeInteger(cursor.last)||cursor.last<0)return {healed:[],skipped:"invalid_cursor"};
    const legacyPriority=originBucket?.head&&(!options.verifyPublic||options.legacyOriginPriority===true)?legacyOriginPriorities(cursor):[];
    // One changed-evidence retry only: the prior exact owner attempt failed
    // before any write because catalog/Drive proof was unavailable. No retry
    // of an unknown or partial write and no general replay of historical rows.
    const aliasRetry=cursor.exact_alias_10006==="attempted"&&cursor.exact_alias_10006_evidence_v2!==true&&exactAliasExternalObservationFresh(nowMs)&&
      Array.isArray(cursor.recent)&&cursor.recent.some(r=>r.output_number===EXACT_ALIAS.number&&r.outcome==="deferred"&&r.reason==="legacy_catalog_unverified");
    const aliasMode=Boolean(originBucket?.head&&(!options.verifyPublic||options.exactAliasPriority===true)&&(!cursor.exact_alias_10006||cursor.exact_alias_10006==="manifest_restored"||aliasRetry));
    const aliasAdvanced={...cursor,exact_alias_10006:cursor.exact_alias_10006==="manifest_restored"?"readback_attempted":"attempted",...(aliasRetry?{exact_alias_10006_evidence_v2:true}:{})};
    const countMode=Boolean(!aliasMode&&originBucket?.head&&(!options.verifyPublic||options.exactCountPriority===true)&&(!cursor.exact_count_8059||cursor.exact_count_8059==="manifest_restored"));
    const countAdvanced={...cursor,exact_count_8059:cursor.exact_count_8059==="manifest_restored"?"readback_attempted":"attempted"};
    const legacyMode=!aliasMode&&!countMode&&legacyPriority.length>0;
    const wasPending=legacyMode&&legacyPriority.length===1&&cursor.legacy_origin_pending===legacyPriority[0];
    const priority=aliasMode?[EXACT_ALIAS.number]:countMode?[LEGACY_COUNT_REPAIR.number]:legacyMode?legacyPriority:options.verifyPublic?[]:externalPriorityCandidates(cursor,nowMs);
    const priorityMode=priority.length>0;
    const candidateFilter=priorityMode?"&output_number=in.("+priority.join(",")+")":"&output_number=gt."+cursor.last;
    const exactLegacyFilter=aliasMode?"&airtable_record_id=eq."+EXACT_ALIAS.output:countMode?"&airtable_record_id=eq."+LEGACY_COUNT_REPAIR.id:legacyMode?"&airtable_record_id=in.("+legacyPriority.map(n=>LEGACY_ORIGIN_ROSTER[n]).join(",")+")":"";
    const candidateScope=countMode?scope.replace(imageUrl,encodeURIComponent('"*AP1C slide-set mismatch:*"')):scope;
    const rows=await read(candidateScope+candidateFilter+exactLegacyFilter+"&select=airtable_record_id,output_number&order=output_number.asc&limit=1");
    if(!Array.isArray(rows)||rows.length>1)return {healed:[],skipped:"candidate_read_unverified"};
    const candidate=rows[0];
    if(!candidate){
      const result={healed:[],deferred:[]};
      // One bounded R2 observation; no database read or provider action.
      const next=aliasMode?aliasAdvanced:countMode?countAdvanced:legacyMode?legacyOriginAdvance(cursor,null):priorityMode?{...cursor,external_priority_complete:true}:cursor;
      await bucket.put(CURSOR_KEY,JSON.stringify(cursorActivity(next,result,null,nowMs,priorityMode?cursor.last:0)));
      return result;
    }
    if(!REC.test(candidate.airtable_record_id||"")||!Number.isSafeInteger(candidate.output_number)||(priorityMode?!priority.includes(candidate.output_number):candidate.output_number<=cursor.last))
      return {healed:[],skipped:"candidate_identity_unverified"};
    // Advance before evaluating this one exact candidate; no tight loop over
    // the oldest failed package. A failed/changed lease keeps its diagnosis.
    const advanced=aliasMode?aliasAdvanced:countMode?countAdvanced:legacyMode?legacyOriginAdvance(cursor,candidate.output_number):priorityMode?{...cursor,external_priority_last:candidate.output_number}:{...cursor,last:candidate.output_number};
    const saved=await bucket.put(CURSOR_KEY,JSON.stringify(advanced));
    if(!saved)return {healed:[],skipped:"cursor_write_unverified"};
    const id=candidate.airtable_record_id;
    if((aliasMode&&id!==EXACT_ALIAS.output)||(countMode&&id!==LEGACY_COUNT_REPAIR.id)||(legacyMode&&LEGACY_ORIGIN_ROSTER[candidate.output_number]!==id)){
      const result={healed:[],deferred:[{airtable_record_id:id,reason:"legacy_priority_identity_mismatch"}]};
      await bucket.put(CURSOR_KEY,JSON.stringify(cursorActivity(advanced,result,candidate,nowMs,advanced.last)));
      return result;
    }
    let provenanceRepaired=0;
    const deferred=reason=>({healed:[],deferred:[{airtable_record_id:id,reason}],...(provenanceRepaired?{provenanceRestored:provenanceRepaired}:{})});
    let result;
    try{result=await lock(id,async()=>{
      const current=await read("platform_outputs?airtable_record_id=eq."+encodeURIComponent(id)+"&select="+fieldSelect+"&limit=1");
      if(!Array.isArray(current)||current.length!==1||current[0].airtable_record_id!==id||
          current[0].output_number!==candidate.output_number)return deferred("exact_output_unverified");
      const row=current[0];
      if(!carouselAp1cImageUrlRecoveryCandidate(row,nowMs)||carouselAp1cImageUrlHealCooling(row,nowMs))return deferred("changed_or_cooldown");
      // Cheap fences before reading the existing 2–10 approved slides.
      const approvalReason=carouselAp1cApprovalReason(row,nowMs);
      if(approvalReason)return deferred(approvalReason);
      const readSlides=()=>read("carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs."
        +encodeURIComponent(JSON.stringify([row.output_number]))+"&select=id,airtable_record_id,current_order,deleted_from_carousel,ig_child_container_id,fields,updated_at&order=current_order.asc,airtable_record_id.asc&limit=12");
      let slides=await readSlides();
      let decision=carouselAp1cMediaDecision(row,slides,nowMs);
      if(!decision.ok&&decision.reason==="native_gallery_selected_render_manifest_missing_or_inconsistent"&&
          row.selected_assets===null&&row.render_clip_list===null&&originBucket?.head){
        const restored=await restoreLegacyCarouselManifest({row,slides,read,readSlides,patch:patchSlides,
          head:key=>legacyPrecreationCountMismatch(row)&&key===`studio/previews/watermarked/${LEGACY_COUNT_REPAIR.id}/0.jpg`?originBucket.head(key):legacyOriginHead(originBucket,row,key),verifyDecision:(target,linked)=>carouselAp1cMediaDecision(target,linked,nowMs),
          verifyAlias:()=>exactAliasDriveObservation(env),at:new Date(nowMs).toISOString()});
        if(!restored.ok)return deferred(restored.reason);
        provenanceRepaired=restored.restored;
        // No retry clearance on this metadata-only pass. The original next
        // sweep must independently verify the new package and public CDN.
        return deferred("legacy_manifest_metadata_restored");
      }
      if(!decision.ok&&decision.reason==="native_gallery_source_provenance_unverified"){
        const plan=proposeCarouselProvenanceRepair(row,slides);
        if(!plan.ok)return deferred(plan.reason);
        const proposed=carouselAp1cMediaDecision(row,plan.slides,nowMs);
        // Only the proven first-child rejection / no saved session AP0C path.
        if(!proposed.ok||proposed.stage!=="Ready for Asset Prep")return deferred("provenance_safe_asset_prep_unverified");
        // Restore only the independently corroborated metadata first. Public
        // reachability remains a separate mandatory gate to any rearm.
        const repaired=await repairCarouselSlideProvenance({row,slides,plan,read,patch:patchSlides,readSlides,at:new Date(nowMs).toISOString()});
        if(!repaired.ok)return deferred(repaired.reason);
        slides=repaired.slides;provenanceRepaired=repaired.repaired;
        decision=carouselAp1cMediaDecision(row,slides,nowMs);
      }
      if(!decision.ok)return deferred(decision.reason);
      const publicProof=await verifyPublicSources(decision.urls,verifyPublic,{bucket:originBucket,row,nowMs,
        observations:[...AP1C_EXACT_CASE_PUBLIC_HEADS,...AP1C_PUBLIC_HEAD_OBSERVATIONS,...LEGACY_ORIGIN_PUBLIC_HEADS]});
      if(!publicProof.ok)return deferred(provenanceRepaired?"provenance_repaired_"+publicProof.reason:publicProof.reason);
      const patch=carouselAp1cImageUrlHealPatch(row,nowMs,{assetPrepOnly:decision.assetPrepOnly===true,orphanedLock:decision.orphanedLock??null});
      if(!patch)return deferred("retry_not_authorized");
      patch.body.ig_carousel_status=decision.stage;
      patch.body.error_messages[AP1C_IMAGE_URL_HEAL_RECEIPT].proof=decision.proof;
      patch.body.error_messages[AP1C_IMAGE_URL_HEAL_RECEIPT].slide_count=decision.urls.length;
      patch.body.error_messages[AP1C_IMAGE_URL_HEAL_RECEIPT].independent_external_head_r2_match_count=publicProof.externalProofCount;
      if(provenanceRepaired)patch.body.error_messages[AP1C_IMAGE_URL_HEAL_RECEIPT].provenance_repaired_slide_count=provenanceRepaired;
      const updated=await write("platform_outputs?airtable_record_id=eq."+encodeURIComponent(id)
        +"&published_at=is.null&ig_carousel_status=eq."+encodeURIComponent(row.ig_carousel_status),
        {method:"PATCH",body:patch.body,headers:{Prefer:"return=minimal"},scannedBag:row.error_messages,scannedRow: row,guardReceiptKeys:["Publish_Locked_At","Publish_Locked_By","Publish_Started_At","Last_Publish_Attempt_At","Manual_Published_URL","Platform_Media_ID","IG_Carousel_Published_At","IG_Carousel_Package_Revision","IG_Carousel_Children_Ready_Count","IG_Carousel_Children_JSON","IG_Carousel_Retry_Count","IG_Carousel_Next_Retry_At","Manual_Fallback_Required","IG_Carousel_Child_Container_ID","IG_Carousel_Child_Container_IDs","IG_Carousel_Parent_Poll_Attempt_Count","IG_Carousel_Publish_Attempt_Count","Studio_Publish_Dispatch_At","IG_Carousel_Parent_ID",...RENDER_REVIEW_HOLD_FIELDS,"SM_Creative_QA_Hold","SM_Creative_QA_Hold_2593"]});
      return Array.isArray(updated)&&updated.length===1&&updated[0].airtable_record_id===id
        ?{healed:[{airtable_record_id:id,output_number:row.output_number,stage:decision.stage,proof:provenanceRepaired?"owner_exact_source_provenance_repaired":decision.proof,externalHeadProofCount:publicProof.externalProofCount}],deferred:[],...(provenanceRepaired?{provenanceRestored:provenanceRepaired}:{})}
        :deferred("conditional_rearm_unconfirmed");
    });}catch(error){result={healed:[],skipped:error?.code==="OUTPUT_APPROVAL_LOCK_BUSY"?"owner_busy":"repair_unverified",...(provenanceRepaired?{provenanceRestored:provenanceRepaired}:{})};}
    // The position was already advanced before exact reads. This second
    // small R2 write never retries a provider call or modifies canonical rows.
    const settled=aliasMode&&advanced.exact_alias_10006==="attempted"&&result?.deferred?.[0]?.reason==="legacy_manifest_metadata_restored"?{...advanced,exact_alias_10006:"manifest_restored"}:countMode&&advanced.exact_count_8059==="attempted"&&result?.deferred?.[0]?.reason==="legacy_manifest_metadata_restored"?{...advanced,exact_count_8059:"manifest_restored"}:legacyMode?legacyOriginSettlement(advanced,candidate,result,wasPending):advanced;
    await bucket.put(CURSOR_KEY,JSON.stringify(cursorActivity(settled,result,candidate,nowMs,advanced.last)))
      .catch(()=>console.warn("AP1C activity receipt unavailable"));
    return result;
  });}catch(error){return {healed:[],skipped:error?.code==="OUTPUT_APPROVAL_LOCK_BUSY"?"owner_busy":"repair_unverified"};}
}



