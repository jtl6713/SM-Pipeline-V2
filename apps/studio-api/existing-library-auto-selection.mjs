import {selectedPhotoNarrationCandidate} from "./production-mode-policy.mjs";
import {qualifyAutomaticIdeaPhoto} from './idea-photo-source-readiness.mjs';
import {SELECTED_VO_MIN,SELECTED_VO_MAX} from './selected-voiceover-intake.mjs';
import {ideaManagePhotoPauseActive,productionPhotoWaitAutoOff,productionPhotoWaitRejectedIds,parseIdeaNotedMediaIds,sortHighConfidenceMatches,existingLandmarkEvidence} from './idea-photo-wait.mjs';
const list=v=>Array.isArray(v)?v:[];
const id=v=>typeof v==='string'&&/^rec[A-Za-z0-9]{14}$/.test(v);
const photoTypes=new Set(['Carousel','Photo Set','Feed Post']);
export function distinctHighPhotoCount(rows){
 return new Set(list(rows).filter(r=>r.confidence==='high'&&r.record?.id===r.id).map(r=>String(r.record?.fields?.['Google Drive File ID']||'').trim()).filter(Boolean)).size;
}
// Only explicit automatic use-existing native routes. The persisted Manual
// Upload value is also the legacy alias for Wait for matching photos.
// Ordinary manual drafts, new-photo briefs, AI-generated media and explicit
// (including empty) user picks are not eligible for automatic selection.
const locality=v=>String(v??'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function selectExistingLibraryPhotos(fields,matches,profileId,{rejectReason,now=Date.now()}={},narrated=false){
 if(fields.Candidate_Status!=='Generated'||fields.Studio_Production_Mode!=='automatic'||fields.Studio_Production_Source!=='idea'||
   fields.Asset_Sourcing_Mode!=='existing'||fields.Studio_Photo_Wait_Status!=='Waiting'||fields.Studio_Candidate_Photo_Watch?.enabled!==true||
   fields.Studio_Hold_At||fields.Test_Run_ID||fields.Promoted_Content_Record_ID||list(fields['Content Items']).length||
   list(fields['Production Requests']).length||list(fields.Production_Request).length||fields.Studio_Selected_VO_Pending||fields.Studio_Selected_VO_Receipt||
   fields.Studio_Candidate_Manual_Selection===true||list(fields.Studio_Matched_Media_Assets).length||parseIdeaNotedMediaIds(fields.Production_Config_Notes).length||
   fields.Production_Carousel_Image_Mode==='Make AI Generated'||ideaManagePhotoPauseActive(fields.Production_Config_Notes,now)||
   productionPhotoWaitAutoOff(fields.Production_Config_Notes)||typeof rejectReason!=='function')return null;
 if(narrated){
   // Match the existing narrated readiness contract, including its default
   // voiceover behavior. Do not enable an unimplemented no-voiceover route.
   if(fields.Production_Content_Type!=='Vertical Short Video'||!selectedPhotoNarrationCandidate(fields.Production_Include_Voiceover)||!locality(fields.Primary_Location))return null;
 }else if(!photoTypes.has(fields.Production_Content_Type))return null;
 const mode=fields.Production_Carousel_Slide_Count_Mode, floor=narrated?SELECTED_VO_MIN:fields.Production_Content_Type==='Feed Post'?1:2;
 const min=mode==='Exact'?Number(fields.Production_Carousel_Slide_Count):Number(fields.Production_Carousel_Slide_Count_Min);
 const max=mode==='Exact'?min:Number(fields.Production_Carousel_Slide_Count_Max);
 const required=Number(fields.Required_New_Image_Count)||0;
 if(!['Exact','Target range'].includes(mode)||!Number.isInteger(min)||!Number.isInteger(max)||min<floor||min<required||max<min||max>(narrated?SELECTED_VO_MAX:20))return null;
 const rejected=new Set(productionPhotoWaitRejectedIds(fields.Production_Config_Notes)),seen=new Set(),chosen=[];
 for(const m of sortHighConfidenceMatches(matches)){
   if(!id(m.id)||m.record?.id!==m.id||rejected.has(m.id)||chosen.includes(m.id))continue;
   // The downstream narrated intake requires exact primary locality.
   // Verify that same invariant before persisting an automatic selection.
   if(narrated&&locality(m.record?.fields?.Location)!==locality(fields.Primary_Location)&&!existingLandmarkEvidence(fields,m.record?.fields))continue;
   const q=qualifyAutomaticIdeaPhoto(m.record,profileId,{rejectReason,requireRawRole:true,requireExplicitEligibility:true});
   if(!q.ok||seen.has(q.drive))continue;
   seen.add(q.drive);chosen.push(m.id);
   if(chosen.length===max)break;
 }
 return chosen.length>=min?chosen:null;
}

export function existingLibraryNativeSelection(fields,matches,profileId,options){
 return selectExistingLibraryPhotos(fields,matches,profileId,options);
}
// Only selects into the existing candidate CAS; the dedicated Ideas owner
// remains the sole automated narrated intent admission. No request or job.
export function existingLibraryNarratedSelection(fields,matches,profileId,options){
 return selectExistingLibraryPhotos(fields,matches,profileId,options,true);
}

// A nearby but unrelated still may be high confidence for a name search
// yet fail the exact narrated location check. Never let it stop page two.
export function automaticPhotoDiscoveryCount(fields,rows,profileId,rejectReason){
 const narrated=fields.Production_Content_Type==='Vertical Short Video';
 const place=locality(fields.Primary_Location);
 const rejected=new Set(productionPhotoWaitRejectedIds(fields.Production_Config_Notes));
 return distinctHighPhotoCount(rows.filter(m=>{
   if(!id(m?.id)||m.record?.id!==m.id||m.confidence!=='high'||rejected.has(m.id))return false;
   if(narrated&&(!place||place!==locality(m.record.fields?.Location))&&!existingLandmarkEvidence(fields,m.record.fields))return false;
   return qualifyAutomaticIdeaPhoto(m.record,profileId,{rejectReason,requireRawRole:true,requireExplicitEligibility:true}).ok;
 }));
}
