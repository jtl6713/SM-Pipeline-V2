// Technical staging is a receipt only; actual approvals follow the selected mode.
const exact=id=>/^rec[A-Za-z0-9]{14}$/.test(String(id||""));
const field=(row,key)=>row?.fields?.[key];
export function finishedVideoStageReceipt(notes,requestId){
  return exact(requestId)&&String(notes||"").replace(/\\[nr]/g," ").split(/\s+/).includes("az-group-stage-v2="+requestId);
}
// TikTok inbox delivery completes this destination's handoff, not a public post.
// Require the same output's exact receipt and the original immediate intent.
export function finishedVideoTikTokDraftDelivered(row,requestId){
  if(!exact(requestId)||!exact(row?.id)||field(row,"Platform")!=="TikTok"||
    field(row,"Studio_Output_Type")!=="Video Draft"||field(row,"Publish_Status")!=="Manual Publish Required"||
    !String(field(row,"Review_Notes")||"").includes("Finished Video Publish Now authorization "+requestId))return false;
  let receipt;try{receipt=JSON.parse(String(field(row,"TikTok_Draft_Response_JSON")||""));}catch{return false;}
  const id=String(field(row,"TikTok_Draft_Publish_ID")||"").trim();
  return !!id&&receipt?.ok===true&&receipt?.status==="SEND_TO_USER_INBOX"&&receipt?.draft_delivered===true&&
    receipt.publish_id===id&&Number.isFinite(Date.parse(String(field(row,"TikTok_Draft_Delivered_At")||"")));
}
export async function stageFinishedVideoGroupMember({requestId,outputId,read,patch,lock,ready}={}){
  if(!exact(requestId)||!exact(outputId))throw new Error("Invalid Finished Video group identity");
  const schedule=row=>String(field(row,"Scheduled_Post_Date")||field(row,"Studio_Scheduled_At")||field(row,"YouTube_Scheduled_Publish_At")||"").trim();
  return lock(outputId,async()=>{
    const row=await read(outputId);
    if(row?.id!==outputId||!ready(row)||!/az-publish-mode=immediate/i.test(String(field(row,"Output_Notes")||""))
      ||field(row,"Do_Not_Publish")||field(row,"Auto_Publish_Enabled")===true||schedule(row)
      ||field(row,"Output_Status")!=="Ready for Review"||field(row,"Review_Status")==="Approved"
      ||["Platform_Post_URL","Platform_Post_ID","Published_At","TikTok_Publish_ID","Publish_Locked_By"].some(key=>String(field(row,key)||"").trim())
      ||Number(field(row,"Publish_Attempt_Count")||0)>0||Number(field(row,"Studio_Publish_Dispatch_Count")||0)>0)
      throw new Error("Finished Video staging requires an unarmed, unscheduled original output");
    const marker="az-group-stage-v2="+requestId,notes=String(field(row,"Review_Notes")||"").trim();
    if(finishedVideoStageReceipt(notes,requestId)&&field(row,"Auto_Publish_Enabled")===false&&field(row,"Publish_Status")==="Not Ready")return row;
    await patch(outputId,{Auto_Publish_Enabled:false,Publish_Status:"Not Ready",Review_Notes:[notes,marker].filter(Boolean).join("\n\n")});
    const saved=await read(outputId);
    if(saved?.id!==outputId||field(saved,"Auto_Publish_Enabled")!==false||!finishedVideoStageReceipt(field(saved,"Review_Notes"),requestId)
      ||field(saved,"Publish_Status")!=="Not Ready"||field(saved,"Review_Status")==="Approved"||field(saved,"Output_Status")!=="Ready for Review"||schedule(saved))
      throw new Error("Finished Video staging could not verify the unarmed pre-release receipt");
    return saved;
  });
}
