// #4403: independent technical QA for each settled ordinary render claim.
// No creative/rights/branding approval, scheduling, publication or recovery writes.
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const job=v=>typeof v==="string"&&/^job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}$/.test(v);
const sha=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
function obj(v){try{if(typeof v==="string")v=JSON.parse(v);}catch{return null;}return v&&typeof v==="object"&&!Array.isArray(v)?v:null;}
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const same=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
const bytesMax=32*1024*1024;
export async function inspectSettledRenderClaim(c,o,readPreview){
  if(!uuid(c?.claim_id)||!uuid(c?.output_id)||!job(c?.job_id)||c.state!=="settled"||o?.id!==c.output_id)
    throw Error("render_qa_identity_unverified");
  const base={schema:"studio.render-qa.1",claim_id:c.claim_id,output_id:c.output_id,job_id:c.job_id,
    publishing_authorized:false,creative_approval:false,preview_bytes_verified:false};
  const result=(status,reason,extra={})=>({...base,status,reason,...extra});
  const fail=reason=>result("needs_review",reason);
  const bag=obj(o.error_messages),m=obj(bag?.Studio_R4_Render_Claim_4403),t=obj(c.terminal_proof);
  if(!bag||!m||!m.claim_id||!o.remotion_job_id)
    return fail("terminal_receipt_conflict");
  if(m.claim_id!==c.claim_id||o.remotion_job_id!==c.job_id)
    return result("superseded","output_revision_changed");
  if(m.state!=="settled"||m.job_id!==c.job_id||m.status_url!==c.status_url||bag.Remotion_Status_URL!==c.status_url||
     bag.Render_Server_URL!==c.render_url||t?.ok!==true||t.schema!=="studio.selected-photo-terminal.1"||
     t.claim_id!==c.claim_id||t.job_id!==c.job_id||t.filename!==c.render_url?.split("/").at(-1))
    return fail("terminal_receipt_conflict");
  if(t.status==="failed")return o.render_status==="Failed"&&t.artifact===null
    ?result("failure_observed",t.recovery_class==="memory_exhausted"?"renderer_memory_exhausted":"renderer_terminal_failed"):fail("output_state_changed");
  if(t.status!=="completed"||o.render_status!=="Rendered")return fail("output_state_changed");
  const a=obj(t.artifact),p=obj(bag.Studio_Media_Contract_Receipt_JSON),r=obj(c.artifact_reservation);
  if(!a||!sha(a.sha256)||!Number.isSafeInteger(a.size_bytes)||a.size_bytes<=1000||!r||
    r.sha256!==a.sha256||r.size_bytes!==a.size_bytes||r.drive_id!==bag.Final_File_ID||
    o.final_file_url!=="https://drive.google.com/file/d/"+r.drive_id+"/view")
    return fail("canonical_artifact_conflict");
  const key="studio/previews/"+o.airtable_record_id+"/jobs/"+c.job_id+".mp4";
  if(!/^rec[A-Za-z0-9]{14}$/.test(o.airtable_record_id||"")||bag.Studio_Preview_R2_Key!==key||
      o.studio_preview_url!=="https://media.chicagoshining.com/"+key)
    return fail("canonical_artifact_conflict");
  const k=p?.contract,e=p?.encoded,r2=p?.r2_preview_proof,props=obj(o.remotion_props);
  if(p?.version!==1||p.job_id!==c.job_id||p.sha256!==a.sha256||p.size_bytes!==a.size_bytes||
    p.drive_file_id!==r.drive_id||p.preview_url!==o.studio_preview_url||
    !same(p.renderer_terminal_proof,t)||r2?.schema!=="studio.r2-render-preview.1"||
    r2.key!==key||r2.sha256!==a.sha256||r2.size_bytes!==a.size_bytes||
    !props||!Number.isSafeInteger(k?.frames)||k.frames<1||k.frames!==Number(o.render_total_frames)||
    k.frames!==props.durationInFrames||!Number.isFinite(k.fps)||k.fps<=0||k.fps!==props.fps||
    k.seconds!==k.frames/k.fps||!Number.isInteger(k.width)||k.width<=0||!Number.isInteger(k.height)||k.height<=0||
    k.width!==props.width||k.height!==props.height||e?.width!==k.width||e?.height!==k.height||
    !Number.isFinite(e.duration_seconds)||Math.abs(e.duration_seconds-k.seconds)>Math.max(1/k.fps,.035)+.005||
    (e.encoded_frames!=null&&e.encoded_frames!==k.frames)||
    typeof k.required_audio?.voiceover!=="boolean"||typeof k.required_audio?.music!=="boolean")
      return fail("encoded_receipt_conflict");
  if((k.required_audio.voiceover||k.required_audio.music)&&
    (e.audio_streams!==1||!Number.isFinite(e.peak_db)||e.peak_db<=-35||!Number.isFinite(e.mean_db)||e.mean_db<=-50))
      return fail("encoded_receipt_conflict");
  for(const name of ["voiceover","music"]){
    if(!k.required_audio[name])continue;
    const source=k.input_source_hashes?.[name];
    if(name==="voiceover"&&props.sceneVoiceoverAuthority===true&&source==="scene_voiceover_authority")continue;
    const url=String(props[name]?.url||(name==="voiceover"?props.voiceoverUrl:"")||"").trim();
    if(!url||props[name]?.enabled===false||!(Number(props[name]?.volume)>0))return fail("encoded_receipt_conflict");
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(url))),b=>b.toString(16).padStart(2,"0")).join("");
    if(source!==digest)return fail("encoded_receipt_conflict");
  }
  if(a.size_bytes>bytesMax)return fail("preview_over_budget");
  if(typeof readPreview!=="function")return fail("preview_verification_unavailable");
  try{
    const bytes=await readPreview(key,a.size_bytes);
    if(!(bytes instanceof ArrayBuffer)||bytes.byteLength!==a.size_bytes)return fail("preview_verification_unavailable");
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
    if(digest!==a.sha256)return fail("preview_bytes_conflict");
    return result("technical_verified","independent_preview_sha256_match",{sha256:digest,size_bytes:a.size_bytes,preview_key:key,preview_bytes_verified:true});
  }catch{return fail("preview_verification_unavailable");}
}
// Oldest uninspected settled identity, one per existing scheduled QA tick.
// Persist outcome even if incomplete; explicit deeper QA is still required.
// Alternate five-minute QA opportunities using scheduled UTC time, not
// mutable process-local state. An empty preferred lane borrows the other.
export function sharedRenderQaPreferred(scheduledMs){
  return Number.isFinite(scheduledMs)&&Math.floor(scheduledMs/300000)%2===1;
}
// Recovery is an extension of the same existing one-claim QA slot.
const RECOVERY_HOLD="Recovery fanout requires separate safety verification before publishing.";
export async function releaseVerifiedRecoveryReview({read,write,row,receipt,claimId,healthy=()=>true,fetcher=fetch}={}){
  if(!healthy()||row?.do_not_publish!==true||row.publish_hold_source!=="pipeline"||
    row.publish_hold_reason!==RECOVERY_HOLD||row.publish_hold_actor!=="system"||
    receipt?.status!=="technical_verified"||receipt.preview_bytes_verified!==true||
    row.output_status!=="Ready for Review"||row.publish_status!=="Not Ready"||
    row.auto_publish_enabled!==false||row.production_approved_at||row.studio_scheduled_at||
    row.youtube_scheduled_publish_at||row.published_at||row.platform_post_url||
    !/^https:\/\/media\.chicagoshining\.com\//.test(row.thumbnail_url||"")||
    !String(row.output_caption||"").trim())return {status:"not_eligible"};
  // Existing independent claim QA already hashed the full MP4. Check the
  // review cover separately; a network failure never clears a hold.
  let response;
  try{
    response=await fetcher(row.thumbnail_url,{method:"GET",redirect:"manual",headers:{Range:"bytes=0-31"},
      signal:AbortSignal.timeout(7000)});
    const mime=String(response.headers.get("Content-Type")||"");
    await response.body?.cancel();
    if(!response.ok||response.redirected||!mime.toLowerCase().startsWith("image/"))return {status:"cover_unverified"};
  }catch{return {status:"cover_unverified"};}
  if(!healthy())return {status:"deferred"};
  try{
    const result=await write("rpc/studio_3094_release_verified_review",{p_output_id:row.id,p_claim_id:claimId,p_expected_output:row,p_qa:receipt});
    if(result?.accepted!==true||result.output_id!==row.id)return {status:"retained",reason:result?.reason||"release_unconfirmed"};
    const rows=await read("platform_outputs?id=eq."+row.id+"&select=id,do_not_publish,publish_hold_release_actor,publish_hold_released_at,error_messages&limit=2");
    if(!Array.isArray(rows)||rows.length!==1||rows[0].id!==row.id||rows[0].do_not_publish!==false||
       rows[0].publish_hold_release_actor!=="quality-agent-3094"||!rows[0].publish_hold_released_at||
       rows[0].error_messages?.SM_3094_Verified_Review_Release?.claim_id!==claimId)
      return {status:"readback_unconfirmed"};
    return {status:"released_for_review",publishing_authorized:false};
  }catch{return {status:"release_unconfirmed"};}
}
async function inspectOrdinaryCandidate({c,read,write,readPreview,healthy,recovery,mode="new"}){
    if(!uuid(c?.output_id)||!healthy())return {status:"deferred",reason:"identity_or_governance"};
    const outputs=await read("platform_outputs?id=eq."+c.output_id+"&select=*&limit=2");
    if(!Array.isArray(outputs)||outputs.length!==1)throw Error("qa_output_unverified");
    const receipt=await inspectSettledRenderClaim(c,outputs[0],readPreview);
    if(!healthy())return {status:"deferred",reason:"governed_pause"};
    let saved;
    if(mode==="verified"){
      if(!same(c.qa_receipt,receipt))return {status:"unverified",reason:"qa_current_revision_changed"};
      saved={accepted:true,receipt};
    }else if(mode==="retry"){
      saved=await write("rpc/studio_3094_retry_qa",{p_kind:"ordinary",p_output_id:c.output_id,p_claim_id:c.claim_id,
        p_expected_output:outputs[0],p_expected_qa:c.qa_receipt,p_expected_checked_at:c.qa_checked_at,
        p_expected_terminal:c.terminal_proof,p_receipt:receipt});
    }else{
      saved=await write("rpc/studio_4403_record_render_qa",{p_claim_id:c.claim_id,p_expected_output:outputs[0],
        p_expected_terminal:c.terminal_proof,p_receipt:receipt});
    }
    if(saved?.accepted!==true||!same(saved.receipt,receipt))return {status:"unverified",reason:"qa_cas_unconfirmed"};
    const release=recovery?.enabled===true&&receipt.status==="technical_verified"
      ?await releaseVerifiedRecoveryReview({read,write,row:outputs[0],receipt,claimId:c.claim_id,healthy,fetcher:recovery.fetcher}):null;
    return {status:receipt.status,reason:receipt.reason,claim_id:c.claim_id,job_id:c.job_id,
      output_id:c.output_id,preview_bytes_verified:receipt.preview_bytes_verified,publishing_authorized:false,
      ...(release?{review_release:release}:{})};
}
export async function inspectNextSettledRender({read,write,readPreview,healthy=()=>true,preferShared=false,recovery=null}={}){
  if(!healthy())return {status:"deferred",reason:"governed_pause"};
  try{
    if(recovery?.enabled===true&&["retry","verified"].includes(recovery.mode)){
      // Candidate lookup is read-only and bounded. Missing migration or no
      // candidate leaves ordinary QA functioning; never fabricate a receipt.
      const route=recovery.mode==="retry"?"rpc/studio_3094_qa_retry_candidate":"rpc/studio_3094_verified_review_candidate";
      let candidate=null,shared=preferShared;
      try{
        candidate=await write(route,{p_shared:shared});
        if(!candidate){shared=!shared;candidate=await write(route,{p_shared:shared});}
      }catch{}
      if(candidate&&(shared?uuid(candidate.target_id):uuid(candidate.output_id))){
        if(shared)return await inspectNextSharedRender({read,write,readPreview,healthy,recovery,candidate,mode:recovery.mode});
        return await inspectOrdinaryCandidate({c:candidate,read,write,readPreview,healthy,recovery,mode:recovery.mode});
      }
    }
    if(preferShared){
      const shared=await inspectNextSharedRender({read,write,readPreview,healthy,recovery});
      if(shared.status!=="no_pending_claim")return shared;
    }
    const claims=await read("studio_render_claims_4403?state=eq.settled&qa_checked_at=is.null&select=claim_id,output_id,job_id,state,status_url,render_url,terminal_proof,artifact_reservation&order=settled_at.asc,claim_id.asc&limit=1");
    if(!Array.isArray(claims)||claims.length>1)throw Error("qa_inventory_unverified");
    if(!claims.length)return preferShared?{status:"no_pending_claim"}:inspectNextSharedRender({read,write,readPreview,healthy,recovery});
    return await inspectOrdinaryCandidate({c:claims[0],read,write,readPreview,healthy,recovery});
  }catch{return {status:"unverified",reason:"qa_inspection_unavailable"};}
}

// Mirrors the SQL immutable-source projection. Missing typed fields and bag
// fields are equivalent to JSON null, exactly as jsonb_object_agg emits.
function sharedSourceProjection(row){
 const typed=["id","content_item_id","content_profile_id","platform","studio_output_type","platform_output_type","aspect_ratio","output_filename",
 "render_clip_list","render_clip_list_text","creative_render_manifest","creative_render_manifest_text","render_total_frames","selected_assets",
 "voiceover_url","music_url","voiceover_render_volume","music_volume","music_ducked_volume","music_ducking_enabled","music_duck_fade_frames",
 "video_duration_seconds_override","studio_effective_voiceover_mode","studio_effective_background_music_mode","asset_set_revision","thumbnail_url"];
 const bag=["Composition_ID","Studio_Story_Voiceover_Receipt_JSON","Studio_Scoped_Mix_4324","Studio_Creative_Revision","Studio_Render_Package_Revision",
 "Render_Clip_List_JSON","Creative_Render_Manifest_JSON","Render_Total_Frames","Voiceover_URL","Music_URL","Voiceover_Render_Volume","Music_Volume",
 "Music_Ducked_Volume","Music_Ducking_Enabled","Music_Duck_Fade_Frames","Studio_Effective_Voiceover_Mode","Studio_Effective_Background_Music_Mode",
 "Studio_Selected_Photo_Render_Claim","Studio_Render_Review_Hold_ID","Studio_Creative_Settings_JSON","Studio_Review_Hold_ID","Studio_Review_Hold_Owner",
 "Studio_Render_Review_Hold_Owner","Studio_Render_Review_Session_ID","Studio_Render_Review_Hold_Active","Timing_Timeline_JSON","Voiceover_Volume",
 "Video_Duration_Seconds_Override","Output_Notes","Studio_Output_Directives_JSON","Studio_Visual_Integrity_Receipt_JSON"];
 return {typed:Object.fromEntries(typed.map(k=>[k,row?.[k]??null])),bag:Object.fromEntries(bag.map(k=>[k,row?.error_messages?.[k]??null]))};
}

// Recipient QA uses the same immutable source proof and independently reads
// the exact shared bytes. Never call R4, R5, approval or publish from QA.
export async function inspectNextSharedRender({read,write,readPreview,healthy=()=>true,recovery=null,candidate=null,mode="new"}={}){
  if(!healthy())return {status:"deferred",reason:"governed_pause"};
  try{
    const pending=candidate?[candidate]:await read("studio_shared_render_qa_4403?qa_checked_at=is.null&select=*&order=created_at.asc,target_id.asc&limit=1");
    if(!Array.isArray(pending)||pending.length>1)throw Error("shared_qa_inventory_unverified");
    if(!pending.length)return {status:"no_pending_claim"};
    const q=pending[0];
    if(!uuid(q.target_id)||!uuid(q.source_claim_id)||!uuid(q.source_id)||!healthy())throw Error("shared_qa_identity_unverified");
    const cs=await read("studio_render_claims_4403?claim_id=eq."+q.source_claim_id+"&select=*&limit=2");
    const ds=await read("platform_outputs?id=eq."+q.target_id+"&select=*&limit=2");
    if(!Array.isArray(cs)||cs.length!==1||!Array.isArray(ds)||ds.length!==1)throw Error("shared_qa_read_unverified");
    const c=cs[0],d=ds[0],old=q.target_snapshot;
    if(c.claim_id!==q.source_claim_id||c.output_id!==q.source_id||!job(c.job_id)||d.id!==q.target_id||old?.id!==d.id)throw Error("shared_qa_identity_unverified");
    const b=obj(d.error_messages),ob=obj(old.error_messages),m=obj(b?.Studio_Shared_Render_Receipt_4403),a=obj(c.terminal_proof?.artifact);
    const base={schema:"studio.shared-render-qa.1",target_id:d.id,source_claim_id:c.claim_id,source_output_id:c.output_id,
      source_job_id:c.job_id,publishing_authorized:false,creative_approval:false,preview_bytes_verified:false};
    let receipt={...base,status:"needs_review",reason:"shared_target_changed"};
    // The SQL receipt CAS additionally compares every creative source field.
    if(m&&same(m,ob?.Studio_Shared_Render_Receipt_4403)&&m.source_claim_id===c.claim_id&&m.source_output_id===c.output_id&&
       m.source_job_id===c.job_id&&d.render_status==="Rendered"&&d.final_file_url===old.final_file_url&&
       d.studio_preview_url===old.studio_preview_url&&same(b.Studio_Media_Contract_Receipt_JSON,ob.Studio_Media_Contract_Receipt_JSON)&&
       b.Studio_Preview_R2_Key===m.preview_key&&same(sharedSourceProjection(d),sharedSourceProjection(old))){
      const p=obj(b.Studio_Media_Contract_Receipt_JSON);
      receipt.reason="shared_source_unverified";
      // The source's independent encoded contract must also be verified.
      // A pending source is not a failed recipient; wait for the ordinary lane.
      if(!c.qa_checked_at)return {status:"deferred",reason:"shared_source_qa_pending"};
      if(c.qa_receipt?.status==="technical_verified"&&c.qa_receipt?.preview_bytes_verified===true&&
         c.qa_receipt?.sha256===a?.sha256&&c.qa_receipt?.job_id===c.job_id&&
         c.state==="settled"&&c.terminal_proof?.status==="completed"&&sha(a?.sha256)&&a.sha256===m.sha256&&
         Number.isSafeInteger(a.size_bytes)&&a.size_bytes>1000&&p?.sha256===a.sha256&&p.size_bytes===a.size_bytes&&
         same(p.renderer_terminal_proof,c.terminal_proof)&&p.job_id===c.job_id&&
         p.r2_preview_proof?.key===m.preview_key&&p.preview_url===d.studio_preview_url&&
         d.studio_preview_url==="https://media.chicagoshining.com/"+m.preview_key&&
         /^studio\/previews\/rec[A-Za-z0-9]{14}\/jobs\/job-[A-Za-z0-9-]+\.mp4$/.test(m.preview_key||"")&&
         m.preview_key.endsWith("/"+c.job_id+".mp4")){
        receipt.reason=a.size_bytes>bytesMax?"shared_preview_over_budget":"shared_preview_unverified";
        if(a.size_bytes<=bytesMax&&typeof readPreview==="function"){
          try{
            const bytes=await readPreview(m.preview_key,a.size_bytes);
            if(bytes instanceof ArrayBuffer&&bytes.byteLength===a.size_bytes){
              const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
              receipt=digest===a.sha256?{...base,status:"technical_verified",reason:"independent_shared_preview_sha256_match",
                sha256:digest,size_bytes:a.size_bytes,preview_key:m.preview_key,preview_bytes_verified:true}
                :{...base,status:"needs_review",reason:"shared_preview_bytes_conflict"};
            }
          }catch{}
        }
      }
    }
    if(!healthy())return {status:"deferred",reason:"governed_pause"};
    let saved;
    if(mode==="verified"){
      if(!same(q.qa_receipt,receipt))return {status:"unverified",reason:"qa_current_revision_changed"};
      saved={accepted:true,receipt};
    }else if(mode==="retry"){
      saved=await write("rpc/studio_3094_retry_qa",{p_kind:"shared",p_output_id:d.id,p_claim_id:c.claim_id,
        p_expected_output:d,p_expected_qa:q.qa_receipt,p_expected_checked_at:q.qa_checked_at,
        p_expected_terminal:c.terminal_proof,p_receipt:receipt});
    }else saved=await write("rpc/studio_4403_record_shared_qa",{p_target_id:d.id,p_source_claim_id:c.claim_id,p_expected_target:d,p_receipt:receipt});
    if(saved?.accepted!==true||!same(saved.receipt,receipt))return {status:"unverified",reason:"shared_qa_cas_unconfirmed"};
    const release=recovery?.enabled===true&&receipt.status==="technical_verified"
      ?await releaseVerifiedRecoveryReview({read,write,row:d,receipt,claimId:c.claim_id,healthy,fetcher:recovery.fetcher}):null;
    return {status:receipt.status,reason:receipt.reason,output_id:d.id,claim_id:c.claim_id,job_id:c.job_id,
      preview_bytes_verified:receipt.preview_bytes_verified,publishing_authorized:false,...(release?{review_release:release}:{})};
  }catch{return {status:"unverified",reason:"shared_qa_inspection_unavailable"};}
}
