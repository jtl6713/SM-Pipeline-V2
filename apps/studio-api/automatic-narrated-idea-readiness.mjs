import {emitIdeaAdmissionEvent} from "./idea-admission-event-hook.mjs";
import {armingEventFromIdea,sameArmingEvent} from "./idea-admission-event-evidence.mjs";
import {selectedPhotoNarrationCandidate,selectedPhotoNarrationEnabled} from "./production-mode-policy.mjs";
import {qualifyAutomaticIdeaPhoto} from "./idea-photo-source-readiness.mjs";
import {candidateMediaEligible,candidateMediaIds,candidateRequiresNewMedia,candidateAssetIsNew,candidateWatchLocationMatches,commitCandidateMedia,verifiedExistingPhotoAttributes} from "./idea-candidate-media.mjs";
import {ideaManagePhotoPauseActive,productionPhotoWaitAutoOff,productionPhotoWaitRejectedIds,parseIdeaNotedMediaIds,existingNarratedPhotoLocationMatches} from "./idea-photo-wait.mjs";
import {selectedVoCandidate,SELECTED_VO_MAX,SELECTED_VO_MIN} from "./selected-voiceover-intake.mjs";
import {linkedArmedNarratedDraft,readNarratedDraftShell} from "./automatic-narrated-draft-shell.mjs";
import {buildSelectedVoIntent,PENDING_SELECT,writeSelectedVoIntent} from "./selected-voiceover-pending.mjs";
import {postIncidentIdeaCreatedAt,POST_INCIDENT_IDEA_BATCH_MAX} from "./recovery-ideas-incident-4874.mjs";
import {autonomousItem4Platforms} from "./autonomous-produce.mjs";
import {supabaseRest,airtableShapedIdeaFromSupabase,readSupabaseContentProfile,listSupabaseOpenProductionRequestIdsForIdea,studioSideTableRead} from "./supabase-pipeline-reads.mjs";

const list=v=>Array.isArray(v)?v:[];
const text=v=>String(v??"").trim();
const identity=/^rec[A-Za-z0-9]{14}$/;
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const conflict=message=>Object.assign(new Error(message),{status:409});
// #5787: Balanced is a search preference, not a rejection of originals
// explicitly selected by the owner. Keep the sourcing mode unchanged.
// Only the exact committed manual selection can enter this extension;
// watcher-assigned Balanced candidates and Explore/new-only briefs retain
// their existing separate qualification and acquisition rules.
// Legacy Ideas can omit the sourcing preference entirely. An exact human
// selection is sufficient evidence to enter the existing library validation
// path, not a reason to invent a preference or an arming timestamp. Exclude
// explicit new-acquisition counts, Explore, machine selections, and unknown
// non-null preferences; all original source/rights/identity checks still run.
const selectedNarratedLibraryMode=fields=>fields.Asset_Sourcing_Mode==="existing"||
  ((fields.Asset_Sourcing_Mode==="balanced"||
    (fields.Asset_Sourcing_Mode==null&&fields.Required_New_Image_Count==null))&&
    fields.Studio_Candidate_Manual_Selection===true&&fields.Studio_Candidate_Auto_Assigned_Ids==null);


// This is a readiness adapter for the existing selected-photo intent, not a
// new producer. Existing native/dedicated routes retain their own admission.
export function automaticNarratedCandidate(fields={},now=Date.now()){
  const acquisition=candidateRequiresNewMedia(fields);
  if(fields.Candidate_Status!=="Generated" || !candidateMediaEligible(fields) ||
      fields.Studio_Hold_At || fields.Test_Run_ID || fields.Studio_Production_Mode==="manual" ||
      (fields.Studio_Production_Mode!=="automatic" && !acquisition) ||
      (fields.Studio_Production_Source && fields.Studio_Production_Source!=="idea") ||
      fields.Studio_Selected_VO_Pending || fields.Studio_Selected_VO_Receipt ||
      ideaManagePhotoPauseActive(fields.Production_Config_Notes,now) ||
      productionPhotoWaitAutoOff(fields.Production_Config_Notes))return null;
  const hasRequest=Boolean(fields["Production Requests"]?.length || fields.Production_Request?.length);
  const configured=text(fields.Production_Content_Type);
  // Ordinary explicitly automatic selected existing photos are not a new-
  // acquisition brief. Use the saved count contract (exact/range) rather
  // than requiring an unrelated Required_New_Image_Count. Preserve explicit
  // profile-default VO until a canonical effective value can be verified.
  if(!acquisition&&configured==="Vertical Short Video"&&selectedNarratedLibraryMode(fields)&&
      fields.Studio_Production_Mode==="automatic"&&fields.Studio_Production_Source==="idea"&&
      fields.Studio_Candidate_Manual_Selection===true&&fields.Studio_Photo_Wait_Status==="Not Needed"&&
      selectedPhotoNarrationCandidate(fields.Production_Include_Voiceover)){
    const mode=fields.Production_Carousel_Slide_Count_Mode,exact=Number(fields.Production_Carousel_Slide_Count);
    const minimum=mode==="Exact"?exact:Number(fields.Production_Carousel_Slide_Count_Min);
    // A target range is a preference, not a ceiling. Exact remains exact; the
    // selected-VO contract has a real technical maximum.
    const required=mode==="Target range"&&minimum===1?SELECTED_VO_MIN:minimum;
    const configuredMax=mode==="Exact"?exact:Number(fields.Production_Carousel_Slide_Count_Max);
    const matched=list(fields.Studio_Matched_Media_Assets),noted=parseIdeaNotedMediaIds(fields.Production_Config_Notes);
    if(["Exact","Target range"].includes(mode)&&Number.isInteger(required)&&Number.isInteger(configuredMax)&&
       required>=SELECTED_VO_MIN&&required<=SELECTED_VO_MAX&&configuredMax>=required&&matched.length>=required&&matched.length<=50&&
       new Set(matched).size===matched.length&&equal(matched,noted)&&matched.every(id=>identity.test(id)))
      {const draftRequest=hasRequest?linkedArmedNarratedDraft(fields,matched):null;
      if(hasRequest&&!draftRequest)return null;
      return {ids:matched,required,maximum:mode==="Exact"?exact:Math.min(SELECTED_VO_MAX,Math.max(configuredMax,matched.length)),acquisition:false,...(draftRequest?{draftRequest}: {})};}
    // Invalid or ambiguous explicit route must not fall through to an
    // unrelated historical new-image requirement.
    return null;
  }
  if(hasRequest)return null;
  if((configured && configured!=="Vertical Short Video") ||
      (!configured && !acquisition) ||
      fields.Production_Include_Voiceover==="No" ||
      (!acquisition && fields.Production_Include_Voiceover!=="Yes"))return null;
  // Acquisition requires a known threshold; don't infer creative sufficiency
  // from the mere presence of a couple of photos.
  const required=Number(fields.Required_New_Image_Count);
  if(!Number.isInteger(required)||required<SELECTED_VO_MIN||required>SELECTED_VO_MAX)return null;
  const ids=candidateMediaIds(fields);
  if(ids.length<required||ids.length>50||ids.some(id=>!identity.test(id)))return null;
  return {ids,required,acquisition};
}

export function automaticNarratedRoute(fields,profile){
  if(profile?.fields?.Active!==true || profile.fields.Autonomous_Produce_Enabled!==true)return null;
  if(fields.Studio_Production_Mode==="automatic"&&fields.Studio_Production_Source==="idea"&&selectedNarratedLibraryMode(fields)&&
      fields.Production_Content_Type==="Vertical Short Video"&&!selectedPhotoNarrationEnabled(fields.Production_Include_Voiceover,profile.fields))return null;
  const explicit=list(fields.Production_Target_Platforms);
  const platforms=autonomousItem4Platforms(explicit,{fallback:!explicit.length});
  if(explicit.length && (new Set(explicit).size!==explicit.length || platforms.length!==explicit.length))return null;
  if(!platforms.length)return null;
  if(!fields.Production_Content_Type && !list(profile.fields.Default_Formats).includes("Vertical Short Video"))return null;
  return {content_type:"Vertical Short Video",platforms};
}

export function automaticNarratedAsset(fields,asset,profileId,rejectReason){
  const a=asset?.fields||{};
  const ownerSelected=fields.Studio_Candidate_Manual_Selection===true &&
    !list(fields.Studio_Candidate_Auto_Assigned_Ids).includes(asset?.id);
  if(!asset?.id||productionPhotoWaitRejectedIds(fields.Production_Config_Notes).includes(asset.id)||
      (!ownerSelected && !candidateAssetIsNew(fields,asset)))return null;
  // Same-profile ordinary owner choices are creative direction. Do not
  // block them for place-label mismatch or missing place classification.
  // Machine-assigned and new-acquisition photos retain their locality gate;
  // source ownership, rights, classification and exclusions still apply.
  const acquisition=candidateRequiresNewMedia(fields);
  const ordinaryOwnerOriginal=!acquisition&&ownerSelected&&selectedNarratedLibraryMode(fields)&&
      fields.Studio_Production_Mode==="automatic"&&fields.Studio_Production_Source==="idea";
  if(acquisition?!candidateWatchLocationMatches(fields,asset):
      (!ordinaryOwnerOriginal&&!existingNarratedPhotoLocationMatches(fields,a)))return null;
  const qualified=qualifyAutomaticIdeaPhoto(asset,profileId,{rejectReason,allowLowQuality:ownerSelected,
    requireRawRole:ordinaryOwnerOriginal,requireExplicitEligibility:!ordinaryOwnerOriginal});
  return qualified.ok?{id:qualified.id,drive:qualified.drive,preferred:qualified.preferred}:null;
}

// Choose higher-quality originals first, with stable order and one source
// master per scene. Return in original relative order; retain all collected
// IDs in an auditable receipt, including incompatible or surplus media.
export function automaticNarratedSubset(ids,qualified,required,maximum=SELECTED_VO_MAX){
  const seen=new Set(), chosen=new Set(),byId=new Map(qualified.filter(Boolean).map(a=>[a.id,a]));
  for(const id of [...ids.filter(id=>byId.get(id)?.preferred),...ids.filter(id=>byId.has(id)&&!byId.get(id).preferred)]){
    const a=byId.get(id);
    if(seen.has(a.drive))continue;
    seen.add(a.drive);chosen.add(id);
    if(chosen.size===maximum)break;
  }
  return chosen.size>=required?ids.filter(id=>chosen.has(id)):null;
}

// Read-only plan for the exact same automatic narrated route used by the
// legacy reconciler. It does not create an intent, alter selection, or own a
// production request. The caller must preserve its separate authorization,
// mutation claim, and revision CAS at execution time.
export async function qualifyAutomaticNarratedSelection(env,row,idea,{
  authorizedProfiles,rejectReason,healthy=()=>true,now=Date.now,
  resolveProfile=undefined,readProfile=readSupabaseContentProfile,
  openRequests=listSupabaseOpenProductionRequestIdsForIdea,
  readAsset=(env,id)=>studioSideTableRead(env,env.AIRTABLE_MEDIA_TABLE_ID,id),
  readAssetFamily,rest=supabaseRest,
}={}){
  const result=(status,extra={})=>({status,...extra});
  if(!healthy()||!Array.isArray(authorizedProfiles)||typeof rejectReason!=="function")return result("unavailable");
  const fields=idea?.fields||{},ready=automaticNarratedCandidate(fields,now());
  if(!ready)return result("not_eligible");
  if(!row?.updated_at||!identity.test(idea?.id||"")||row.airtable_record_id!==idea.id)return result("identity_unverified");
  const links=list(fields.Content_Profile),profileId=links[0];
  const allowed=new Set(authorizedProfiles.map(p=>p.id));
  if(links.length!==1||!allowed.has(profileId)||!row.content_profile_id)return result("identity_unverified");
  // Default production path validates both profile identities in one fresh
  // read. The optional old resolver is retained for injected contract tests.
  if(resolveProfile&&await resolveProfile(env,profileId)!==row.content_profile_id)return result("identity_unverified");
  const profile=await readProfile(env,profileId,{expectedUuid:row.content_profile_id}),route=automaticNarratedRoute(fields,profile);
  if(profile?.id!==profileId)return result("route_unavailable");
  if(!ready.acquisition&&profile.fields?.Active===true&&profile.fields?.Autonomous_Produce_Enabled===true&&
      !selectedPhotoNarrationEnabled(fields.Production_Include_Voiceover,profile.fields))return result("route_unavailable",{reason:"profile_voiceover_disabled_or_unverified"});
  if(!route)return result("route_unavailable");
  const requests=await openRequests(env,idea.id);
  if(!Array.isArray(requests))return result("request_scope_unavailable");
  let shell=null;
  if(ready.draftRequest){
    if(!equal(requests,[ready.draftRequest]))return result("existing_request",{requestCount:requests.length});
    shell=await readNarratedDraftShell(env,rest,row,idea,ready.ids,route);
    if(!shell)return result("existing_request",{requestCount:requests.length});
  }else if(requests.length)return result("existing_request",{requestCount:requests.length});
  const qualified=[];
  if(typeof readAssetFamily==="function"){
    if(!healthy())return result("unavailable");
    const assets=await readAssetFamily(env,ready.ids);
    if(!Array.isArray(assets)||assets.length!==ready.ids.length||
        assets.some((asset,index)=>asset!==null&&asset?.id!==ready.ids[index]))
      throw Error("Automatic narrated exact media family readback unverified");
    if(!healthy())return result("unavailable");
    for(let i=0;i<ready.ids.length;i++){
      const asset=assets[i];
      if(asset?.id===ready.ids[i])qualified.push(automaticNarratedAsset(fields,asset,profileId,rejectReason));
    }
  }else for(const id of ready.ids){
    if(!healthy())break;
    const asset=await readAsset(env,id);
    if(asset?.id===id)qualified.push(automaticNarratedAsset(fields,asset,profileId,rejectReason));
  }
  if(!healthy())return result("unavailable");
  const chosen=automaticNarratedSubset(ready.ids,qualified,ready.required,ready.maximum??SELECTED_VO_MAX);
  if(!chosen||(shell&&!equal(chosen,ready.ids)))return result("insufficient_qualified_assets");
  const freshProfile=await readProfile(env,profileId,{expectedUuid:row.content_profile_id});
  if(freshProfile?.id!==profileId||!equal(automaticNarratedRoute(fields,freshProfile),route))return result("route_changed");
  return result("ready",{ideaId:idea.id,profileId,sourceRevision:row.updated_at,route,originalIds:ready.ids,chosen,required:ready.required,...(shell?{emptyDraft:shell.receipt}:{})});
}


// #5098: only a negative result derived entirely from this Idea row is
// reusable. Never cache qualification outcomes involving assets, profiles,
// existing requests or authorization. The canonical next revision (including
// NULL) always remains visible. The short lease also wakes time-based pauses.
const LOCAL_REJECTION_KEY="studio/state/recovery-admission/v2/narrated-local-rejections.json";
const LOCAL_REJECTION_TTL=10*60*1000, LOCAL_REJECTION_CAP=16;
const revisionToken=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}(?::?\d{2})?)$/.test(v)&&Number.isFinite(Date.parse(v));
// updated_at alone is not sufficient: existing writers do not all share a
// universal update trigger. Only exact, intrinsically rejecting scalar
// witnesses are safe to compare in the *current* canonical row. Restrict
// text values so JSON booleans/numbers cannot alias a rejection string.
const LOCAL_NEGATIVE_FIELDS=Object.freeze({
  Studio_Hold_At:revisionToken,
  Test_Run_ID:v=>typeof v==="string"&&/^[A-Za-z][A-Za-z0-9_-]{3,79}$/.test(v)&&!["true","false","null"].includes(v.toLowerCase()),
  Production_Include_Voiceover:v=>v==="No",
  Production_Content_Type:v=>["Photo Set","Carousel","Feed Post","Story"].includes(v),
});
const validWitness=(key,value)=>Object.hasOwn(LOCAL_NEGATIVE_FIELDS,key)&&LOCAL_NEGATIVE_FIELDS[key](value);
export function narratedLocalRejectionWitness(row,fields){
  for(const key of Object.keys(LOCAL_NEGATIVE_FIELDS)){
    const value=row?.payload?.[key];
    if(validWitness(key,value)&&fields?.[key]===value)return {key,value};
  }
  return null; // unknown, time-only or external eligibility: never suppress
}
const localRejectionValid=(r,now)=>identity.test(r?.id||"")&&revisionToken(r.revision)&&validWitness(r.key,r.value)&&Number.isSafeInteger(r.until)&&r.until>now&&r.until<=now+LOCAL_REJECTION_TTL;
export function narratedLocalRejectionFilter(receipts,now){
  const active=list(receipts).filter(r=>localRejectionValid(r,now)).slice(0,LOCAL_REJECTION_CAP);
  if(!active.length)return "";
  // Exclude only while same ID, same revision AND exact intrinsic negative
  // evidence remains true in the current row. The null branches preserve
  // discovery after hold removal even without an updated_at advance.
  return "&and="+encodeURIComponent("("+active.map(r=>"or(airtable_record_id.neq."+r.id+",updated_at.neq."+JSON.stringify(r.revision)+",updated_at.is.null,payload->>"+r.key+".neq."+JSON.stringify(r.value)+",payload->>"+r.key+".is.null)").join(",")+")");
}
async function readNarratedLocalRejections(bucket,now){
  try{
    const object=await bucket?.get?.(LOCAL_REJECTION_KEY),value=object&&await object.json();
    return {etag:object?.etag||null,rows:value?.schema===2?list(value.rows).filter(r=>localRejectionValid(r,now)).slice(0,LOCAL_REJECTION_CAP):[]};
  }catch{return {etag:null,rows:[]};}
}
async function saveNarratedLocalRejections(bucket,prior,observed,now){
  if(!bucket?.put||!observed.length)return;
  const unique=new Map();
  for(const r of [...observed.reverse(),...prior.rows])if(localRejectionValid(r,now)&&!unique.has(r.id))unique.set(r.id,r);
  try{await bucket.put(LOCAL_REJECTION_KEY,JSON.stringify({schema:2,rows:[...unique.values()].slice(0,LOCAL_REJECTION_CAP)}),
    {httpMetadata:{contentType:"application/json",cacheControl:"private,no-store"},onlyIf:prior.etag?{etagMatches:prior.etag}:{etagDoesNotMatch:"*"}});}catch{/* advisory only; ordinary discovery remains authoritative */}
}

export async function reconcileAutomaticNarratedIdeas(env,{authorization,authorizedProfiles,rejectReason,healthy=()=>true,now=Date.now,uuid=()=>crypto.randomUUID(),rest=supabaseRest,shape=airtableShapedIdeaFromSupabase,resolveProfile=undefined,readProfile=readSupabaseContentProfile,openRequests=listSupabaseOpenProductionRequestIdsForIdea,readAsset=(env,id)=>studioSideTableRead(env,env.AIRTABLE_MEDIA_TABLE_ID,id),readAssetFamily,commit=commitCandidateMedia,limit=3,observeQualification,exactIdeaIds=null,exactArming=null}={}){
  if(!healthy()||!authorization?.authorized||!authorization.permissions?.ideas_promote||
      !authorization.permissions?.production_configure||!Array.isArray(authorizedProfiles)||
      typeof rejectReason!=="function")return {examined:0,queued:0,errors:0};
  const result={examined:0,queued:0,errors:0};
  // Never expand an idle inventory read or admit more than ten independent
  // revisions in a turn. The scheduled (not just incident) owner can qualify
  // disjoint Ideas concurrently; each still has its own exact source CAS.
  const visited=new Set();
  const restricted=exactIdeaIds!==null;
  if(exactArming&&(!restricted||exactIdeaIds.length!==1||exactIdeaIds[0]!==exactArming.idea_id))return {status:"scope_or_health_unverified"};
  if(restricted&&(!Array.isArray(exactIdeaIds)||exactIdeaIds.length>POST_INCIDENT_IDEA_BATCH_MAX||new Set(exactIdeaIds).size!==exactIdeaIds.length||exactIdeaIds.some(id=>!identity.test(id))))return {status:"scope_or_health_unverified"};
  if(restricted&&!exactIdeaIds.length)return result;
  if(!Number.isInteger(limit)||limit<1||limit>POST_INCIDENT_IDEA_BATCH_MAX)return {status:"scope_or_health_unverified"};
  let cursor="";
  const priorLocalRejections=await readNarratedLocalRejections(env.STUDIO_MEDIA,now());
  const observedLocalRejections=[];
  const processRow=async row=>{
      if(!healthy())return;
      if(restricted&&!exactArming&&!postIncidentIdeaCreatedAt(row.created_at,now()))return;
      const idea=shape(row),fields=idea.fields,ready=automaticNarratedCandidate(fields,now());
      if(exactArming&&!sameArmingEvent(armingEventFromIdea(idea),exactArming))return;
      if(!ready||!row.updated_at||!identity.test(idea.id)){
        // Recheck at the expiry horizon: a time-only pause expiring during
        // this lease is not a stable rejection. Never record external denials.
        const at=now(),until=at+LOCAL_REJECTION_TTL;
        const witness=narratedLocalRejectionWitness(row,fields);
        if(!ready&&witness&&identity.test(idea.id)&&row.airtable_record_id===idea.id&&revisionToken(row.updated_at)&&
            !automaticNarratedCandidate(fields,until))observedLocalRejections.push({id:idea.id,revision:row.updated_at,...witness,until});
        return;
      }
      result.examined++;
      try{
        const qualification=await qualifyAutomaticNarratedSelection(env,row,idea,{authorizedProfiles,rejectReason,healthy,now,resolveProfile,readProfile,openRequests,readAsset,readAssetFamily,rest});
        if(typeof observeQualification==='function')try{observeQualification({ideaId:idea.id,profileId:idea.fields?.Content_Profile?.[0],revision:row.updated_at,observedAt:now(),outcome:qualification.status});}catch{/* cannot affect existing selection CAS */}
        if(qualification.status!=="ready")return;
        const {profileId,route,chosen,originalIds:original}=qualification;
        if(qualification.emptyDraft){
          if(!healthy()||!selectedVoCandidate(fields)||!equal(original,chosen))return;
          const intent=buildSelectedVoIntent({idea,authorization,ids:chosen,profileId,id:uuid(),now:new Date(now()).toISOString()});
          intent.empty_draft=qualification.emptyDraft;
          const source={schema:"studio.automatic-selected-vo-source.1",intent_id:intent.id,source_revision:row.updated_at,collected_ids:original,selected_ids:chosen,excluded_ids:[],required:qualification.required,selection_policy:"eligible-distinct-originals-quality-first-stable-order"};
          const saved=await writeSelectedVoIntent(env,rest,row,intent,{automaticSource:source});
          if(saved?.payload?.Studio_Selected_VO_Pending?.status==="queued"){result.queued++;emitIdeaAdmissionEvent(env,"pending",shape(saved));}
          return;
        }
        const selected=await commit(env,{ideaId:idea.id,profileId,selected:chosen,expectedIds:original,expectedRevision:row.updated_at,
          validateAsset:async(id,current)=>{
            if(!healthy()||!automaticNarratedCandidate(current,now()))throw conflict("Automatic readiness changed");
            const asset=await readAsset(env,id);
            if(asset?.id!==id||!automaticNarratedAsset(current,asset,profileId,rejectReason))throw conflict("Selected photo no longer eligible");
          },
          // Fresh read inside the canonical Idea CAS, not reuse of the earlier
          // qualification snapshot. The exact ordered family must still pass
          // all source gates and retain distinct masters before any save.
          ...(typeof readAssetFamily==="function"?{validateAssetFamily:async(ids,current,canonicalProfile)=>{
            if(!healthy()||canonicalProfile!==profileId||!equal(ids,chosen)||!automaticNarratedCandidate(current,now()))
              throw conflict("Automatic readiness changed");
            const assets=await readAssetFamily(env,ids);
            if(!healthy()||!Array.isArray(assets)||assets.length!==ids.length||
                assets.some((asset,index)=>asset?.id!==ids[index]))throw conflict("Selected photo family no longer eligible");
            const qualified=assets.map(asset=>automaticNarratedAsset(current,asset,profileId,rejectReason));
            if(qualified.some(asset=>!asset)||new Set(qualified.map(asset=>asset.drive)).size!==ids.length)
              throw conflict("Selected photo family no longer eligible");
          }}:{}),
          prepareSelection:(candidate,ids)=>{
            if(!healthy()||!selectedVoCandidate(candidate.fields)||candidate.fields.Studio_Selected_VO_Pending||
                candidate.fields.Studio_Selected_VO_Receipt||!equal(ids,chosen))throw conflict("Automatic readiness changed");
            const intent=buildSelectedVoIntent({idea:candidate,authorization,ids,profileId,id:uuid(),now:new Date(now()).toISOString()});
            return {Production_Content_Type:route.content_type,Production_Target_Platforms:route.platforms,Production_Include_Voiceover:"Yes",Studio_Selected_VO_Pending:intent,
              ...(!ready.acquisition?verifiedExistingPhotoAttributes(ids):{}),
              // Keep provenance across the internal CAS. It is not a human
              // selection merely because the same owner used the media editor.
              Studio_Candidate_Auto_Assigned_Ids:Array.isArray(fields.Studio_Candidate_Auto_Assigned_Ids)?ids.filter(id=>fields.Studio_Candidate_Auto_Assigned_Ids.includes(id)):null,
              Studio_Automatic_Selected_VO_Source:{schema:"studio.automatic-selected-vo-source.1",intent_id:intent.id,source_revision:row.updated_at,collected_ids:original,selected_ids:ids,excluded_ids:original.filter(id=>!ids.includes(id)),required:qualification.required,selection_policy:"eligible-distinct-originals-quality-first-stable-order"}};
          }});
        if(selected?.fields?.Studio_Selected_VO_Pending?.status==="queued"){result.queued++;emitIdeaAdmissionEvent(env,"pending",selected);}
      }catch(error){result.errors++;console.warn("AUTOMATIC_NARRATED_IDEA_4615",idea.id,Number(error?.status||0));}
  };
  // Read the canonical candidates, including stopped/non-listening watches.
  // Keyset pagination avoids skipping rows when successful CAS removes them.
  for(let page=0;page<(restricted?1:5)&&result.queued<limit&&healthy();page++){
    let rows;
    try{rows=await rest(env,"idea_candidates?status=eq.Generated&or=(production_mode.is.null,production_mode.eq.automatic)&or=(payload->>Required_New_Image_Count.not.is.null,and(production_mode.eq.automatic,production_source.eq.idea,or(payload->>Asset_Sourcing_Mode.eq.existing,and(payload->>Asset_Sourcing_Mode.eq.balanced,payload->>Studio_Candidate_Auto_Assigned_Ids.is.null),and(payload->>Asset_Sourcing_Mode.is.null,payload->>Required_New_Image_Count.is.null,payload->>Studio_Candidate_Auto_Assigned_Ids.is.null)),payload->>Studio_Candidate_Manual_Selection.eq.true,payload->>Production_Content_Type.eq.Vertical%20Short%20Video))&payload->>Studio_Selected_VO_Pending=is.null&payload->>Studio_Selected_VO_Receipt=is.null&select=id,"+PENDING_SELECT+
      narratedLocalRejectionFilter(priorLocalRejections.rows,now())+
      (restricted?(exactIdeaIds.length===1?"&airtable_record_id=eq."+encodeURIComponent(exactIdeaIds[0])+"&limit=1":
        "&airtable_record_id=in.("+exactIdeaIds.map(encodeURIComponent).join(",")+")&limit="+exactIdeaIds.length):
       (cursor?"&airtable_record_id=gt."+encodeURIComponent(cursor):"")+"&order=airtable_record_id.asc&limit=100"));
    }catch(error){if(restricted)return {status:"scope_or_health_unverified"};throw error;}
    if(!Array.isArray(rows)){
      if(restricted)return {status:"scope_or_health_unverified"};
      throw Error("automatic_narrated_inventory_unavailable");
    }
    if(restricted&&(rows.length>exactIdeaIds.length||new Set(rows.map(row=>row.airtable_record_id)).size!==rows.length||rows.some(row=>!exactIdeaIds.includes(row.airtable_record_id))))return {status:"scope_or_health_unverified"};
    if(!rows.length)break;
    if(restricted){
      // Only disjoint canonical identities can proceed together. A batch
      // never opens more than three simultaneous media/CAS validations.
      const scoped=exactIdeaIds.map(id=>rows.find(row=>row.airtable_record_id===id)).filter(Boolean).slice(0,limit);
      for(let start=0;start<scoped.length&&healthy();start+=3){
        const outcomes=await Promise.allSettled(scoped.slice(start,start+3).map(processRow));
        const rejected=outcomes.filter(outcome=>outcome.status==="rejected").length;
        result.examined+=rejected;result.errors+=rejected;
      }
    }else {
      // Reserve at most the remaining success budget before starting a wave.
      // A repeated or malformed identity is never run concurrently or
      // retried by this turn. Keep the existing keyset query/page ceiling.
      const distinct=rows.filter(row=>{
        const id=row?.airtable_record_id;
        if(!identity.test(id||"")||visited.has(id))return false;
        visited.add(id);return true;
      });
      let start=0;
      while(start<distinct.length&&result.queued<limit&&healthy()){
        const size=Math.min(3,limit-result.queued,distinct.length-start);
        const wave=distinct.slice(start,start+size);start+=size;
        const outcomes=await Promise.allSettled(wave.map(processRow));
        const rejected=outcomes.filter(outcome=>outcome.status==="rejected").length;
        result.examined+=rejected;result.errors+=rejected;
      }
    }
    cursor=rows.at(-1)?.airtable_record_id;
    if(!restricted&&(rows.length<100||!cursor))break;
  }
  await saveNarratedLocalRejections(env.STUDIO_MEDIA,priorLocalRejections,observedLocalRejections,now());
  return result;
}

