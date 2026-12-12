// #4324: one explicit output, no parent or shared-sibling mutation.
import {supabaseRest, airtableShapedOutputFromSupabase} from "./supabase-pipeline-reads.mjs";
// Owner-authorized, CI-verified release. Never allocate a Cloudflare binding.
// Existing explicit off or malformed override fails closed.
export const SCOPED_MIX_4324_RELEASE_ENABLED = true;
export function scopedMixEnabled(env={}) {
 return SCOPED_MIX_4324_RELEASE_ENABLED && (env.STUDIO_SCOPED_MIX_4324_ENABLED===undefined || env.STUDIO_SCOPED_MIX_4324_ENABLED==="true");
}
const KEY="Studio_Scoped_Mix_4324";
const ID=/^rec[A-Za-z0-9]{14}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const object=x=>x&&typeof x==="object"&&!Array.isArray(x);
const json=x=>{try{return object(x)?x:JSON.parse(x||"null");}catch{return null;}};
// JSONB key order is not an identity. Compare structural content.
const stable=x=>Array.isArray(x)?x.map(stable):object(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
const same=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
function conflict(reason){const e=Error(reason);e.status=409;return e;}
function single(rows){if(!Array.isArray(rows)||rows.length!==1)throw conflict("Exact canonical output unavailable");return rows[0];}
export function scopedMixMarker(record){return json(record?.fields?.[KEY]);}
export function scopedMixPending(record){const m=scopedMixMarker(record);return Boolean(m&&m.state!=="completed");}
export function scopedMixHandoff(record){
 const m=scopedMixMarker(record);if(!m||m.state==="completed")return null;
 const failed=m.state==="needs_attention";
 const rendered=record.fields?.Render_Status==="Rendered";
 const attached=m.state==="attached";
 return {overall_status:failed?"error":"active",handoff_state:failed?"render_failed":"rendering",completed:false,
   message:failed?"Scoped mix needs attention; publication remains held.":"Selected-output revision is persisted. Becky will reconcile the exact render; Quality Agent must verify it before review.",
   scoped_mix_revision_id:m.revision_id,stages:[
    {key:"saved",label:"Selected output saved",status:"complete",detail:"Only this platform output is being changed."},
    {key:"rendering",label:"Independent render",status:failed?"error":rendered?"complete":"active",detail:attached?"Exact renderer job attached.":"Waiting for the governed render queue."},
    {key:"final_upload",label:"Final upload",status:rendered?"complete":"pending",detail:rendered?"R5 completed the media write.":"Waiting for R5."},
    {key:"quality",label:"Quality Agent",status:failed?"error":rendered?"active":"pending",detail:"Fresh media and requested mix must pass before human review."}
   ]};
}
export async function loadScopedMixOutput(env,id,authorize,rest=supabaseRest){
 if(!ID.test(id))throw conflict("Exact output ID required");
 const row=single(await rest(env,"platform_outputs?airtable_record_id=eq."+encodeURIComponent(id)+"&select=*&limit=2"));
 if(row.airtable_record_id!==id||!row.content_item_id)throw conflict("Output ownership unavailable");
 const c=single(await rest(env,"content_items?id=eq."+row.content_item_id+"&select=id,content_profile_id&limit=2"));
 if(!c.content_profile_id||(row.content_profile_id&&row.content_profile_id!==c.content_profile_id))throw conflict("Output profile ownership changed");
 const profile=single(await rest(env,"content_profiles?id=eq."+c.content_profile_id+"&select=id,airtable_record_id&limit=2"));
 if(!ID.test(profile.airtable_record_id||"")||profile.id!==c.content_profile_id)throw conflict("Profile identity unavailable");
 await authorize(profile.airtable_record_id);
 return row;
}
export function scopedMixInput(fields){
 const mix={music:fields.Music_Volume,ducked:fields.Music_Ducked_Volume,voice:fields.Voiceover_Render_Volume,
  ducking:fields.Music_Ducking_Enabled,fade:fields.Music_Duck_Fade_Frames};
 if(![mix.music,mix.ducked,mix.voice,mix.fade].every(Number.isFinite)||mix.music<0||mix.music>1||mix.ducked<0||mix.ducked>1||
   mix.voice<0||mix.voice>1.25||!Number.isInteger(mix.fade)||mix.fade<0||mix.fade>90||
   typeof mix.ducking!=="boolean"||(mix.ducking&&mix.ducked>mix.music))throw conflict("Invalid mix");
 return mix;
}
export async function acceptScopedMix(env,{row,revisionId,actor,mix},rest=supabaseRest){
 if(!UUID.test(revisionId||"")||!actor)throw conflict("Exact scoped revision identity required");
 const result=await rest(env,"rpc/studio_4324_accept_scoped_mix",{method:"POST",headers:{Prefer:"return=representation"},
   body:{p_expected:row,p_revision:revisionId,p_actor:actor,p_mix:mix}});
 if(result?.accepted===false)throw conflict(result.reason||"Output changed; refresh before submitting");
 if(result?.accepted!==true||result.revision_id!==revisionId||result.output_record_id!==row.airtable_record_id)throw Error("Scoped mix acknowledgement unconfirmed; refresh this output before attempting another request.");
 return result;
}
export async function scopedMixReceipt(env,id,revisionId,actor,authorize,rest=supabaseRest){
 if(!UUID.test(revisionId||"")||!actor)throw conflict("Exact scoped revision identity required");
 await loadScopedMixOutput(env,id,authorize,rest);
 const rows=await rest(env,"factory_scoped_mix_4324?revision_id=eq."+revisionId+"&output_record_id=eq."+id+"&actor=eq."+encodeURIComponent(actor)+"&select=revision_id,output_record_id,state,accepted_at&limit=2");
 if(!Array.isArray(rows))throw Error("Scoped receipt unavailable");
 return rows.length?single(rows):null;
}
export function scopedMixQuality(row,receipt){
 // Corrective historical revisions require separate independent creative
 // acceptance; the technical-only legacy completion may not release them.
 if(receipt.mix?.corrective)return false;
 const bag=row.error_messages||{},marker=json(bag[KEY]),proof=json(bag.Studio_Media_Contract_Receipt_JSON);
 const props=row.remotion_props||json(row.remotion_props_text);
 if(!marker||marker.revision_id!==receipt.revision_id||receipt.state!=="attached"||
   !receipt.job_id||row.remotion_job_id!==receipt.job_id||marker.job_id!==receipt.job_id||
   row.render_status!=="Rendered"||row.output_status!=="Ready for Review"||
   row.do_not_publish!==true||row.publish_hold_source!=="factory-scoped-mix-4324"||row.publish_status!=="Not Ready"||row.auto_publish_enabled===true||
   !row.final_file_url||row.final_file_url===receipt.previous_final||!row.studio_preview_url||row.studio_preview_url===receipt.previous_preview||
   !proof||proof.version!==1||proof.job_id!==receipt.job_id||!proof.drive_file_id||!row.final_file_url.includes("/"+proof.drive_file_id+"/")||
   proof.preview_url!==row.studio_preview_url||!/^[a-f0-9]{64}$/.test(proof.sha256||"")||!proof.encoded||!proof.contract||
   !Number.isFinite(Date.parse(bag.Studio_Preview_Updated_At))||Date.parse(bag.Studio_Preview_Updated_At)<Date.parse(receipt.accepted_at)||
   !props||props.filename!==row.output_filename)return false;
 const terminal=proof.renderer_terminal_proof, preview=proof.r2_preview_proof;
 if(!terminal||terminal.ok!==true||terminal.schema!=="studio.selected-photo-terminal.1"||
   terminal.claim_id!==receipt.revision_id||terminal.job_id!==receipt.job_id||terminal.status!=="completed"||
   terminal.artifact?.sha256!==proof.sha256||terminal.artifact?.size_bytes!==proof.size_bytes||
   !Number.isSafeInteger(proof.size_bytes)||proof.size_bytes<=1000||
   !preview||preview.schema!=="studio.r2-render-preview.1"||preview.key!==bag.Studio_Preview_R2_Key||
   preview.sha256!==proof.sha256||preview.size_bytes!==proof.size_bytes||
   !String(preview.key||"").endsWith("/jobs/"+receipt.job_id+".mp4")||
   receipt.job_id===receipt.previous_job)return false;
 if(receipt.source_snapshot){
   const source=receipt.source_snapshot, reservation=receipt.artifact_reservation;
   if(!same(marker.source_identity,source.identity)||!same(row.selected_assets?.selected_photo_render_identity,source.identity)
     ||!same(props.selected_photo_render_identity,source.identity)
     ||!same(proof.contract.input_source_hashes,source.proof?.contract?.input_source_hashes)
     ||!reservation||reservation.job_id!==receipt.job_id||reservation.filename!==row.output_filename
     ||reservation.drive_id!==proof.drive_file_id||reservation.sha256!==proof.sha256||reservation.size_bytes!==proof.size_bytes
     ||bag.Studio_Selected_Photo_Render_Claim||bag.Studio_Selected_Photo_R5_Artifact_Reservation)return false;
 }
 const m=receipt.mix;const near=(a,b)=>typeof a==="number"&&Math.abs(a-b)<0.0001;
 const musicRequired=proof.contract.required_audio?.music===true,voiceRequired=proof.contract.required_audio?.voiceover===true;
 if(typeof proof.contract.required_audio?.music!=="boolean"||typeof proof.contract.required_audio?.voiceover!=="boolean"||
    musicRequired!==(row.studio_effective_background_music_mode==="Yes")||voiceRequired!==(row.studio_effective_voiceover_mode==="Yes")||
    !same(props,receipt.payload))return false;
 if(musicRequired&&(!near(props.music?.volume,m.music)||props.music?.duckingEnabled!==m.ducking||
   !near(props.music?.duckingMultiplier,m.ducking&&m.music>0?m.ducked/m.music:0)||!near(props.music?.duckFadeFrames,m.fade)))return false;
 if(voiceRequired&&(props.sceneVoiceoverAuthority===true||!near(props.voiceover?.volume,m.voice)))return false;
 if(!musicRequired&&!voiceRequired)return false;
 const frames=proof.contract.frames,fps=proof.contract.fps,encoded=proof.encoded;
 return Number.isFinite(fps)&&fps>0&&frames===row.render_total_frames&&
   Math.abs(encoded.duration_seconds-frames/fps)<=Math.max(1/fps,0.035)+0.005&&
   (encoded.encoded_frames==null||encoded.encoded_frames===frames)&&encoded.width===proof.contract.width&&encoded.height===proof.contract.height&&
   encoded.audio_streams===1&&Number.isFinite(encoded.peak_db)&&Number.isFinite(encoded.mean_db)&&encoded.peak_db>-35&&encoded.mean_db>-50;
}
// Read-only reconciliation plus guarded completion. R4/R5 own actual render
// admission/harvest. No Worker-side speculative provider retry.
export async function reconcileScopedMixes(env,rest=supabaseRest){
 const receipts=await rest(env,"factory_scoped_mix_4324?state=in.(accepted,claimed,attached)&select=*&order=last_checked_at.asc.nullsfirst,accepted_at.asc&limit=3");
 if(!Array.isArray(receipts))throw Error("Scoped mix recovery inventory unavailable");
 const results=[];
 for(const receipt of receipts){
  try{
   const row=single(await rest(env,"platform_outputs?id=eq."+receipt.output_id+"&select=*&limit=2"));
   const marker=json(row.error_messages?.[KEY]);
   if(receipt.mix?.corrective&&marker?.revision_id===receipt.revision_id&&
      receipt.state==="attached"&&row.render_status==="Rendered"&&row.remotion_job_id===receipt.job_id){
     if(receipt.corrective_technical_qa&&receipt.corrective_creative_qa){
       const result=await rest(env,"rpc/studio_2593_complete_corrective_qa",{method:"POST",headers:{Prefer:"return=representation"},
         body:{p_revision:receipt.revision_id,p_expected:row}});
       results.push({revision_id:receipt.revision_id,action:"complete_independent_corrective_qa",result});
     }else results.push({revision_id:receipt.revision_id,action:receipt.corrective_technical_qa?"awaiting_independent_creative_qa":"awaiting_signed_technical_qa"});
     continue;
   }
   const quality=scopedMixQuality(row,receipt);
   const terminal=["Failed","Blocked","Error"].includes(row.render_status);
   const overdue=Date.now()-Date.parse(receipt.accepted_at)>2*60*60*1000;
   const active=receipt.state==="attached"&&row.render_status==="Rendering"&&row.remotion_job_id===receipt.job_id;
   const action=quality?"complete":terminal||(overdue&&!active)||(overdue&&active&&Date.now()-Date.parse(receipt.accepted_at)>6*60*60*1000)||marker?.revision_id!==receipt.revision_id?"attention":"observe";
   const result=await rest(env,"rpc/studio_4324_reconcile_scoped_mix",{method:"POST",headers:{Prefer:"return=representation"},
    body:{p_revision:receipt.revision_id,p_expected:row,p_action:action}});
   results.push({revision_id:receipt.revision_id,action,result});
  }catch(error){results.push({revision_id:receipt.revision_id,error:String(error?.message||error).slice(0,200)});}
 }
 return results;
}
