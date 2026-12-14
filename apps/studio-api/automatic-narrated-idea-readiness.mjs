import {candidateMediaEligible,candidateMediaIds,candidateRequiresNewMedia,candidateAssetIsNew,candidateWatchLocationMatches,commitCandidateMedia} from "./idea-candidate-media.mjs";
import {ideaManagePhotoPauseActive,productionPhotoWaitAutoOff,productionPhotoWaitRejectedIds} from "./idea-photo-wait.mjs";
import {selectedVoCandidate,SELECTED_VO_MAX,SELECTED_VO_MIN} from "./selected-voiceover-intake.mjs";
import {buildSelectedVoIntent,PENDING_SELECT} from "./selected-voiceover-pending.mjs";
import {autonomousItem4Platforms} from "./autonomous-produce.mjs";
import {supabaseRest,airtableShapedIdeaFromSupabase,resolveSupabaseProfileId,readSupabaseContentProfile,listSupabaseOpenProductionRequestsForIdea,studioSideTableRead} from "./supabase-pipeline-reads.mjs";

const list=v=>Array.isArray(v)?v:[];
const text=v=>String(v??"").trim();
const identity=/^rec[A-Za-z0-9]{14}$/;
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const conflict=message=>Object.assign(new Error(message),{status:409});

// This is a readiness adapter for the existing selected-photo intent, not a
// new producer. Existing native/dedicated routes retain their own admission.
export function automaticNarratedCandidate(fields={},now=Date.now()){
  const acquisition=candidateRequiresNewMedia(fields);
  if(fields.Candidate_Status!=="Generated" || !candidateMediaEligible(fields) ||
      fields.Studio_Hold_At || fields.Test_Run_ID || fields.Studio_Production_Mode==="manual" ||
      (fields.Studio_Production_Mode!=="automatic" && !acquisition) ||
      (fields.Studio_Production_Source && fields.Studio_Production_Source!=="idea") ||
      fields.Studio_Selected_VO_Pending || fields.Studio_Selected_VO_Receipt ||
      fields["Production Requests"]?.length || fields.Production_Request?.length ||
      ideaManagePhotoPauseActive(fields.Production_Config_Notes,now) ||
      productionPhotoWaitAutoOff(fields.Production_Config_Notes))return null;
  const configured=text(fields.Production_Content_Type);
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
  const explicit=list(fields.Production_Target_Platforms);
  const inherited=list(fields.Suggested_Platforms);
  const inheritedSupported=autonomousItem4Platforms(inherited,{fallback:false});
  const platforms=autonomousItem4Platforms(explicit.length?explicit:inheritedSupported.length?inheritedSupported:list(profile.fields.Default_Platforms),{fallback:false});
  if(explicit.length && (new Set(explicit).size!==explicit.length || platforms.length!==explicit.length))return null;
  if(!platforms.length)return null;
  if(!fields.Production_Content_Type && !list(profile.fields.Default_Formats).includes("Vertical Short Video"))return null;
  return {content_type:"Vertical Short Video",platforms};
}

function locality(v){return text(v).toLowerCase().replace(/[^a-z0-9]+/g," ").trim();}
export function automaticNarratedAsset(fields,asset,profileId,rejectReason){
  const a=asset?.fields||{};
  if(!asset?.id||!identity.test(asset.id)||list(a.Content_Profile).length!==1||
      a.Content_Profile[0]!==profileId||a.Media_Class!=="Image"||
      a.Active!==true||a.Do_Not_Use===true||a.Classification_Status!=="Classified"||
      a.Asset_Status!=="Available"||a.Raw_Source_Eligibility!=="Eligible"||
      !["owned","licensed","public domain","cleared"].includes(text(a.Rights_Status).toLowerCase())||
      !text(a["Google Drive File ID"])||productionPhotoWaitRejectedIds(fields.Production_Config_Notes).includes(asset.id)||
      !candidateAssetIsNew(fields,asset))return null;
  // For acquisition briefs reuse the exact existing locality contract. Other
  // explicit narrated-photo ideas are admitted only with verified locality.
  if(candidateRequiresNewMedia(fields)?!candidateWatchLocationMatches(fields,asset):
      (!locality(fields.Primary_Location)||locality(fields.Primary_Location)!==locality(a.Location)))return null;
  const ownerSelected=fields.Studio_Candidate_Manual_Selection===true &&
    !list(fields.Studio_Candidate_Auto_Assigned_Ids).includes(asset.id);
  if(rejectReason(asset,{allowLowQuality:ownerSelected}))return null;
  return {id:asset.id,drive:text(a["Google Drive File ID"]),preferred:!rejectReason(asset,{allowLowQuality:false})};
}

// Choose higher-quality originals first, with stable order and one source
// master per scene. Return in original relative order; retain all collected
// IDs in an auditable receipt, including incompatible or surplus media.
export function automaticNarratedSubset(ids,qualified,required){
  const seen=new Set(), chosen=new Set(),byId=new Map(qualified.filter(Boolean).map(a=>[a.id,a]));
  for(const id of [...ids.filter(id=>byId.get(id)?.preferred),...ids.filter(id=>byId.has(id)&&!byId.get(id).preferred)]){
    const a=byId.get(id);
    if(seen.has(a.drive))continue;
    seen.add(a.drive);chosen.add(id);
    if(chosen.size===SELECTED_VO_MAX)break;
  }
  return chosen.size>=required?ids.filter(id=>chosen.has(id)):null;
}

export async function reconcileAutomaticNarratedIdeas(env,{authorization,authorizedProfiles,rejectReason,healthy=()=>true,now=Date.now,uuid=()=>crypto.randomUUID(),rest=supabaseRest,shape=airtableShapedIdeaFromSupabase,resolveProfile=resolveSupabaseProfileId,readProfile=readSupabaseContentProfile,openRequests=listSupabaseOpenProductionRequestsForIdea,readAsset=(env,id)=>studioSideTableRead(env,env.AIRTABLE_MEDIA_TABLE_ID,id),commit=commitCandidateMedia,limit=3}={}){
  if(!healthy()||!authorization?.authorized||!authorization.permissions?.ideas_promote||
      !authorization.permissions?.production_configure||!Array.isArray(authorizedProfiles)||
      typeof rejectReason!=="function")return {examined:0,queued:0,errors:0};
  const result={examined:0,queued:0,errors:0};
  let cursor="";
  const allowed=new Set(authorizedProfiles.map(p=>p.id));
  // Read the canonical candidates, including stopped/non-listening watches.
  // Keyset pagination avoids skipping rows when successful CAS removes them.
  for(let page=0;page<5&&result.queued<limit&&healthy();page++){
    const rows=await rest(env,"idea_candidates?status=eq.Generated&or=(production_mode.is.null,production_mode.eq.automatic)&payload->>Required_New_Image_Count=not.is.null&payload->>Studio_Selected_VO_Pending=is.null&payload->>Studio_Selected_VO_Receipt=is.null&select="+PENDING_SELECT+
      (cursor?"&airtable_record_id=gt."+encodeURIComponent(cursor):"")+"&order=airtable_record_id.asc&limit=100");
    if(!Array.isArray(rows))throw Error("automatic_narrated_inventory_unavailable");
    if(!rows.length)break;
    for(const row of rows){
      if(result.queued>=limit||!healthy())break;
      const idea=shape(row),fields=idea.fields,ready=automaticNarratedCandidate(fields,now());
      if(!ready||!row.updated_at||!identity.test(idea.id))continue;
      result.examined++;
      try{
        const links=list(fields.Content_Profile),profileId=links[0];
        if(links.length!==1||!allowed.has(profileId)||await resolveProfile(env,profileId)!==row.content_profile_id)continue;
        const profile=await readProfile(env,profileId);
        const route=automaticNarratedRoute(fields,profile);
        if(profile?.id!==profileId||!route)continue;
        const requests=await openRequests(env,idea.id);
        if(!Array.isArray(requests)||requests.length)continue;
        const qualified=[];
        for(const id of ready.ids){
          if(!healthy())break;
          const asset=await readAsset(env,id);
          if(asset?.id===id)qualified.push(automaticNarratedAsset(fields,asset,profileId,rejectReason));
        }
        const chosen=automaticNarratedSubset(ready.ids,qualified,ready.required);
        if(!chosen||!healthy())continue;
        const freshProfile=await readProfile(env,profileId);
        if(freshProfile?.id!==profileId||!equal(automaticNarratedRoute(fields,freshProfile),route))continue;
        const original=ready.ids;
        const selected=await commit(env,{ideaId:idea.id,profileId,selected:chosen,expectedIds:original,expectedRevision:row.updated_at,
          validateAsset:async(id,current)=>{
            if(!healthy()||!automaticNarratedCandidate(current,now()))throw conflict("Automatic readiness changed");
            const asset=await readAsset(env,id);
            if(asset?.id!==id||!automaticNarratedAsset(current,asset,profileId,rejectReason))throw conflict("Selected photo no longer eligible");
          },
          prepareSelection:(candidate,ids)=>{
            if(!healthy()||!selectedVoCandidate(candidate.fields)||candidate.fields.Studio_Selected_VO_Pending||
                candidate.fields.Studio_Selected_VO_Receipt||!equal(ids,chosen))throw conflict("Automatic readiness changed");
            const intent=buildSelectedVoIntent({idea:candidate,authorization,ids,profileId,id:uuid(),now:new Date(now()).toISOString()});
            return {Production_Content_Type:route.content_type,Production_Target_Platforms:route.platforms,Production_Include_Voiceover:"Yes",Studio_Selected_VO_Pending:intent,
              Studio_Automatic_Selected_VO_Source:{schema:"studio.automatic-selected-vo-source.1",intent_id:intent.id,source_revision:row.updated_at,collected_ids:original,selected_ids:ids,excluded_ids:original.filter(id=>!ids.includes(id)),required:ready.required,selection_policy:"eligible-distinct-originals-quality-first-stable-order"}};
          }});
        if(selected?.fields?.Studio_Selected_VO_Pending?.status==="queued")result.queued++;
      }catch(error){result.errors++;console.warn("AUTOMATIC_NARRATED_IDEA_4615",idea.id,Number(error?.status||0));}
    }
    cursor=rows.at(-1)?.airtable_record_id;
    if(rows.length<100||!cursor)break;
  }
  return result;
}
