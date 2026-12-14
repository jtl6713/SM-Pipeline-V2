// #4632: restore only an absent caption from the exact completed parent's
// existing copy. No media creation, status transition, approval or publishing.
// The independent Factory/QA gate remains authoritative.
const str=v=>String(v??"").trim();
const rec=v=>/^rec[A-Za-z0-9]{14}$/.test(str(v));
const uuid=v=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(str(v));
const one=rows=>Array.isArray(rows)&&rows.length===1?rows[0]:null;
const present=v=>v!==undefined&&v!==null&&v!==false&&str(v)!=="";
const guardFields=["production_approved_at","scheduled_post_date","studio_scheduled_at",
  "youtube_scheduled_publish_at","published_at","platform_post_url","platform_publish_response",
  "publish_hold_reason","publish_hold_set_at"];
const bagGuards=["Studio_Render_Review_Hold_Active","Factory_Review_Handoff_Safety_Hold_At",
  "SM_Factory_Held_Review_Receipt","Platform_Post_ID","Platform_Media_ID","Publish_Started_At",
  "Production_Approved_At","Studio_Effective_Requested_Caption","Output_Caption"];
export function captionRecoveryEligible(row){
  const b=row?.error_messages||{};
  if(!uuid(row?.id)||!rec(row?.airtable_record_id)||!uuid(row?.content_item_id)
    ||!uuid(row?.content_profile_id)||!str(row?.updated_at)
    ||row.test_run_id!=null||row.do_not_publish!==false||row.auto_publish_enabled!==false
    ||row.output_status!=="Ready for Review"||row.render_status!=="Rendered"
    ||!["Review Sent","Pending Review",null].includes(row.review_status)
    ||row.publish_status!=="Not Ready"||str(row.output_caption)
    ||str(b.Studio_Effective_Caption_Mode)!=="AI decides"
    ||guardFields.some(k=>present(row[k]))||bagGuards.some(k=>present(b[k])))return false;
  if(!str(row.final_file_url)||!str(row.studio_preview_url))return false;
  // Technical receipt identity, not an independent QA pass.
  let receipt;try{receipt=JSON.parse(b.Studio_Media_Contract_Receipt_JSON||"null");}catch{return false;}
  return Boolean(receipt&&/^[a-f0-9]{64}$/i.test(str(receipt.sha256))
    &&Number(receipt.size_bytes)>0&&receipt.preview_url===row.studio_preview_url
    &&receipt.renderer_terminal_proof?.ok===true
    &&receipt.renderer_terminal_proof?.status==="completed"
    &&receipt.renderer_terminal_proof?.artifact?.sha256===receipt.sha256
    &&Number(receipt.renderer_terminal_proof?.artifact?.size_bytes)===Number(receipt.size_bytes));
}
export function captionRecoverySource(row,parent,request,idea){
  if(!captionRecoveryEligible(row)||parent?.id!==row.content_item_id
    ||parent.content_profile_id!==row.content_profile_id||parent.production_request_id!==request?.id
    ||request.promoted_content_item_id!==parent.id||request.request_status!=="Promoted"
    ||request.production_job?.step!=="done"||request.idea_candidate_id!==idea?.id
    ||idea.content_profile_id!==row.content_profile_id||idea.status!=="Promoted"
    ||idea.payload?.Studio_Hold_At||idea.production_mode==="manual"
    ||request.publish_status?.Test_Run_ID||/\[factory-revision|force exact/i.test(str(request.production_notes))
    ||str(parent.extras?.Requested_Caption_Mode)!=="AI decides")return null;
  const caption=str(parent.extras?.Caption);
  if(!caption||/\.(?:jpe?g|png|mp4|mov|heic|webp)\b|^featuring\s*:/i.test(caption))return null;
  return caption;
}
export async function recoverCompletedCaptions({read,withLock,limit=4}={}){
  if(typeof read!=="function"||typeof withLock!=="function")throw Error("canonical recovery authority required");
  const n=Math.min(6,Math.max(1,Number(limit)||4));
  const candidates=await read("platform_outputs?output_status=eq.Ready%20for%20Review&render_status=eq.Rendered"
    +"&do_not_publish=is.false&auto_publish_enabled=is.false&test_run_id=is.null&published_at=is.null"
    +"&publish_status=eq.Not%20Ready&or=(output_caption.is.null,output_caption.eq.)"
    +"&error_messages->>Studio_Effective_Caption_Mode=eq.AI%20decides"
    +"&select=id,airtable_record_id&order=output_number.asc&limit="+n);
  if(!Array.isArray(candidates)||candidates.length>n)throw Error("caption recovery inventory unavailable");
  const results=[];
  for(const candidate of candidates){
    if(!uuid(candidate?.id)||!rec(candidate?.airtable_record_id))continue;
    try{
      const result=await withLock(candidate.airtable_record_id,async()=>{
        const path="platform_outputs?id=eq."+candidate.id;
        const row=one(await read(path+"&select=*&limit=2"));
        if(row?.airtable_record_id!==candidate.airtable_record_id||!captionRecoveryEligible(row))return "ineligible";
        const parent=one(await read("content_items?id=eq."+row.content_item_id+"&select=id,content_profile_id,production_request_id,extras,updated_at&limit=2"));
        if(!uuid(parent?.production_request_id))return "source_unverified";
        const request=one(await read("production_requests?id=eq."+parent.production_request_id+"&select=id,request_status,promoted_content_item_id,idea_candidate_id,production_job,production_notes,publish_status,output_plan,updated_at&limit=2"));
        if(!uuid(request?.idea_candidate_id))return "source_unverified";
        const idea=one(await read("idea_candidates?id=eq."+request.idea_candidate_id+"&select=id,status,content_profile_id,production_mode,payload&limit=2"));
        const caption=captionRecoverySource(row,parent,request,idea);
        if(!caption)return "source_unverified";
        const full=await read("rpc/studio_quality_committed_fanout_20261213",{method:"POST",body:{p_request_id:request.id,p_content_id:parent.id,p_plan:request.output_plan}});
        if(full!==true)return "fanout_unverified";
        // Recheck the source revision immediately before the conditional write.
        const fresh=one(await read("content_items?id=eq."+parent.id+"&select=id,content_profile_id,production_request_id,extras,updated_at&limit=2"));
        if(!fresh||fresh.updated_at!==parent.updated_at||captionRecoverySource(row,fresh,request,idea)!==caption)return "source_changed";
        const written=await read(path+"&updated_at=eq."+encodeURIComponent(row.updated_at)
          +"&output_status=eq.Ready%20for%20Review&render_status=eq.Rendered&do_not_publish=is.false"
          +"&auto_publish_enabled=is.false&test_run_id=is.null&publish_status=eq.Not%20Ready"
          +"&or=(output_caption.is.null,output_caption.eq.)",
          {method:"PATCH",headers:{Prefer:"return=representation"},body:{output_caption:caption}});
        if(!Array.isArray(written)||written.length!==1||written[0].id!==row.id||written[0].output_caption!==caption)return "write_unconfirmed";
        const verified=one(await read(path+"&select=*&limit=2"));
        if(verified?.output_caption!==caption||verified?.final_file_url!==row.final_file_url
          ||verified?.studio_preview_url!==row.studio_preview_url||verified?.remotion_job_id!==row.remotion_job_id
          ||verified?.output_status!==row.output_status||verified?.review_status!==row.review_status
          ||verified?.publish_status!==row.publish_status||verified?.do_not_publish!==row.do_not_publish)return "readback_unconfirmed";
        return "caption_restored";
      });
      results.push({output:candidate.airtable_record_id,status:result});
    }catch{results.push({output:candidate.airtable_record_id,status:"deferred_or_unconfirmed"});}
  }
  return {scanned:candidates.length,restored:results.filter(x=>x.status==="caption_restored").length,results,
    approval_actions:0,schedule_actions:0,publish_actions:0,render_actions:0};
}
