// Exact historical submissions only. A normal Submitted request remains read-only.
// Never infer permission from age, a missing forward link or a failed HTTP call.
const cases=new Map([
 ["recI6K8qaiHA7e6VU",{idea:"recJzPmXMsh8v5CK7",status:"Approved",profile:"recT2rbKX3MF7cVFU",job:"spj-c0c373598ab1",stamp:"2026-12-20T11:20:04Z",submitted:"2026-12-20T09:00:44.496Z",
  media:"recFbhx46PCmUacj7 recow55M366LW7ym8 recg0tv2wrTjvpYWq reckirwWrDowQ8Riw recd6Ak7iLMHrfxl6 recWycqNa9atiqJO0 recLESQzMnD6o3K0P recE8UBN8hmqxQbaj rec0sGaVnwYu2a7J7 recewjl7DlyOQIkxY".split(" ")}],
 ["recZpCyI1d6oVWFxQ",{idea:"recjuTZF0yTuriG6R",status:"Generated",profile:"recgtK8Z7eNADNtVy",job:"spj-6a93f0452f05",stamp:"2026-12-17T17:09:50Z",submitted:"2026-12-17T14:45:38.535Z",
  media:"rec0qfjcrJZFNPvEx recbGznSlIS47S0hV recJbkIIkSVui7Sy0 recIw5xuV40gaUxds recD8dZtFqnbq34pw".split(" ")}],
 // Owner-requested 2026-12-24: I3 never saved either Idea after its submission.
 ["recoBgicOtpMkqioC",{idea:"rec4PShjlPBDyEdOM",status:"Approved",profile:"recgtK8Z7eNADNtVy",job:"spj-ceb1eadcb014",stamp:"2026-12-23T23:24:52Z",submitted:"2026-12-23T20:52:26.349Z",
  media:"recFMx3A80kpCcYVZ recZAEfSL4ZLbrPYI reckpv9S2hbyboAPA rec4FbEYOBShzkOal recAlKb3VVhgAymQR recL8LvHIPapGZDH6 recFFowdaaTfRuHmx rectq1J2Y0DOFOAEd reck5tJFqUxvddG3c".split(" ")}],
 ["recVG66r761XO8yZ9",{idea:"recnGKxE37u188WUE",status:"Approved",profile:"recgtK8Z7eNADNtVy",job:"spj-88389f9d22e6",stamp:"2026-12-24T02:50:59Z",submitted:"2026-12-24T00:07:57.531Z",
  media:"reccOVEzExsYSNxGS rec4OHgIFq3OBO8sg recOO2cmSfjPpIANE rec01yU4Sa93LGEmy rec8nAnHd5vdaK9qw recirNEK1j3OKo9DV rec7thhehJCTpFaMa".split(" ")}],
]);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const requireProof=(ok,code)=>{if(!ok)throw Error("stamp_4874_"+code)};
// Only rank a due historical handoff. This grants no claim or write authority.
export function interruptedStampTurn(job){
 const c=cases.get(job?.production_request_id);
 return !!c && job.idea_id===c.idea && job.status==="retry_wait" &&
  job.stage==="awaiting_i4_parent" && !job.owner && job.lease_expires_ms===0 &&
  Number.isSafeInteger(job.next_attempt_ms) && job.next_attempt_ms>0 &&
  Number.isSafeInteger(job.consecutive_parent_wait_observations) && job.consecutive_parent_wait_observations>0;
}
export function historicalStamp(idea,request,lease){
 const c=cases.get(request?.id);
 return Boolean(c && c.idea===idea?.id && request.fields?.Request_Status==="Submitted" &&
  idea.fields?.Candidate_Status===c.status && lease.job.idea_id===c.idea &&
  lease.job.production_request_id===request.id && lease.job.prior_stage==="awaiting_i4_parent");
}
const receiptKey=c=>"recovery/4874/submitted-stamp/"+c.job+".json";
// The ready-production queue has never claimed this one request since it was
// submitted. Only it may use the same one-time handoff from the resume pass.
const RESUME_REQUEST="recVG66r761XO8yZ9";
export function resumeStamp(idea,request){
 const c=request?.id===RESUME_REQUEST?cases.get(RESUME_REQUEST):null;
 return Boolean(c && c.idea===idea?.id && request.fields?.Request_Status==="Submitted" &&
  idea.fields?.Candidate_Status===c.status);
}
/** One guarded resend from the resume pass. Returns false, with nothing sent,
 * when it does not apply, was already used, or another worker owns the Idea.
 * The Runner lease uses the queue's own Idea key, so both cannot run at once. */
export async function resumeHistoricalStamp({idea,request,bucket,rest,readClaim,lease,promote}){
 if(!resumeStamp(idea,request) || await bucket.head(receiptKey(cases.get(request.id))))return false;
 const token=crypto.randomUUID();
 if((await lease("claim",token))?.admitted!==true)return false;
 try{
  await promote((fresh,record,input)=>reserveHistoricalStamp({idea:fresh,request:record,input,bucket,rest,readClaim,
   resume:true,renew:()=>lease("renew",token)}));
  return true;
 }finally{ await lease("release",token); }
}
export async function reserveHistoricalStamp({idea,request,lease,rest,bucket,readClaim,renew,input,resume=false}){
 requireProof(resume===true?resumeStamp(idea,request):historicalStamp(idea,request,lease),"owner");
 const id=request.id,c=cases.get(id),i=idea.fields,r=request.fields;
 const key=receiptKey(c);
 requireProof(!(await bucket.head(key)),"already_reserved");
 requireProof(i.Studio_Production_Mode==="automatic"&&i.Studio_Production_Source==="idea"&&
  !i.Studio_Hold_At&&!i.Test_Run_ID&&!i.Studio_Selected_VO_Pending&&!i.Promoted_Content_Record_ID&&!i["Content Items"]?.length&&
  same(i.Content_Profile,[c.profile])&&same(i["Production Requests"],[id])&&
  same(i.Studio_Matched_Media_Assets,c.media)&&!i.Production_Video_Duration&&
  !/Approved via I2\/I3|factory-revision|photo-wait-auto-off/i.test(i.Production_Config_Notes||""),"idea");
 requireProof(r.Active===true&&!r.Test_Run_ID&&!r.Promoted_Content_Item?.length&&same(r.Idea_Candidate,[c.idea])&&
   Date.parse(r.Submitted_At)===Date.parse(c.submitted)&&input.content_type==="Vertical Short Video"&&
   !/factory-revision|photo-wait-auto-off/i.test(r.Production_Notes||""),"request");
 const requests=await rest("production_requests?airtable_record_id=eq."+id+"&select=id,idea_candidate_id,request_status,promoted_content_item_id,master_asset_status,output_plan_status,variant_status,production_job,master_assets,output_plan&limit=2");
 const row=requests?.[0],job=row?.production_job;
 requireProof(requests?.length===1&&row.id&&row.idea_candidate_id&&row.request_status==="Submitted"&&!row.promoted_content_item_id&&
   [row.master_asset_status,row.output_plan_status,row.variant_status].every(x=>x==="Ready")&&
   job?.job_id===c.job&&job.updated_at===c.stamp&&job.step==="stamp"&&job.route==="uploaded:photo_sequence"&&!job.error&&
   !job.heal?.selected_photo_escalation&&job.heal?.recovery_class!=="review_required"&&
   same(row.master_assets?.map(x=>x.media_asset_record_id),c.media)&&row.output_plan?.production_request_record_id===id,"snapshot");
 const routes=["Instagram/Reel","Instagram/Story","TikTok/Video Draft","YouTube/Short"];
 if(c.status==="Approved")routes.push("Facebook/Reel","Facebook/Story");
 const matches=rows=>Array.isArray(rows)&&rows.length===routes.length&&routes.every(route=>
   rows.some(x=>x.platform+"/"+x.output_type===route&&x.aspect_ratio==="9:16"));
 requireProof(matches(row.output_plan.items)&&same([...new Set(input.platforms)].sort(),[...new Set(routes.map(x=>x.split("/")[0]))].sort()),"plan");
 const [owners,siblings,dest,parents,sources]=await Promise.all([
  rest("idea_candidates?id=eq."+row.idea_candidate_id+"&select=airtable_record_id,status,production_mode,production_source&limit=2"),
  rest("production_requests?idea_candidate_id=eq."+row.idea_candidate_id+"&select=id&limit=2"),
  rest("production_request_outputs?production_request_id=eq."+row.id+"&select=platform,output_type,aspect_ratio,enabled,content_item_id,platform_output_id&limit=7"),
  rest("content_items?production_request_id=eq."+row.id+"&select=id&limit=1"),
  rest("content_items?extras=cs."+encodeURIComponent(JSON.stringify({Source_Candidate:[c.idea]}))+"&select=id&limit=1")
 ]);
 requireProof(owners?.length===1&&owners[0].airtable_record_id===c.idea&&owners[0].status===c.status&&
  owners[0].production_mode==="automatic"&&owners[0].production_source==="idea"&&siblings?.length===1&&siblings[0].id===row.id,"canonical_owner");
 requireProof(matches(dest)&&dest.every(x=>x.enabled===true&&x.content_item_id===null&&x.platform_output_id===null)&&
  Array.isArray(sources)&&sources.length===0&&Array.isArray(parents)&&parents.length===0,"destinations_or_parent");
 const live=await readClaim();
 // The resume pass holds only the Runner lease, so no queue claim may be live.
 const owned=resume===true
  ? live===null||(live?.idea_id===c.idea&&live.status!=="running"&&!live.owner&&!(live.lease_expires_ms>Date.now()))
  : lease.job.claim_id&&live?.claim_id===lease.job.claim_id&&live.status==="running"&&live.owner===lease.owner&&
    live.lease_expires_ms>Date.now()+30000;
 requireProof(owned&&(await renew())?.admitted===true,"lease");
 // Reserve once before crossing the network. An ambiguous outcome never refunds this key.
 const won=await bucket.put(key,JSON.stringify({request:id,idea:c.idea,job:c.job,at:new Date().toISOString()}),{onlyIf:{etagDoesNotMatch:"*"}});
 requireProof(won,"concurrent");
}

export async function committedStampReceipt(bucket,job,rest){
 const id=job?.production_request_id,c=cases.get(id);
 const recheck=id==="recI6K8qaiHA7e6VU" && job.status==="blocked" &&
   ((job.stage==="selected_vo_delivery_identity_unverified" && !job.committed_selection_rechecked) ||
    (job.stage==="selected_vo_acceptance_unverified" && job.committed_selection_rechecked && !job.committed_acceptance_rechecked)) &&
   job.selected_photo_revision==="1838beab-56b9-4085-92b0-8313fb2473e0";
 const uncertain=job?.status==="retry_wait" && job.stage==="awaiting_i4_parent" &&
   job.last_error==="stamp_4874_handoff_unconfirmed";
 if(!c || job.idea_id!==c.idea || (!uncertain && !recheck) || job.owner || job.lease_expires_ms!==0)return false;
 const receipt=await (await bucket.get("recovery/4874/submitted-stamp/"+c.job+".json"))?.json();
 if(receipt?.job!==c.job || receipt.request!==id || receipt.idea!==c.idea)return false;
 const rows=await rest("production_requests?airtable_record_id=eq."+id+"&select=id,request_status,idea_candidates!inner(airtable_record_id,status)&limit=2");
 if(rows?.length!==1 || !rows[0].id || rows[0].request_status!=="Submitted" ||
   rows[0].idea_candidates?.airtable_record_id!==c.idea || rows[0].idea_candidates.status!=="Promoted")return false;
 const parents=await rest("content_items?production_request_id=eq."+rows[0].id+"&select=id&limit=2");
 return parents?.length===1 && !!parents[0].id;
}
