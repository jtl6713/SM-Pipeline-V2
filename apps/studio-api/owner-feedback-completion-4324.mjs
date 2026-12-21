// Exact owner-authorized December 13 revision cohort. Not a generic hold-release path.
import {scopedMixQuality} from "./factory-scoped-mix-4324.mjs";
const RID="2b20502e-7c49-47c5-a0ae-f603fae66811",CID="e68e47f6-1331-4a3d-b05a-888a30c929ba",REQUEST="recb8pbWzuM6ZA3Zm",REV="fpr-8dfc5b72a6534dd5a79be759b2424324",PROFILE="aa4b857d-e588-46aa-97ba-77cdd3c25dff";
const SCRIPT="Downtown Los Angeles tells its story through two very different kinds of architecture. The Sixth Street Viaduct frames the skyline with sweeping concrete arches. On Broadway, historic movie palaces and Art Deco facades bring the theater district to life. Save this for your next walk through downtown LA.";
const TARGETS={11838:"recZI7r49CimetDLM",11839:"recWPoXPAsoNc7IfG",11840:"recZNYA7IrEvgFOvF",11841:"recnWxa7Hf3wJYxi2",11842:"recEenCZMReWUh0BU",11844:"recwDB7ljQFGxWg5h"};
const MIXES=[["cf7c8c13-6c65-4b37-a2a1-2f2b40af1179",11790,"recq0605L8XrZbODp"],["cf7c8c13-6c65-4b37-a2a1-2f2b40af1177",11797,"receTWWl1nYV8rB0b"]];
const reason="Recovery fanout requires separate safety verification before publishing.";
const one=a=>Array.isArray(a)&&a.length===1?a[0]:null;
const obj=x=>{try{return typeof x==="string"?JSON.parse(x):x}catch{return null}};
const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
const same=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
const ids=a=>Array.isArray(a)?[...a].sort():[];
const noProvider=o=>!o.test_run_id&&!o.published_at&&!o.platform_post_url&&!o.platform_publish_response&&!o.platform_publish_response_text&&!o.auto_publish_enabled&&!Object.entries(o.error_messages||{}).some(([k,v])=>v&&v!=="0"&&/^(Platform_(Post|Media)_ID|Publish_(Started|Locked)_At|Publish_Locked_By|Studio_Publish_Dispatch_(At|Count)|Last_Publish_Attempt_At|Publish_Attempt_Count|.*(Publish|Story|Reel|Carousel)_Container_ID|YouTube_(Video_ID|Upload_ID)|TikTok_(Draft_Publish_ID|Publish_ID)|FB_(Post|Video|Reel)_ID)$/i.test(k));
const noClocks=o=>!o.scheduled_post_date&&!o.studio_scheduled_at&&!o.youtube_scheduled_publish_at;
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),x=>x.toString(16).padStart(2,"0")).join("");
const shaText=s=>sha(new TextEncoder().encode(s));
function exactFamily(rows,outputs){
 return Array.isArray(rows)&&rows.length===6&&Array.isArray(outputs)&&outputs.length===6&&new Set(outputs.map(o=>o.id)).size===6&&
  outputs.every(o=>TARGETS[o.output_number]===o.airtable_record_id&&o.content_item_id===CID&&o.content_profile_id===PROFILE&&rows.filter(p=>p.enabled===true&&p.production_request_id===RID&&p.content_item_id===CID&&p.platform_output_id===o.id&&p.platform===o.platform&&p.output_type===o.studio_output_type&&same(o.error_messages?.Production_Request_Output,[p.airtable_record_id])).length===1);
}
async function verifyBytes(o,bucket){
 const bag=o.error_messages||{},p=obj(bag.Studio_Media_Contract_Receipt_JSON),t=p?.renderer_terminal_proof,k=p?.contract,e=p?.encoded,r=p?.r2_preview_proof,props=o.remotion_props;
 const key="studio/previews/"+o.airtable_record_id+"/jobs/"+o.remotion_job_id+".mp4";
 if(o.render_status!=="Rendered"||!props||p?.version!==1||p.job_id!==o.remotion_job_id||!p.drive_file_id||!o.final_file_url?.includes("/"+p.drive_file_id+"/")||
  p.preview_url!==o.studio_preview_url||o.studio_preview_url!=="https://media.chicagoshining.com/"+key||bag.Studio_Preview_R2_Key!==key||
  !/^[a-f0-9]{64}$/.test(p.sha256||"")||!Number.isSafeInteger(p.size_bytes)||p.size_bytes<=1000||p.size_bytes>32*1024*1024||
  t?.ok!==true||t.schema!=="studio.selected-photo-terminal.1"||t.job_id!==o.remotion_job_id||t.status!=="completed"||t.artifact?.sha256!==p.sha256||t.artifact?.size_bytes!==p.size_bytes||
  r?.schema!=="studio.r2-render-preview.1"||r.key!==key||r.sha256!==p.sha256||r.size_bytes!==p.size_bytes||
  k?.required_audio?.voiceover!==true||k.required_audio.music!==true||k.frames!==o.render_total_frames||k.frames!==props.durationInFrames||k.fps!==props.fps||!(k.fps>0)||
  e?.audio_streams!==1||!(e.peak_db>-35)||!(e.mean_db>-50)||e.width!==k.width||e.height!==k.height||Math.abs(e.duration_seconds-k.frames/k.fps)>Math.max(1/k.fps,.035)+.005)return false;
 for(const n of ["voiceover","music"]){const url=props[n]?.url;if(!url||!(props[n]?.volume>0)||await shaText(url)!==k.input_source_hashes?.[n])return false;}
 const media=await bucket.get(key);
 if(!media||media.size!==p.size_bytes)return false;
 const bytes=await media.arrayBuffer();
 return bytes.byteLength===p.size_bytes&&await sha(bytes)===p.sha256;
}
async function inspectMix({read,write,bucket},revision,number,record){
 const s=one(await read("factory_scoped_mix_4324?revision_id=eq."+revision+"&select=*&limit=2"));
 if(!s||s.output_record_id!==record||s.mix?.owner_feedback_recovery?.schema!=="studio.owner-mix-recovery.1"||s.mix.music!==.57||s.mix.voice!==1.5||s.mix.ducked!==.1995||s.state!=="attached")return {number,skipped:"awaiting_render"};
 const o=one(await read("platform_outputs?id=eq."+s.output_id+"&select=*&limit=2"));
 if(o?.output_number!==number||o.airtable_record_id!==record||!noProvider(o)||!noClocks(o)||!scopedMixQuality(o,s))return {number,skipped:"awaiting_exact_mix_media"};
 const original=s.mix.owner_feedback_recovery.original_props;
 if(!original||original.music?.volume!==.6||!same(s.payload,{...original,filename:o.output_filename,music:{...original.music,volume:.57}})||!same(obj(o.error_messages?.Studio_Media_Contract_Receipt_JSON)?.contract?.input_source_hashes,s.mix.owner_feedback_recovery.original_media_proof?.contract?.input_source_hashes)||!await verifyBytes(o,bucket))return {number,skipped:"independent_mix_qa_pending"};
 const result=await write("rpc/studio_4324_reconcile_scoped_mix",{p_revision:revision,p_expected:o,p_action:"complete"});
 return {number,quality:result?.accepted===true?"verified_and_released_for_human_review":"cas_unconfirmed",publishing_authorized:false};
}
export async function completeOwnerFeedback4324({read,write,bucket,finalizeLa,verifyLa,runnerReady,clock=()=>new Date()}){
 if(!bucket||!await runnerReady())return {skipped:"protected_runner_not_ready"};
 const result={mixes:[]};
 // Each mix is independent; one failing render cannot block the other or LA.
 for(const [rev,n,rec] of MIXES){try{result.mixes.push(await inspectMix({read,write,bucket},rev,n,rec));}catch(e){result.mixes.push({number:n,error:String(e?.message||e).slice(0,160)});}}
 const req=one(await read("production_requests?id=eq."+RID+"&select=*&limit=2"));
 const job=req?.production_job,original=job?.owner_feedback_recovery,prior=job?.previous_outputs;
 if(req?.airtable_record_id!==REQUEST||req.promoted_content_item_id!==CID||job?.job_id!==REV||original?.schema!=="studio.owner-la-narration-recovery.1"||original.exact_script!==SCRIPT||req.publish_status?.Requested_Script!==SCRIPT||req.publish_status?.Script_Mode!=="Force exact"||!same(req.master_assets,original.original_master_assets)||!same(ids(prior?.map(o=>o.id)),ids(Object.values(TARGETS))))return {...result,la:"exact_revision_not_available"};
 if(!String(req.production_notes||"").includes("[factory-producer-revision id="+REV+" state=pending]"))return {...result,la:"no_pending_revision"};
 const receipt=one(await read("factory_revision_receipts_4324?revision_id=eq."+REV+"&select=*&limit=2"));
 if(receipt?.request_id!==RID||receipt.actor!=="owner-authorized-recovery"||receipt.producer_queued!==true||!same(ids(receipt.output_ids),ids(Object.values(TARGETS))))return {...result,la:"receipt_unverified"};
 const [rows,outputs,parents]=await Promise.all([read("production_request_outputs?production_request_id=eq."+RID+"&enabled=eq.true&select=*&limit=7"),read("platform_outputs?content_item_id=eq."+CID+"&select=*&limit=7"),read("content_items?id=eq."+CID+"&select=*&limit=2")]);
 const parent=one(parents);
 if(parent?.airtable_record_id!=="recmjbPFePUVrx1qd"||parent.content_profile_id!==PROFILE||!exactFamily(rows,outputs))return {...result,la:"family_changed"};
 if(req.request_status==="Draft"&&job.step==="themes"){
  if(!outputs.every(o=>{const old=prior.find(p=>p.id===o.airtable_record_id);return noProvider(o)&&o.do_not_publish===true&&o.publish_hold_source==="pipeline"&&o.publish_hold_reason===reason&&o.publish_status==="Not Ready"&&o.remotion_job_id===old?.job_id&&o.final_file_url===old?.final_file_url&&o.studio_preview_url===old?.studio_preview_url&&o.output_status===old?.output_status&&o.review_status===old?.review_status&&o.render_status===old?.render_status&&!o.studio_scheduled_at&&!o.youtube_scheduled_publish_at&&(!o.scheduled_post_date||o.studio_output_type==="Story");}))return {...result,la:"original_output_changed"};
  const leases=await read("studio_global_workload_leases?lease_until=gt."+encodeURIComponent(clock().toISOString())+"&select=lease_until&limit=1");
  if(!Array.isArray(leases)||leases.length)return {...result,la:"workload_active"};
  const key="studio/recovery/4324/la-broadway/"+REV+".json";
  if(!await bucket.put(key,JSON.stringify({revision:REV,state:"reserved",at:clock().toISOString()}),{onlyIf:{etagDoesNotMatch:"*"},httpMetadata:{contentType:"application/json"}}))return {...result,la:"existing_promotion_claim"};
  let state="returned_readback_required",error=null;try{await finalizeLa();}catch(e){state="uncertain_no_automatic_repeat";error=String(e?.message||e).slice(0,180);}
  await bucket.put(key,JSON.stringify({revision:REV,state,error,at:clock().toISOString()}),{httpMetadata:{contentType:"application/json"}});
  return {...result,la:state,error};
 }
 if(req.request_status!=="Promoted"||job.step!=="done")return {...result,la:"awaiting_producer"};
 // Require fresh media and actual R2 bytes for all six; the existing exact
 // Producer QA handles formal return to Factory only after this stronger gate.
 if(parent.extras?.Voiceover_Script!==SCRIPT||parent.voiceover_status!=="Generated"||!parent.extras?.Voiceover_URL)return {...result,la:"narration_not_verified"};
 for(const o of outputs){
  const old=prior.find(p=>p.id===o.airtable_record_id),p=obj(o.error_messages?.Studio_Media_Contract_Receipt_JSON),v=o.remotion_props?.voiceover?.url;
  if(!noProvider(o)||!noClocks(o)||o.do_not_publish!==true||o.publish_hold_source!=="pipeline"||o.publish_hold_reason!==reason||o.publish_status!=="Not Ready"||o.output_status!=="Ready for Review"||o.remotion_job_id===old?.job_id||o.final_file_url===old?.final_file_url||o.studio_preview_url===old?.studio_preview_url||p?.sha256===old?.original_media_proof?.sha256||p?.contract?.input_source_hashes?.voiceover===old?.original_media_proof?.contract?.input_source_hashes?.voiceover)return {...result,la:"fresh_output_evidence_pending",number:o.output_number};
  if(o.studio_output_type==="Story"){const story=obj(o.error_messages?.Studio_Story_Voiceover_Receipt_JSON);if(story?.state!=="verified"||!story.text||/Chicago/i.test(story.text)||!/downtown LA|Los Angeles/i.test(story.text)||!SCRIPT.includes(story.text)||!story.fingerprint||!v?.includes(story.fingerprint)||story.fingerprint===obj(old.original_story_receipt)?.fingerprint)return {...result,la:"story_narration_unverified",number:o.output_number};}
  else{let id;try{id=new URL(v).searchParams.get("id");}catch{}if(!id||id!==parent.extras?.Voiceover_Google_Drive_File_ID)return {...result,la:"main_narration_source_unverified",number:o.output_number};}
  if(!await verifyBytes(o,bucket))return {...result,la:"preview_bytes_unverified",number:o.output_number};
 }
 await verifyLa();
 return {...result,la:"independent_qa_return_attempted",publishing_authorized:false};
}
