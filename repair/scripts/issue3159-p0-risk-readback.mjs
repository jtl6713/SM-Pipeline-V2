// Fixed read-only endpoints, no output or reservation mutation, no raw captions.
const KEY="studio/state/predue-readiness-v1/latest.json";
const allowed=new Set(["missing_studio_clock","schedule_clock_mismatch","historical_dispatch_without_native_attempt","attempt_history_requires_reconciliation","existing_hold","missing_gallery_manifest","missing_video_pointer","tiktok_handoff_reconciliation","approved_caption_missing"]);
export async function readRisk(bucket){
 const object=await bucket.get(KEY);
 if(!object||!Number.isFinite(object.size)||object.size>750000)throw Error("readiness_object_unavailable");
 const r=JSON.parse(await object.text());
 if(r.status!=="structural_scan_only"||r.publication_authorized!==false||r.output_writes!==0||r.provider_writes!==0||
   !Number.isFinite(Date.parse(r.checked_at))||!Number.isInteger(r.scanned)||r.scanned<0||r.scanned>600||
   !Array.isArray(r.items)||r.items.length!==r.scanned||!Number.isInteger(r.risk_count)||r.risk_count<0||r.risk_count>r.scanned)
   throw Error("readiness_receipt_invalid");
 const observed={},seen=new Set(),captions=[];
 let risks=0;
 for(const item of r.items){
  if(!Number.isSafeInteger(item.output)||item.output<=0||!/^rec[A-Za-z0-9]{14}$/.test(item.id||"")||
    seen.has(item.id)||!Array.isArray(item.reasons)||new Set(item.reasons).size!==item.reasons.length||
    item.reasons.some(x=>!allowed.has(x))||Object.hasOwn(item,"output_caption"))throw Error("readiness_item_invalid");
  seen.add(item.id);
  if(item.reasons.length)risks++;
  for(const reason of item.reasons)observed[reason]=(observed[reason]||0)+1;
  if(item.reasons.includes("approved_caption_missing"))captions.push(item.output);
 }
 if(risks!==r.risk_count||Object.keys(r.reasons||{}).length!==Object.keys(observed).length||
   Object.entries(observed).some(([k,v])=>r.reasons[k]!==v))throw Error("readiness_count_mismatch");
 return {read_only:true,checked_at:r.checked_at,scanned:r.scanned,risk_count:r.risk_count,
  caption_risk_count:captions.length,caption_risk_outputs:captions.sort((a,b)=>a-b),reasons:observed,
  output_writes:0,provider_writes:0,publication_authorized:false};
}
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(request.method!=="GET"||url.pathname!=="/report"||url.search)return new Response("Not found",{status:404});
 if(!env.AUDIT_TOKEN||request.headers.get("Authorization")!=="Bearer "+env.AUDIT_TOKEN)return new Response("Unauthorized",{status:401});
 try{return Response.json(await readRisk(env.STUDIO_MEDIA),{headers:{"Cache-Control":"no-store"}});}
 catch{return Response.json({read_only:true,error:"risk_receipt_unavailable"},{status:503});}
}};
