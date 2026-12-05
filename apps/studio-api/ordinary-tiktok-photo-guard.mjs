// Ordinary Factory-approved TikTok photos: current canonical manifest.
import {historicalSame,historicalRecordEvidence,HISTORICAL_PROOF,HISTORICAL_RECEIPT} from "./historical-backlog-mae.mjs";
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const recId=v=>/^rec[A-Za-z0-9]{14}$/.test(String(v||""));
const media=v=>/^https:\/\/media\.chicagoshining\.com\/studio\/previews\/[A-Za-z0-9_./-]+\.jpe?g$/i.test(String(v||""))&&!String(v).includes("..");
const designedCover=v=>/^https:\/\/media\.chicagoshining\.com\/studio\/previews\/thumbnails\/[A-Za-z0-9_-]+\/cover-9x16\.png$/.test(String(v||""));
const present=v=>v!=null&&String(v).trim()!==""&&!["{}","[]","0"].includes(String(v));
const historyKeys=["Studio_3096_TikTok_Original_Links_v1","Studio_3096_Historical_Qualification","Studio_3096_Historical_MAE_Receipt","Studio_Overdue_MAE_Recovery_Receipt","SM_3159_Outage_MAE_Receipt"];
const version="ordinary-tiktok-photo-v1";
const tuple=c=>[Number(c?.order),String(c?.media_asset_record_id||c?.mediaAssetRecordId||""),String(c?.google_drive_file_id||c?.googleDriveFileId||""),String(c?.url||c?.src||"")];
// Exact #10857 original ordinary approval, independently verified bytes and
// committed historical MAE receipt. The existing durable reservation and
// first-send fence remain mandatory. No new approval or provider replay.
const recovered10857Approval={"authority":"supabase","published":false,"scheduled":true,"request_id":"dd94d909-94e4-4eae-8820-8f84f1fb6416","approved_at":"2026-12-02T12:31:54.162Z","output_number":10857,"scheduled_for":"2026-12-03T00:23:00.000Z","actor_provenance":"authenticated_factory_submission","output_record_id":"rec8I104V9gQmiOxf","profile_record_id":"recgtK8Z7eNADNtVy","scheduled_timezone":"America/New_York","tiktok_photo_package":{"version":"ordinary-tiktok-photo-v1","identity":["rec8I104V9gQmiOxf",10857,"recgtK8Z7eNADNtVy","809f401b26bfd7a6ddf514f8892cfe93b9bc212ab5d5d3dfc1183579cd76ecfb","https://media.chicagoshining.com/studio/previews/thumbnails/issue3743-10857-36a5391e79566834/cover-9x16.png","Free Ferry Views or a Liberty Island Visit?","Two ways to see Lady Liberty from New York Harbor: the free Staten Island Ferry offers skyline and Statue of Liberty views but does not stop at Liberty Island. To explore the island, take a separate ticketed ferry. Which would you choose—harbor views or an island visit? Save this before your NYC trip.",[[1,"recNysDZ8eTEItfhA","1po1UDleSiRaf9Jxow7wWOz4dToJo7snT","https://media.chicagoshining.com/studio/previews/repairs/issue3743/10857/slide-01-9b6ce7a00b84b86e.jpg"],[2,"recwjoNLYRtjdmn4q","18pB-cjG___DX4gMsuQqAFV23pnGu2mkJ","https://media.chicagoshining.com/studio/previews/repairs/issue3743/10857/slide-02-e782aa365277cffa.jpg"],[3,"rec7mAEWKnxpFOeq7","1TpzJtmtjnjHwU44ODqZtHbGKAqEH0LK1","https://media.chicagoshining.com/studio/previews/repairs/issue3743/10857/slide-03-9e798f20be4053a0.jpg"],[4,"recIw5xuV40gaUxds","1L7EBh93Ydfjd-2ClufULz6-sU3gN5hmW","https://media.chicagoshining.com/studio/previews/repairs/issue3743/10857/slide-04-ab97283686a38e71.jpg"]]]},"tiktok_forward_schedule":"ordinary-tiktok-v1","approval_actor_record_id":"recaKAksAFrEv21RO"};
const recovered10857Hashes=["9b6ce7a00b84b86ef729e67c2de6fe394e59ab5e12c628e9ad6ed44ccab27df7","e782aa365277cffaaf555d7c9e0469500673bc6c5141028b24d10cec4af7f9e0","9e798f20be4053a043222559b491a31214eb23adf04979c30c7e1d8d01c211bf","ab97283686a38e7114c1ea6eadc62ae3e07a5964454b1f23d83ab83c5eba9ee7","36a5391e79566834abbdb6fc7a8a7fdf189b80c73e7fbc129d5e812309980ef8"];
export function recoveredOrdinaryTikTokPhoto(record,nowMs=Date.now()){
 const f=record?.fields||{},p=f[HISTORICAL_PROOF],r=f[HISTORICAL_RECEIPT],a=f.SM_Factory_Supabase_Approval_Receipt;
 return record?.id===recovered10857Approval.output_record_id&&
  historicalSame(a,recovered10857Approval)&&
  p?.workflow_run==="47477611644"&&p.source_commit==="c5d0ee3860c99f407dc00d1d9450893d5e135e1f"&&
  p.original_approval_at===a.approved_at&&Date.parse(p.original_scheduled_at)===Date.parse(a.scheduled_for)&&
  historicalSame(p.technical?.sha256,recovered10857Hashes)&&
  historicalSame(p.original_history?.SM_Factory_Supabase_Approval_Receipt,a)&&
  r?.state==="committed"&&historicalRecordEvidence(record,nowMs).ok&&
  [historyKeys[0],historyKeys[3],historyKeys[4]].every(k=>f[k]==null);
}
function historyAllowed(record,bag){
 if(historyKeys.every(k=>bag[k]==null))return true;
 return recoveredOrdinaryTikTokPhoto(record)&&historyKeys.every(k=>historicalSame(bag[k],record.fields[k]));
}
export function ordinaryTikTokPhotoSnapshot(entry){
 const r=entry?.row,f=entry?.record?.fields||{},n=Number(r?.selected_clip_count),bag=r?.error_messages||{};
 if(!r||!recId(r.airtable_record_id)||entry.record?.id!==r.airtable_record_id||!recId(entry.profileId)||
   !Number.isSafeInteger(r.output_number)||r.output_number<1||r.platform!=="TikTok"||r.platform_output_type!=="TikTok Slideshow"||
   r.render_status!=="Native Photo Route"||r.image_output_selected!==true||r.asset_aspect_family!=="9:16"||
   f.Image_Publish_Mode!=="TikTok Draft"||!Number.isInteger(n)||n<1||n>34||r.image_count!==n||
   r.tiktok_draft_type!==(n===1?"Single Photo":"Photo Carousel")||
   (present(f.Image_Output_Type)&&f.Image_Output_Type!==r.tiktok_draft_type)||
   !designedCover(r.thumbnail_url)||!present(r.output_caption)||!historyAllowed(entry.record,bag))return null;
 const selected=r.selected_assets?.selected_clips,render=r.render_clip_list;
 if(!Array.isArray(selected)||!Array.isArray(render)||selected.length!==n||render.length!==n)return null;
 const clips=selected.map(tuple);
 if(!same(clips,render.map(tuple))||clips.some((c,i)=>c[0]!==i+1||!recId(c[1])||!/^[A-Za-z0-9_-]{15,}$/.test(c[2])||!media(c[3]))||
   [1,2,3].some(k=>new Set(clips.map(c=>c[k])).size!==n))return null;
 return {version,identity:[r.airtable_record_id,r.output_number,entry.profileId,r.asset_set_revision??null,r.thumbnail_url,r.output_title??null,r.output_caption,clips]};
}
export function ordinaryTikTokPhotoCount(record){
 const f=record?.fields||{},a=f.SM_Factory_Supabase_Approval_Receipt,p=a?.tiktok_photo_package,identity=p?.identity,clips=identity?.[7];
 if(p?.version!==version||!Array.isArray(identity)||identity.length!==8||!Array.isArray(clips)||
   clips.length<1||clips.length>34||identity[0]!==record.id||identity[1]!==Number(f.Output_ID)||!same(f.Content_Profile,[identity[2]])||
   a.authority!=="supabase"||a.actor_provenance!=="authenticated_factory_submission"||!recId(a.approval_actor_record_id)||
   a.output_record_id!==record.id||a.profile_record_id!==identity[2]||a.output_number!==identity[1]||
   a.scheduled!==true||a.published!==false||!present(a.request_id)||
   f.Platform!=="TikTok"||f.Platform_Output_Type!=="TikTok Slideshow"||f.Render_Status!=="Native Photo Route"||
   f.Image_Output_Selected!==true||f.Asset_Aspect_Family!=="9:16"||f.Image_Publish_Mode!=="TikTok Draft"||
   Number(f.Selected_Clip_Count)!==clips.length||Number(f.Image_Count)!==clips.length||
   f.TikTok_Draft_Type!==(clips.length===1?"Single Photo":"Photo Carousel")||
   identity[4]!==f.Thumbnail_URL||identity[6]!==f.Output_Caption||!historyAllowed(record,f))return 0;
 return clips.length;
}
export function ordinaryTikTokPhotoMatches(entry){
 const n=ordinaryTikTokPhotoCount(entry?.record),actual=ordinaryTikTokPhotoSnapshot(entry);
 const p=entry?.record?.fields?.SM_Factory_Supabase_Approval_Receipt?.tiktok_photo_package;
 return n>0&&actual?.version===version&&same(actual.identity,p?.identity)&&
   same(entry.row.error_messages?.SM_Factory_Supabase_Approval_Receipt?.tiktok_photo_package?.identity,p.identity);
}
// JPEG SOF is read from actual CDN bytes, not an extension or a row count.
export function jpegPortrait(bytes){
 if(bytes.length<4||bytes[0]!==255||bytes[1]!==216)return false;
 let i=2;
 while(i+3<bytes.length){
   if(bytes[i++]!==255)return false;
   while(bytes[i]===255)i++;
   const marker=bytes[i++];
   if(marker===0xda||marker===0xd9)return false;
   if(marker===0x01||marker>=0xd0&&marker<=0xd7)continue;
   const length=bytes[i]*256+bytes[i+1];
   if(!Number.isFinite(length)||length<2||i+length>bytes.length)return false;
   if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){
     if(length<8)return false;
     const h=bytes[i+3]*256+bytes[i+4],w=bytes[i+5]*256+bytes[i+6];
     return w>0&&h>0&&w*16===h*9;
   }
   i+=length;
 }
 return false;
}
async function portraitUrl(url,fetchImpl){
 const res=await fetchImpl(url,{method:"GET",redirect:"manual",headers:{Range:"bytes=0-65535"},signal:AbortSignal.timeout(10000)});
 if(![200,206].includes(res.status)||!/^image\/jpeg(?:;|$)/i.test(res.headers.get("content-type")||"")||!res.body){await res.body?.cancel();return false;}
 const reader=res.body.getReader(),bytes=new Uint8Array(65536);let offset=0;
 try{
  while(offset<bytes.length){const {done,value}=await reader.read();if(done)break;const chunk=value.subarray(0,bytes.length-offset);bytes.set(chunk,offset);offset+=chunk.length;}
  return jpegPortrait(bytes.subarray(0,offset));
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
async function exactPhotoHash(url,expected,fetchImpl){
 const res=await fetchImpl(url,{method:"GET",redirect:"manual",signal:AbortSignal.timeout(15000)});
 if(res.status!==200||!res.body){await res.body?.cancel();return false;}
 const reader=res.body.getReader(),parts=[];let length=0;
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>12*1024*1024)return false;parts.push(value);}
  const bytes=new Uint8Array(length);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))).map(x=>x.toString(16).padStart(2,"0")).join("");
  return digest===expected;
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export async function verifyOrdinaryTikTokPhotoPackage(entry,{rest,fetchImpl=fetch}={}){
 try{
   if(!ordinaryTikTokPhotoMatches(entry))return false;
   const q="tiktok_handoff_claims?output_record_id=eq."+encodeURIComponent(entry.record.id)+"&select=output_record_id&limit=2";
   const claims=await rest(q);if(!Array.isArray(claims)||claims.length)return false;
   const urls=ordinaryTikTokPhotoSnapshot(entry).identity[7].map(c=>c[3]);
   // Bounded parallel image reads; no provider create or schedule write.
   for(let i=0;i<urls.length;i+=4){if(!(await Promise.all(urls.slice(i,i+4).map(url=>portraitUrl(url,fetchImpl)))).every(Boolean))return false;}
   if(recoveredOrdinaryTikTokPhoto(entry.record)){
    const original=[...urls,entry.row.thumbnail_url];
    for(let i=0;i<original.length;i++)if(!await exactPhotoHash(original[i],recovered10857Hashes[i],fetchImpl))return false;
   }
   const after=await rest(q);return Array.isArray(after)&&after.length===0;
 }catch{return false;}
}
// These are destination identities, never per-output admission allowlists.
const destinations=new Map([
 ["recT2rbKX3MF7cVFU",["","https://auth.chicagoshining.com"]],
 ["recF7UAn0LkMZZrWZ",["LA_","https://auth-la.chicagoshining.com"]],
 ["recgtK8Z7eNADNtVy",["NYC_","https://auth-nyc.chicagoshining.com"]],
 ["recpNlNn6U6eq0M9r",["MIAMI_","https://auth-miami.chicagoshining.com"]]
]);
export async function verifyOrdinaryTikTokOwner(entry,{rest,fetchImpl=fetch}={}){
 try{
   const d=destinations.get(entry?.profileId),f=entry?.record?.fields||{};
   if(!d||!same(f.Content_Profile,[entry.profileId])||entry.row?.platform!=="TikTok")return false;
   const [prefix,base]=d,names=[prefix+"TIKTOK_HANDLE",prefix+"TIKTOK_WORKER_BASE_URL"];
   const rows=await rest("engagement_settings?select=payload&payload->>Setting_Name=in.("+names.join(",")+")&payload->>source=eq.pipeline&limit=5");
   if(!Array.isArray(rows)||rows.length!==2)return false;
   const values=new Map();
   for(const row of rows){const p=row?.payload;if(!p||!names.includes(p.Setting_Name)||values.has(p.Setting_Name)||p.source!=="pipeline"||String(p.Active).toLowerCase()!=="true")return false;values.set(p.Setting_Name,String(p.Setting_Value||"").trim());}
   const norm=v=>String(v||"").trim().replace(/^@/,"").toLowerCase(),expected=norm(values.get(names[0]));
   if(!/^[a-z0-9_.]{1,24}$/.test(expected)||values.get(names[1])!==base)return false;
   const response=await fetchImpl(base+"/tiktok/status",{method:"GET",redirect:"manual",signal:AbortSignal.timeout(15000),headers:{Accept:"application/json"}});
   if(response.status!==200)return false;
   const status=await response.json();
   return status?.ok===true&&status.authorized===true&&(status.inbox_draft_scopes_granted??status.posting_scopes_granted??status.required_scopes_granted)===true&&norm(status.creator_username)===expected;
 }catch{return false;}
}
