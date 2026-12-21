// #2593 corrective Remix. Never accept a client-supplied render URL or full payload.
// Only the canonical owner/profile-scoped row, its saved package, and explicitly
// resolved catalog assets can produce a corrective revision.
import {supabaseRest} from "./supabase-pipeline-reads.mjs";
import {hasProviderEvidence} from "./quality-native-review-repair.mjs";
// Exact incident originals only. #11035 completed signed technical and creative
// QA and guarded return to fresh human review. Release its two remaining
// historical originals without enabling general corrective admission.
export const CORRECTIVE_REMIX_RELEASE_ENABLED=false;
export function correctiveRemixReleaseEnabled(row){
 if(CORRECTIVE_REMIX_RELEASE_ENABLED)return true;
 if(!correctiveEligibility(row).eligible)return false;
 const heldOriginal=row.do_not_publish===true&&row.publish_hold_source==="quality_assurance_2593";
 return (heldOriginal&&(
   (row.airtable_record_id==="rec41qXdPgUTOF3p9"&&row.output_number===11035&&row.remotion_job_id==="job-20261122042645-03be763f")||
   (row.airtable_record_id==="rec85K1JEs728lA8s"&&row.output_number===11036&&row.remotion_job_id==="job-20261122042808-14781746")))||
   (row.airtable_record_id==="recXlCf1u9NOY5TRK"&&row.output_number===11032&&row.remotion_job_id==="job-20261122034621-5ec6d85a"&&
    row.output_status==="Changes Requested"&&row.review_status==="Changes Requested"&&row.publish_status==="Not Ready"&&
    row.do_not_publish===false&&row.auto_publish_enabled!==true&&!row.scheduled_post_date);
}
const REC=/^rec[A-Za-z0-9]{14}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DBID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DRIVE=/^[A-Za-z0-9_-]{10,200}$/;
const sha=/^[a-f0-9]{64}$/;
const obj=x=>!!x&&typeof x==="object"&&!Array.isArray(x);
const present=x=>x!==null&&x!==undefined&&x!==false&&x!==0&&x!==""&&x!=="0";
const copy=x=>JSON.parse(JSON.stringify(x));
const fail=message=>{const e=Error(message);e.status=409;throw e;};
const one=(rows,what)=>{if(!Array.isArray(rows)||rows.length!==1)fail(what+" unavailable");return rows[0];};
const driveUrl=id=>"https://drive.google.com/uc?export=download&id="+id;
const safeMedia=u=>{try{const x=new URL(u);return x.protocol==="https:"&&(!x.username&&!x.password)&&
 ((x.hostname==="media.chicagoshining.com"&&!x.search&&!x.hash&&x.pathname.startsWith("/studio/previews/"))||
 (x.hostname==="drive.google.com"&&x.pathname==="/uc"&&DRIVE.test(x.searchParams.get("id")||"")));}catch{return false;}};
function receipt(row){const b=row.error_messages||{};return b.SM_Creative_QA_Hold_2593||b.SM_Creative_QA_Hold;}
export function correctiveEligibility(row){
 const bag=row?.error_messages||{},props=row?.remotion_props;
 const approved=row?.output_status==="Approved for Publishing"&&row?.review_status==="Approved";
 const rejected=row?.output_status==="Changes Requested"&&row?.review_status==="Changes Requested";
 if(!row||!DBID.test(row.id||"")||!REC.test(row.airtable_record_id||"")||
    !DBID.test(row.content_item_id||"")||!DBID.test(row.content_profile_id||"")||!row.updated_at||
    !["Instagram","Facebook","YouTube","TikTok"].includes(row.platform)||
    !["Reel","Short","Slideshow Video","Video Draft"].includes(row.studio_output_type)||
    (!approved&&!rejected)||row.render_status!=="Rendered"||!row.remotion_job_id||
    !row.final_file_url||!row.studio_preview_url||!/^studio-.*[.]mp4$/.test(row.output_filename||""))
   return {eligible:false,reason:"not_completed_unpublished_video"};
 if(row.published_at||row.platform_post_url||row.platform_publish_response||row.platform_publish_response_text||
    row.publish_retry_eligible===true||row.test_run_id||row.tiktok_draft_status||
    hasProviderEvidence(bag)||present(bag.Publish_Locked_By)||present(bag.Publish_Locked_At)||
    present(bag.Studio_Render_Review_Hold_Active)||present(bag.Studio_Render_Review_Hold_ID)||
    present(bag.Factory_Review_Handoff_Safety_Hold_At)||present(bag.SM_Factory_Held_Review_Receipt)||
    present(bag.SM_2618_Creative_QA_Hold)||present(bag.Studio_Scoped_Mix_4324)||
    Object.keys(bag).some(k=>/^(Studio_Selected_Photo_|Studio_Concurrent_Render_Claim)/.test(k)&&present(bag[k]))||
    row.selected_assets?.selected_photo_render_identity||props?.selected_photo_render_identity)
   return {eligible:false,reason:"existing_provider_claim_or_other_protected_workflow"};
 // Existing approved work must carry a revision-specific QA hold. Never
 // repurpose an unrelated copyright, owner, test or recovery hold.
 if(approved&&(!row.do_not_publish||!/^quality_assurance(?:_|$)/.test(row.publish_hold_source||"")||
    receipt(row)?.render_job_id!==row.remotion_job_id||receipt(row)?.status!=="failed"||
    !obj(bag.SM_Factory_Supabase_Approval_Receipt)))
   return {eligible:false,reason:"approved_revision_requires_exact_qa_hold_and_history"};
 if(rejected&&(row.do_not_publish!==false||row.auto_publish_enabled===true||row.publish_hold_source||
   row.publish_hold_reason||row.studio_scheduled_at||row.youtube_scheduled_publish_at||receipt(row)))
   return {eligible:false,reason:"rejected_revision_has_other_hold_or_schedule"};
 if(!obj(props)||props.compositionId!=="ChicagoShiningPhotoSequence"||props.width!==1080||props.height!==1920||
    !Number.isSafeInteger(props.durationInFrames)||props.durationInFrames<=0||props.durationInFrames>10800||
    !Number.isSafeInteger(props.fps)||props.fps<24||props.fps>60||props.filename!==row.output_filename||
    !Array.isArray(props.clips)||!props.clips.length||props.clips.length>40||
    !Array.isArray(row.selected_assets?.selected_clips)||row.selected_assets.selected_clips.length!==props.clips.length||
    props.sceneVoiceoverAuthority===true||props.studio_selected_photo_admission_v1)
   return {eligible:false,reason:"unsupported_or_incomplete_legacy_render_package"};
 const seen=new Set();let cursor=0;
 for(let i=0;i<props.clips.length;i++){
  const c=props.clips[i],s=row.selected_assets.selected_clips[i];
  if(!REC.test(c.mediaAssetRecordId||"")||seen.has(c.id)||!c.id||c.order!==i+1||
     c.startFrame!==cursor||!Number.isSafeInteger(c.durationFrames)||c.durationFrames<1||
     c.mediaKind!=="photo"||!safeMedia(c.url)||c.src!==c.url||
     s.media_asset_record_id!==c.mediaAssetRecordId||s.google_drive_file_id!==c.googleDriveFileId||
     s.url!==c.url||s.order!==c.order)
    return {eligible:false,reason:"ordered_source_identity_conflict"};
  seen.add(c.id);cursor+=c.durationFrames;
 }
 if(cursor!==props.durationInFrames||props.expectedClipCount!==props.clips.length||
    (row.render_total_frames!=null&&row.render_total_frames!==cursor))
   return {eligible:false,reason:"render_timing_conflict"};
 return {eligible:true,approved,frames:cursor};
}
function catalogAsset(a,role,profile){
 return a?.asset_role===role&&a.active===true&&a.do_not_use===false&&a.asset_status==="Available"&&
   ["Owned","Licensed"].includes(a.metadata?.rights_status)&&DRIVE.test(a.google_drive_file_id||"")&&
   (!a.metadata?.content_profile_airtable_id||a.metadata.content_profile_airtable_id===profile);
}
// Profile-scoped read-only options; the planner revalidates every choice.
export async function correctiveRemixOptions(env,{row,profile},read=supabaseRest){
 const eligibility=correctiveEligibility(row);
 if(!eligibility.eligible)return {eligible:false,reason:eligibility.reason,release_enabled:false};
 const seconds=eligibility.frames/row.remotion_props.fps;
 const content=one(await read(env,"content_items?id=eq."+row.content_item_id+"&select=id,content_profile_id,voiceover_status,extras&limit=2"),"canonical narration");
 const e=content.extras||{},id=e.Voiceover_Google_Drive_File_ID,duration=Number(e.Voiceover_Duration_Seconds);
 let url;try{url=new URL(e.Voiceover_URL);}catch{}
 const narration_available=content.id===row.content_item_id&&content.content_profile_id===row.content_profile_id&&content.voiceover_status==="Generated"&&
   e.Voiceover_Normalization_Status==="Normalized"&&DRIVE.test(id||"")&&safeMedia(e.Voiceover_URL)&&url?.searchParams.get("id")===id&&
   Number.isFinite(duration)&&duration>0&&duration<=seconds;
 const music=[];
 for(let offset=0;offset<10000;offset+=100){
   const assets=await read(env,"media_assets?asset_role=eq.Music&active=eq.true&do_not_use=eq.false&asset_status=eq.Available&select=id,asset_name,asset_role,asset_status,active,do_not_use,google_drive_file_id,metadata&order=id.asc&limit=100&offset="+offset);
   if(!Array.isArray(assets)||assets.length>100)fail("music catalog unavailable");
   for(const a of assets){
     const probe=a.metadata?.music_duration_probe_v1;
     if(DBID.test(a.id||"")&&catalogAsset(a,"Music",profile)&&sha.test(probe?.sha256||"")&&probe.drive_file_id===a.google_drive_file_id&&Number(probe.duration_seconds)>=seconds)
       music.push({id:a.id,name:String(a.asset_name||"Catalog track").slice(0,180),rights:a.metadata.rights_status,duration_seconds:Number(probe.duration_seconds)});
   }
   if(assets.length<100)break;
   if(offset===9900)fail("music catalog exceeds safe inspection limit");
 }
 const clips=[];
 for(const c of row.remotion_props.clips){
   const rows=await read(env,"media_assets?airtable_record_id=eq."+c.mediaAssetRecordId+"&select=*&limit=2");
   const a=Array.isArray(rows)&&rows.length===1?rows[0]:null;
   const master=a?.metadata?.source_master_drive_id||
     /(?:^|\n)\[watermarked:[^\n]+\] Source master Drive ID: ([A-Za-z0-9_-]{10,200})(?:\s|$)/.exec(a?.metadata?.asset_description||"")?.[1];
   if(a?.airtable_record_id===c.mediaAssetRecordId&&catalogAsset(a,"Raw Photo",profile)&&a.metadata?.rights_status==="Owned"&&
      a.metadata?.content_profile_airtable_id===profile&&DRIVE.test(master||"")&&master!==c.googleDriveFileId&&master!==a.google_drive_file_id&&
      row.remotion_props.watermarkRequired&&safeMedia(row.remotion_props.watermarkUrl))
     clips.push({id:c.id,order:c.order,name:String(a.asset_name||"Selected photo").slice(0,180)});
 }
 return {eligible:true,release_enabled:correctiveRemixReleaseEnabled(row),output_record_id:row.airtable_record_id,
   expected_job_id:row.remotion_job_id,expected_updated_at:row.updated_at,narration_available:Boolean(narration_available),music,clips,
   fresh_human_review_required:true,publication_authorized:false};
}
export async function prepareCorrectiveRemix(env,{row,profile,revisionId,actor,input},read=supabaseRest){
 const eligibility=correctiveEligibility(row);
 if(!eligibility.eligible)fail(eligibility.reason);
 if(!UUID.test(revisionId||"")||!actor||!REC.test(profile||"")||input?.expected_job_id!==row.remotion_job_id||
    input?.expected_updated_at!==row.updated_at||typeof input.reason!=="string"||!input.reason.trim()||input.reason.length>1000||
    typeof input.voiceover!=="boolean"||typeof input.background_music!=="boolean"||(!input.voiceover&&!input.background_music))
   fail("explicit correction, fresh render identity and audio intent required");
 const original=row.remotion_props, payload=copy(original);
 // Corrective edits retain the already-validated timeline, even when the
 // replacement narration is much shorter. Renderer authoritative timing
 // preserves the individual clip boundaries, not merely total duration.
 payload.timingMode="authoritative";
 payload.durationIsExplicit=true;
 const m=input.mix||{};
 if(![m.music,m.ducked,m.voice,m.fade].every(Number.isFinite)||m.music<0||m.music>1||m.ducked<0||m.ducked>m.music||
    m.voice<0||m.voice>1.25||!Number.isInteger(m.fade)||m.fade<0||m.fade>90||typeof m.ducking!=="boolean"||
    (input.background_music&&m.music<=0)||(input.voiceover&&m.voice<=0))fail("invalid corrective mix");
 const seconds=original.durationInFrames/original.fps;
 const evidence={sources:[],voiceover:null,music:null};
 if(input.voiceover){
   const c=one(await read(env,"content_items?id=eq."+row.content_item_id+"&select=id,content_profile_id,voiceover_status,extras&limit=2"),"canonical narration");
   const e=c.extras||{},id=e.Voiceover_Google_Drive_File_ID,duration=Number(e.Voiceover_Duration_Seconds);
   let url;try{url=new URL(e.Voiceover_URL);}catch{}
   if(c.id!==row.content_item_id||c.content_profile_id!==row.content_profile_id||c.voiceover_status!=="Generated"||
      e.Voiceover_Normalization_Status!=="Normalized"||!DRIVE.test(id||"")||!safeMedia(e.Voiceover_URL)||
      url?.searchParams.get("id")!==id||!Number.isFinite(duration)||duration<=0||duration>seconds)
     fail("normalized narration does not match current content");
   payload.voiceover={url:driveUrl(id),volume:m.voice};payload.voiceoverUrl=driveUrl(id);
   evidence.voiceover={content_id:c.id,drive_id:id,duration_seconds:duration,normalization:"Normalized"};
 }else{delete payload.voiceover;delete payload.voiceoverUrl;}
 if(input.background_music){
   if(!DBID.test(input.music_asset_id||""))fail("explicit catalog music required");
   const a=one(await read(env,"media_assets?id=eq."+input.music_asset_id+"&select=*&limit=2"),"music asset");
   const probe=a.metadata?.music_duration_probe_v1;
   if(a.id!==input.music_asset_id||!catalogAsset(a,"Music",profile)||!sha.test(probe?.sha256||"")||
      probe.drive_file_id!==a.google_drive_file_id||Number(probe.duration_seconds)<seconds)
     fail("music requires active rights, profile and full-duration byte evidence");
   payload.music={url:driveUrl(a.google_drive_file_id),volume:m.music,startFromSeconds:0,duckingEnabled:m.ducking,
     duckingMultiplier:m.ducking?m.ducked/m.music:0,duckFadeFrames:m.fade};
   evidence.music={asset_id:a.id,drive_id:a.google_drive_file_id,sha256:probe.sha256,rights:a.metadata.rights_status};
 }else{payload.music={url:"",volume:0,startFromSeconds:0};}
 // Restore a raw master ONLY when its exact selected asset has canonical
 // lineage. The replacement is not a new photo or a new scene. The retained
 // brand overlay must subsequently pass visual QA on the actual encoded bytes.
 const restore=input.restore_original_clip_ids??[];
 if(!Array.isArray(restore)||restore.length>original.clips.length||new Set(restore).size!==restore.length||
    restore.some(id=>!original.clips.some(c=>c.id===id)))fail("unknown or duplicate source correction");
 for(const id of restore){
   const c=payload.clips.find(c=>c.id===id);
   const a=one(await read(env,"media_assets?airtable_record_id=eq."+c.mediaAssetRecordId+"&select=*&limit=2"),"original selected photo");
   const master=a.metadata?.source_master_drive_id||
     /(?:^|\n)\[watermarked:[^\n]+\] Source master Drive ID: ([A-Za-z0-9_-]{10,200})(?:\s|$)/.exec(a.metadata?.asset_description||"")?.[1];
   if(a.airtable_record_id!==c.mediaAssetRecordId||!catalogAsset(a,"Raw Photo",profile)||
      a.metadata?.rights_status!=="Owned"||a.metadata?.content_profile_airtable_id!==profile||
      !DRIVE.test(master||"")||master===c.googleDriveFileId||master===a.google_drive_file_id||
      !payload.watermarkRequired||!safeMedia(payload.watermarkUrl))
     fail("owned original master lineage or brand overlay unavailable");
   evidence.sources.push({clip_id:id,asset_id:a.id,asset_record_id:a.airtable_record_id,previous_drive_id:c.googleDriveFileId,master_drive_id:master});
   c.src=c.url=driveUrl(master);c.googleDriveFileId=master;
 }
 payload.filename=row.output_filename.slice(0,-4).slice(0,120)+"-correction-"+revisionId+".mp4";
 const mix={music:m.music,ducked:m.ducked,voice:m.voice,ducking:m.ducking,fade:m.fade};
 return {revision_id:revisionId,output_record_id:row.airtable_record_id,expected_job_id:row.remotion_job_id,
   reason:input.reason.trim(),actor,profile,mix,payload,evidence,required_audio:{music:input.background_music,voiceover:input.voiceover},
   fresh_human_review_required:true,publication_authorized:false};
}
export async function acceptCorrectiveRemix(env,{row,plan},rest=supabaseRest){
 if(!correctiveRemixReleaseEnabled(row))fail("Corrective Remix awaits protected SQL, Runner and QA release");
 const result=await rest(env,"rpc/studio_2593_accept_corrective_remix",{method:"POST",headers:{Prefer:"return=representation"},
   body:{p_expected:row,p_revision:plan.revision_id,p_actor:plan.actor,p_plan:plan}});
 if(result?.accepted!==true||result.revision_id!==plan.revision_id||result.output_record_id!==row.airtable_record_id)
   fail("Corrective revision acceptance unconfirmed; refresh before retry");
 return result;
}
