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
function captionRecoveryContext(row,parent,request,idea,{allowRender=false}={}){
  if(!captionRecoveryEligible(row)||parent?.id!==row.content_item_id
    ||parent.content_profile_id!==row.content_profile_id||parent.production_request_id!==request?.id
    ||request.promoted_content_item_id!==parent.id||request.request_status!=="Promoted"
    ||!(allowRender?["done","render"]:["done"]).includes(request.production_job?.step)||request.idea_candidate_id!==idea?.id
    ||idea.content_profile_id!==row.content_profile_id||idea.status!=="Promoted"
    ||idea.payload?.Studio_Hold_At||idea.production_mode==="manual"
    ||request.publish_status?.Test_Run_ID||/\[factory-revision|force exact/i.test(str(request.production_notes))
    ||str(parent.extras?.Requested_Caption_Mode)!=="AI decides")return false;
  return true;
}
export function captionRecoverySource(row,parent,request,idea){
  if(!captionRecoveryContext(row,parent,request,idea))return null;
  const caption=str(parent.extras?.Caption);
  if(!caption||/\.(?:jpe?g|png|mp4|mov|heic|webp)\b|^featuring\s*:/i.test(caption))return null;
  return caption;
}

/* One-time, source-authored remediation of the three Dec 14 blank-parent
 * families. Exact original narration, owner, profile, producer and request
 * must still match. No additional paid generation or broad fallback. */
const blankParentSeeds={
  "248d0092-f10e-40a8-8ef2-136c9a153c2b":{
    request:"37cf28a0-5b0a-49ce-be82-e6bd0230e44d",idea:"4da98e61-5976-49cc-9651-25bf2237a425",
    profile:"63c2e81b-0cd1-423d-a033-11366e69bdee",job:"spj-391aed91a259",
    script:"In Astoria, New York City, stand two steel giants towering over Astoria Park. Catch sunset from the waterfront path as the skyline glows.",
    caption:"Two iconic bridges, one waterfront walk. Take in the Hell Gate and RFK bridges from Astoria Park, then enjoy the skyline from the water’s edge. #Astoria #NYC #NewYorkShining"
  },
  "e3806924-e862-4955-9145-b2ec8c04157e":{
    request:"3d34fa52-c288-4482-b3e9-c756ec6c4111",idea:"bf30bbd4-eb72-4c62-8133-8f7f4cba55dd",
    profile:"aa4b857d-e588-46aa-97ba-77cdd3c25dff",job:"spj-b00364ba44bc",
    script:"On Los Angeles’ Echo Park Lotus Loop, stroll the lakeside path framed by blooming lotuses.",
    caption:"Slow down at Echo Park Lake. Follow the lakeside path past lotus blooms and catch glimpses of the Los Angeles skyline. #EchoPark #LosAngeles #LAShining"
  },
  "8b2c4b70-93b2-4798-a5ad-f7c0c7157ee7":{
    request:"119a33a0-5dd2-462e-a895-9833780f7b70",idea:"19e05782-2260-4fcb-95fa-45aa616c3b09",
    profile:"63c2e81b-0cd1-423d-a033-11366e69bdee",job:"spj-0fbfe82709e8",
    script:"In New York City, the Brooklyn Heights Promenade was born from a highway battle. In the 1940s, Robert Moses planned the BQE straight through Brooklyn Heights; neighbors pushed back. The compromise stacked the expressway in a triple cantilever along the bluff, with a public walkway on top. It shielded the landmark district from traffic and gave everyone sweeping harbor views. That’s why the Promenade exists—and why it’s beloved today.",
    caption:"The Brooklyn Heights Promenade is more than a beautiful view. Discover how neighborhood resistance to a highway plan helped create this beloved public walkway above the BQE. #BrooklynHeights #NYC #NewYorkShining"
  }
};
export function scopedBlankParentCaption(row,parent,request,idea){
  const seed=blankParentSeeds[parent?.id];
  if(!seed||!captionRecoveryContext(row,parent,request,idea)||!rec(parent.airtable_record_id)
    ||str(parent.extras?.Caption)||!str(parent.updated_at)
    ||idea.production_mode!=="automatic"||request.id!==seed.request||idea.id!==seed.idea
    ||parent.content_profile_id!==seed.profile||request.production_job?.job_id!==seed.job
    ||parent.extras?.Voiceover_Script!==seed.script)return null;
  return seed.caption;
}

// Exact historical recovery only. A held sibling must not delay the three
// independently completed ordinary review artifacts. Do not seed or modify
// the active parent or its producer; the existing source-bound copy is reused.
const promenadeParent="8b2c4b70-93b2-4798-a5ad-f7c0c7157ee7";
const promenadeOutputs={
  "72c0c1fa-70f0-4a6e-a12b-25d7abb33c6e":"recFnFxZCWE2hVSAx",
  "e3254adb-e2b1-401f-b38e-bfe537a17b71":"recszKUdk5RaX0cI1",
  "8ab0f216-3a97-42ec-b346-9775f65d4e76":"rece4hkYuiIbbdHqM",
  "9e9acc9e-4bc1-44bd-b58f-4a0570c0d10a":"recWC5SKSM5ZJUngi",
  "b6ed6360-3f13-4eca-a514-156da5eb9be2":"recEBFXlHUbDc729Q"
};
export function independentPromenadeCaption(row,parent,request,idea){
  const seed=blankParentSeeds[promenadeParent];
  if(parent?.id!==promenadeParent||!row?.id||promenadeOutputs[row.id]!==row.airtable_record_id
    ||!captionRecoveryContext(row,parent,request,idea,{allowRender:true})
    ||request.production_job?.step!=="render"||request.production_job?.job_id!==seed.job
    ||request.id!==seed.request||idea.id!==seed.idea||parent.content_profile_id!==seed.profile
    ||idea.production_mode!=="automatic"||request.production_notes!=="origin=autonomous"
    ||str(request.publish_status?.Requested_Caption)||/force exact/i.test(str(request.publish_status?.Caption_Mode))
    ||!str(parent.updated_at)||str(parent.extras?.Caption)
    ||parent.extras?.Voiceover_Script!==seed.script)return null;
  return seed.caption;
}

// Exact completed reservation repair. The future legacy reservation remains
// unchanged. Never infer approval or dispatch authority from its label.
const reservedTikTokId="9a1a4c9b-82a4-4489-a431-d40fd9179728";
const reservedTikTokRec="reclLeVNhty8nWfMb";
export function reservedTikTokEligible(row){
  const b=row?.error_messages||{};
  if(row?.id!==reservedTikTokId||row.airtable_record_id!==reservedTikTokRec
    ||row.content_item_id!=="d3053858-3d1b-4ff6-b81b-d37cc9deb62d"
    ||row.content_profile_id!=="aa4b857d-e588-46aa-97ba-77cdd3c25dff"
    ||row.platform!=="TikTok"||row.publish_status!=="Ready to Publish"
    ||row.remotion_job_id!=="job-20261214175859-92454e41-12dc1a7d1dd76fa568c5101d5b5003a0"
    ||Date.parse(row.scheduled_post_date)!==Date.parse("2026-12-29T06:01:00Z")
    ||Date.parse(row.scheduled_post_date)<=Date.now()
    ||![null,false].includes(row.auto_publish_enabled)
    ||["SM_Factory_Supabase_Approval_Receipt","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Locked_At",
        "Studio_Render_Review_Hold_ID","Studio_Review_Hold_ID","Replace_Transaction_ID","TikTok_Post_ID","TikTok_Video_ID",
        "Platform_Publish_Response_JSON"].some(k=>present(b[k]))
    ||["Publish_Attempt_Count","Studio_Publish_Dispatch_Count"].some(k=>str(b[k])!==""&&str(b[k])!=="0"))return false;
  // Only normalize these three verified preapproval attributes in memory.
  // The actual conditional PATCH preserves them and writes copy alone.
  return captionRecoveryEligible({...row,scheduled_post_date:null,publish_status:"Not Ready",auto_publish_enabled:false});
}
export function reservedTikTokCaption(row,parent,request,idea){
  if(!reservedTikTokEligible(row)||!captionRecoveryContext({...row,scheduled_post_date:null,publish_status:"Not Ready",auto_publish_enabled:false},parent,request,idea,{allowRender:true})
    ||request.id!=="360a3498-f606-45fe-819c-2515f42b73cf"||idea.id!=="cb8df0ed-e7e0-40ae-b1c1-e9e19c8860f8"
    ||request.production_job?.job_id!=="spj-f89620cf3d3c"||request.production_notes!=="origin=autonomous"
    ||idea.production_mode!=="automatic"||str(request.publish_status?.Requested_Caption)
    ||/force exact/i.test(str(request.publish_status?.Caption_Mode))
    ||parent.extras?.Voiceover_Script!=="In Los Angeles, the Venice Canals tell the story of a seaside dream. Stroll the footbridges, spot vintage bungalows and wildlife, and hear how Abbot Kinney’s 1905 vision was later restored into today’s peaceful, walkable waterways."
    ||parent.extras?.Caption!=="Venice Canals, decoded. Where to start, which bridges to cross, and when to catch those glassy reflections. A quiet LA stroll with history, wildlife, and postcard views—steps from the beach.\nSave this for your next Los Angeles walk and tell us your favorite bridge.")return null;
  return parent.extras.Caption;
}

// Exact unscheduled completed outputs with the legacy fanout status label.
const legacyCompleted={
 // Exact final three: preserve proposed schedule and active parent.
 "7414a03a-23db-4bb6-af2a-afca4bb6b87f":["recDUWdRRrCxnSGLD","17bd8fd5-f8c4-4188-bd72-4d8a561a4389","bc7c558d-e1c2-49c9-9a24-bd81a46e1d54","spj-baada57eeeaf","job-20261214131529-0d24bd5b-d92489b60de5169962c3a3bdeb74871e",null,"2026-12-17T19:05:00Z","done","Instagram"],
 "9e9acc9e-4bc1-44bd-b58f-4a0570c0d10a":["recWC5SKSM5ZJUngi","8b2c4b70-93b2-4798-a5ad-f7c0c7157ee7","119a33a0-5dd2-462e-a895-9833780f7b70","spj-0fbfe82709e8","job-20261214124726-854f94c2-db103a4d6ad85a2f648479f8ba3bd8c3",false,null,"render","Instagram"],
 "b6ed6360-3f13-4eca-a514-156da5eb9be2":["recEBFXlHUbDc729Q","8b2c4b70-93b2-4798-a5ad-f7c0c7157ee7","119a33a0-5dd2-462e-a895-9833780f7b70","spj-0fbfe82709e8","job-20261214124841-b9ce4ef2-5f4c38489808f860ff71f3675e18e3e7",false,null,"render","Facebook"],
 "80819b7e-bb7a-4edd-81d6-bae312019a99":["reccXRFco39DoK3s4","e3806924-e862-4955-9145-b2ec8c04157e","3d34fa52-c288-4482-b3e9-c756ec6c4111","spj-b00364ba44bc","job-20261214123023-521fbdf6-d6f99b11c4996a321477bb478ddb6295",null],
 "a891d5bb-8c6f-42c9-9f79-a9f3abc513cb":["rechRnERAyYeeIWAi","248d0092-f10e-40a8-8ef2-136c9a153c2b","37cf28a0-5b0a-49ce-be82-e6bd0230e44d","spj-391aed91a259","job-20261214125037-76ae00a2-68bb1986f8d7a0ff048cbbcae67069c4",false],
 "eccfac27-b8f0-48c3-923e-082878f251bc":["recG5mZNt6Ddg1kUo","248d0092-f10e-40a8-8ef2-136c9a153c2b","37cf28a0-5b0a-49ce-be82-e6bd0230e44d","spj-391aed91a259","job-20261214125520-a8ead436-1fd91655f3c35eba38c718ef585a461b",false],
 "3ec353e5-aa20-4ce4-9f59-5ed05bebdfbd":["recQ4Ia6rx7xVSpKK","17bd8fd5-f8c4-4188-bd72-4d8a561a4389","bc7c558d-e1c2-49c9-9a24-bd81a46e1d54","spj-baada57eeeaf","job-20261214131650-5679a147-3037c4271edde8db79367377e649b438",false],
 "6a64a97f-fa40-4293-905c-93dba096d40d":["recUWCXSSkjNNpYs7","17bd8fd5-f8c4-4188-bd72-4d8a561a4389","bc7c558d-e1c2-49c9-9a24-bd81a46e1d54","spj-baada57eeeaf","job-20261214131624-98aeb1c4-18ad731ea1f546a022a31c09df90b578",false],
};
export function legacyCompletedEligible(row){
  const expected=legacyCompleted[row?.id],b=row?.error_messages||{};
  if(!expected||row.airtable_record_id!==expected[0]||row.content_item_id!==expected[1]
    ||row.remotion_job_id!==expected[4]||row.auto_publish_enabled!==expected[5]
    ||row.publish_status!=="Ready to Publish"||row.review_status!==null
    ||(expected[8]&&row.platform!==expected[8])
    ||(expected[6]?Date.parse(row.scheduled_post_date)!==Date.parse(expected[6])||Date.parse(row.scheduled_post_date)<=Date.now():present(row.scheduled_post_date))
    ||["publish_next_retry_at","studio_scheduled_at","youtube_scheduled_publish_at"].some(k=>present(row[k]))
    ||["SM_Factory_Supabase_Approval_Receipt","Review_Decision_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Locked_At","IG_Story_Container_ID","IG_Story_Post_ID","Facebook_Story_ID","Platform_Publish_Response_JSON","Instagram_Reel_Container_ID","Publish_Hold_Released_At","Studio_Render_Review_Hold_ID"].some(k=>present(b[k]))
    ||["Publish_Attempt_Count","Studio_Publish_Dispatch_Count"].some(k=>!["","0"].includes(str(b[k]))))return false;
  // Normalize only the legacy label and exact observed auto flag in memory.
  return captionRecoveryEligible({...row,publish_status:"Not Ready",auto_publish_enabled:false,scheduled_post_date:null});
}
export function legacyCompletedCaption(row,parent,request,idea){
  const expected=legacyCompleted[row?.id];
  if(!legacyCompletedEligible(row)||request?.id!==expected[2]||request.production_job?.job_id!==expected[3]
    ||request.production_notes!=="origin=autonomous"||idea?.production_mode!=="automatic"
    ||str(request.publish_status?.Requested_Caption)||/force exact/i.test(str(request.publish_status?.Caption_Mode)))return null;
  const normalized={...row,publish_status:"Not Ready",auto_publish_enabled:false,scheduled_post_date:null};
  if(expected[7]==="render")return independentPromenadeCaption(normalized,parent,request,idea);
  return captionRecoverySource(normalized,parent,request,idea);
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
  const reserved=one(await read("platform_outputs?id=eq."+reservedTikTokId+"&select=id,airtable_record_id,output_caption&limit=2"));
  const work=reserved?.id===reservedTikTokId&&reserved.airtable_record_id===reservedTikTokRec&&!str(reserved.output_caption)?[...candidates,reserved]:candidates;
  const legacyRows=await read("platform_outputs?id=in.("+Object.keys(legacyCompleted).join(",")+")&or=(output_caption.is.null,output_caption.eq.)&select=id,airtable_record_id&limit="+Object.keys(legacyCompleted).length);
  if(!Array.isArray(legacyRows)||legacyRows.length>Object.keys(legacyCompleted).length)throw Error("legacy inventory unavailable");
  const seen=new Set(work.map(x=>x.id));
  for(const row of legacyRows)if(legacyCompleted[row?.id]?.[0]===row.airtable_record_id&&!seen.has(row.id)){work.push(row);seen.add(row.id);}
  const results=[];
  for(const candidate of work){
    if(!uuid(candidate?.id)||!rec(candidate?.airtable_record_id))continue;
    try{
      const result=await withLock(candidate.airtable_record_id,async()=>{
        const path="platform_outputs?id=eq."+candidate.id;
        const row=one(await read(path+"&select=*&limit=2"));
        if(row?.airtable_record_id!==candidate.airtable_record_id||!(captionRecoveryEligible(row)||reservedTikTokEligible(row)||legacyCompletedEligible(row)))return "ineligible";
        const parent=one(await read("content_items?id=eq."+row.content_item_id+"&select=id,airtable_record_id,content_profile_id,production_request_id,extras,updated_at&limit=2"));
        if(!uuid(parent?.production_request_id))return "source_unverified";
        const request=one(await read("production_requests?id=eq."+parent.production_request_id+"&select=id,request_status,promoted_content_item_id,idea_candidate_id,production_job,production_notes,publish_status,output_plan,updated_at&limit=2"));
        if(!uuid(request?.idea_candidate_id))return "source_unverified";
        const idea=one(await read("idea_candidates?id=eq."+request.idea_candidate_id+"&select=id,status,content_profile_id,production_mode,payload&limit=2"));
        let caption=captionRecoverySource(row,parent,request,idea);
        const seed=scopedBlankParentCaption(row,parent,request,idea);
        const reservedCopy=reservedTikTokCaption(row,parent,request,idea);
        const legacyCopy=legacyCompletedCaption(row,parent,request,idea);
        const independent=independentPromenadeCaption(row,parent,request,idea)||reservedCopy||legacyCopy;
        if(!caption&&!seed&&!independent)return "source_unverified";
        const full=await read("rpc/studio_quality_committed_fanout_20261213",{method:"POST",body:{p_request_id:request.id,p_content_id:parent.id,p_plan:request.output_plan}});
        if(full!==true)return "fanout_unverified";
        if(!caption&&seed){
          // Serialize with the existing content approval lease as well as
          // the already-held destination lease. Re-read all source owners.
          const seeded=await withLock(parent.airtable_record_id,async()=>{
            const pp="content_items?id=eq."+parent.id;
            const fresh=one(await read(pp+"&select=id,airtable_record_id,content_profile_id,production_request_id,extras,updated_at&limit=2"));
            const rr=one(await read("production_requests?id=eq."+request.id+"&select=*&limit=2"));
            const ii=one(await read("idea_candidates?id=eq."+idea.id+"&select=*&limit=2"));
            const oo=one(await read(path+"&select=*&limit=2"));
            if(!fresh||fresh.updated_at!==parent.updated_at||oo?.updated_at!==row.updated_at
              ||scopedBlankParentCaption(oo,fresh,rr,ii)!==seed)return false;
            if(await read("rpc/studio_quality_committed_fanout_20261213",{method:"POST",body:{p_request_id:rr.id,p_content_id:fresh.id,p_plan:rr.output_plan}})!==true)return false;
            const saved=await read(pp+"&updated_at=eq."+encodeURIComponent(fresh.updated_at)+"&select=id,extras",
              {method:"PATCH",headers:{Prefer:"return=representation"},body:{extras:{...fresh.extras,Caption:seed}}});
            return Array.isArray(saved)&&saved.length===1&&saved[0].id===fresh.id&&saved[0].extras?.Caption===seed;
          });
          // Never use a speculative write or bypass the ordinary exact-copy
          // recovery. The next nonpublishing cron handles the output.
          return seeded?"parent_caption_restored":"source_changed";
        }
        // Recheck the source revision immediately before the conditional write.
        const fresh=one(await read("content_items?id=eq."+parent.id+"&select=id,airtable_record_id,content_profile_id,production_request_id,extras,updated_at&limit=2"));
        if(!fresh||fresh.updated_at!==parent.updated_at)return "source_changed";
        if(independent){
          const rr=one(await read("production_requests?id=eq."+request.id+"&select=*&limit=2"));
          const ii=one(await read("idea_candidates?id=eq."+idea.id+"&select=*&limit=2"));
          const oo=one(await read(path+"&select=*&limit=2"));
          if(oo?.updated_at!==row.updated_at||(reservedCopy?reservedTikTokCaption(oo,fresh,rr,ii):legacyCopy?legacyCompletedCaption(oo,fresh,rr,ii):independentPromenadeCaption(oo,fresh,rr,ii))!==independent)return "source_changed";
          if(await read("rpc/studio_quality_committed_fanout_20261213",{method:"POST",body:{p_request_id:rr.id,p_content_id:fresh.id,p_plan:rr.output_plan}})!==true)return "fanout_unverified";
          caption=independent;
        }else if(captionRecoverySource(row,fresh,request,idea)!==caption)return "source_changed";
        const written=await read(path+"&updated_at=eq."+encodeURIComponent(row.updated_at)
          +"&output_status=eq.Ready%20for%20Review&render_status=eq.Rendered&do_not_publish=is.false"
          +(reservedCopy?"&auto_publish_enabled="+(row.auto_publish_enabled===null?"is.null":"is.false")+"&publish_status=eq.Ready%20to%20Publish&scheduled_post_date=eq."+encodeURIComponent(row.scheduled_post_date):legacyCopy?"&auto_publish_enabled="+(row.auto_publish_enabled===null?"is.null":"is.false")+"&publish_status=eq.Ready%20to%20Publish&scheduled_post_date="+(row.scheduled_post_date?"eq."+encodeURIComponent(row.scheduled_post_date):"is.null")+"&studio_scheduled_at=is.null&youtube_scheduled_publish_at=is.null":"&auto_publish_enabled=is.false&publish_status=eq.Not%20Ready")+"&test_run_id=is.null"
          +"&or=(output_caption.is.null,output_caption.eq.)",
          {method:"PATCH",headers:{Prefer:"return=representation"},body:{output_caption:caption}});
        if(!Array.isArray(written)||written.length!==1||written[0].id!==row.id||written[0].output_caption!==caption)return "write_unconfirmed";
        const verified=one(await read(path+"&select=*&limit=2"));
        if(verified?.output_caption!==caption||verified?.final_file_url!==row.final_file_url
          ||verified?.studio_preview_url!==row.studio_preview_url||verified?.remotion_job_id!==row.remotion_job_id
          ||verified?.output_status!==row.output_status||verified?.review_status!==row.review_status
          ||verified?.publish_status!==row.publish_status||verified?.do_not_publish!==row.do_not_publish
          ||((reservedCopy||legacyCopy)&&(verified?.scheduled_post_date!==row.scheduled_post_date||verified?.auto_publish_enabled!==row.auto_publish_enabled||verified?.production_approved_at!==row.production_approved_at)))return "readback_unconfirmed";
        return "caption_restored";
      });
      results.push({output:candidate.airtable_record_id,status:result});
    }catch{results.push({output:candidate.airtable_record_id,status:"deferred_or_unconfirmed"});}
  }
  return {scanned:work.length,restored:results.filter(x=>x.status==="caption_restored").length,results,
    approval_actions:0,schedule_actions:0,publish_actions:0,render_actions:0};
}
