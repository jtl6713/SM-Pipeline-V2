// Exact restored #3096 native TikTok packages only. No provider or row writes.
const scopes=new Map([
 ["recx8BrHMemXATmYc",{number:10916,profile:"recgtK8Z7eNADNtVy",count:4}],
 ["recorT18VvqOTUFMq",{number:10920,profile:"recgtK8Z7eNADNtVy",count:8}],
 ["rectmXzJfDC0r4dtn",{number:10942,profile:"recpNlNn6U6eq0M9r",count:4}],
]);
const restoration="Studio_3096_TikTok_Original_Links_v1";
const qualification="Studio_3096_Historical_Qualification";
const committed="Studio_3096_Historical_MAE_Receipt";
const shaOK=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const present=v=>v!=null&&String(v).trim()!==""&&String(v)!=="{}"&&String(v)!=="[]";
export function restoredTikTokPhotoCount(record){
 const s=scopes.get(record?.id),f=record?.fields||{},p=f[restoration],q=f[qualification],m=f[committed];
 if(!s||f.Platform!=="TikTok"||f.Platform_Output_Type!=="TikTok Slideshow"||f.Render_Status!=="Native Photo Route"||
    Number(f.Output_ID)!==s.number||!same(f.Content_Profile,[s.profile])||
    Number(f.Selected_Clip_Count)!==s.count||Number(f.Image_Count)!==s.count||
    Number(f.TikTok_9x16_Ready_Count)!==s.count||f.Image_Output_Selected!==true||
    f.Asset_Aspect_Family!=="9:16"||f.TikTok_Draft_Type!=="Photo Carousel"||
    f.Image_Publish_Mode!=="TikTok Draft"||
    (present(f.Image_Output_Type)&&f.Image_Output_Type!=="Photo Carousel")||
    !["","Waiting for Schedule","Ready for Assets"].includes(String(f.TikTok_Draft_Status||""))||
    p?.version!=="3096-tiktok-original-links-v1"||p.creative_changed!==false||p.provider_writes!==0||
    p.qualification_required!==true||p.source_workflow!=="46361232094"||
    p.original_approval_at!==f.Review_Decision_At||
    q?.output_record_id!==record.id||q.profile_record_id!==s.profile||
    q.original_approval_at!==p.original_approval_at||q.technical?.original_approved_revision!==true||
    q.technical?.source_ownership!==true||q.technical?.full_decode!==true||
    q.technical?.geometry_duration_audio!==true||!Array.isArray(p.sources)||p.sources.length!==s.count||
    !same(q.technical.sha256,p.sources.map(x=>x.sha))||
    !p.sources.every((x,i)=>x.order===i+1&&shaOK(x.sha))||
    m?.state!=="committed"||m.output_record_id!==record.id||m.profile_record_id!==s.profile||
    m.output_type!=="TikTok Slideshow"||m.platform!=="TikTok"||
    ["TikTok_Draft_Publish_ID","TikTok_Draft_Response_JSON","Publish_Started_At","Publish_Locked_By",
     "Publish_Locked_At","Studio_Publish_Dispatch_At","Studio_Publish_Dispatch_Count","Last_Publish_Attempt_At"]
       .some(k=>present(f[k])))return 0;
 return s.count;
}
const identity=c=>[c?.order,c?.mediaAssetRecordId||c?.media_asset_record_id,c?.googleDriveFileId||c?.google_drive_file_id,c?.url||c?.src];
const MAX_IMAGE=20*1024*1024,MAX_PACKAGE=80*1024*1024;
async function checkedHash(fetchImpl,url,remaining){
 const res=await fetchImpl(url,{method:"GET",redirect:"manual",signal:AbortSignal.timeout(15000)});
 if(res.status!==200||!/^image\/jpeg(?:;|$)/i.test(res.headers.get("content-type")||"")||!res.body){await res.body?.cancel();return null;}
 const size=Number(res.headers.get("content-length")||0);
 if(size>MAX_IMAGE||size>remaining){await res.body.cancel();return null;}
 const reader=res.body.getReader(),chunks=[];let length=0;
 try{
   for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;
     if(length>MAX_IMAGE||length>remaining){await reader.cancel();return null;}chunks.push(value);}
 }finally{reader.releaseLock();}
 if(length<128)return null;
 const bytes=new Uint8Array(length);let off=0;for(const c of chunks){bytes.set(c,off);off+=c.length;}
 if(bytes[0]!==255||bytes[1]!==216||bytes[2]!==255)return null;
 const digest=await crypto.subtle.digest("SHA-256",bytes);
 return {length,hash:Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("")};
}
export async function verifyRestoredTikTokPhotoPackage(entry,{rest,fetchImpl=fetch}={}){
 try{
 const r=entry?.row,record=entry?.record,n=restoredTikTokPhotoCount(record),s=scopes.get(record?.id);
 if(!r||!n||!s||r.output_number!==s.number||entry.profileId!==s.profile||r.airtable_record_id!==record.id||
    r.image_count!==n||r.tiktok_9x16_ready_count!==n||r.selected_clip_count!==n||r.image_output_selected!==true||
    r.asset_aspect_family!=="9:16"||r.tiktok_draft_type!=="Photo Carousel")return false;
 const p=r.error_messages?.[restoration],selected=r.selected_assets?.selected_clips,render=r.render_clip_list,links=r.error_messages?.["Carousel Slides"];
 if(!same(p,record.fields[restoration])||!Array.isArray(selected)||!Array.isArray(render)||!Array.isArray(links)||
   selected.length!==n||render.length!==n||links.length!==n||new Set(links).size!==n)return false;
 const slidesQuery="carousel_slides?fields->PO_Output_ID=cs."+encodeURIComponent(JSON.stringify([s.number]))+
   "&select=airtable_record_id,current_order,deleted_from_carousel,fields&order=current_order.asc,airtable_record_id.asc&limit=12";
 const claimsQuery="tiktok_handoff_claims?output_record_id=eq."+encodeURIComponent(record.id)+"&select=output_record_id&limit=2";
 const [slides,claims]=await Promise.all([rest(slidesQuery),rest(claimsQuery)]);
 if(!Array.isArray(slides)||slides.length!==n||!Array.isArray(claims)||claims.length)return false;
 let remaining=MAX_PACKAGE;const seen=new Set(),families=new Set(),driveIds=new Set();
 for(let i=0;i<n;i++){
   const x=p.sources[i],row=slides[i],f=row?.fields||{},a=[i+1,x.family,x.drive_id,x.url];
   if(!same(identity(selected[i]),a)||!same(identity(render[i]),a)||
      !/^https:\/\/media\.chicagoshining\.com\/studio\/previews\/item4\/[A-Za-z0-9_./-]+\.jpg$/.test(x.url)||
      !/^rec[A-Za-z0-9]{14}$/.test(x.family)||!/^[A-Za-z0-9_-]{15,}$/.test(x.drive_id)||
      seen.has(x.url)||families.has(x.family)||driveIds.has(x.drive_id)||
      row.airtable_record_id!==links[i]||row.current_order!==i+1||row.deleted_from_carousel!==false||
      !same(f["PO_Output_ID"],[s.number])||!same(f["Platform Output"],[record.id])||
      f["Slide Number"]!==i+1||f["Current Order"]!==i+1||f.Asset_Family_Key!==x.family||
      f["Google Drive File ID"]!==x.drive_id||f["Final Image URL"]!==x.url||
      f.Asset_9x16_Public_URL!==x.url||f.Asset_9x16_Public_Status!=="Ready"||
      f["Review Status"]!=="Final Approved"||f["Approved For Final"]!==true||f.Shared_Asset_Approved!==true||
      ["IG_Child_Container_ID","FB_Photo_ID","IG_Child_Container_Response_JSON","FB_Photo_Response_JSON"].some(k=>present(f[k])))return false;
   const proof=f.Studio_3096_Original_Approval_Restoration;
   if(proof?.sha256!==x.sha||proof.drive_public_identical!==true||proof.creative_changed!==false||
      proof.original_output_record!==record.id||proof.original_approval_at!==p.original_approval_at||
      proof.source_workflow!==p.source_workflow)return false;
   const got=await checkedHash(fetchImpl,x.url,remaining);
   if(!got||got.hash!==x.sha)return false;
   remaining-=got.length;seen.add(x.url);families.add(x.family);driveIds.add(x.drive_id);
 }
 const [after,afterClaims]=await Promise.all([rest(slidesQuery),rest(claimsQuery)]);
 return same(after,slides)&&Array.isArray(afterClaims)&&afterClaims.length===0;
 }catch{return false;}
}

// Exact connected-account readback. Only public handle and fixed base URL
// configuration are read; never retrieve the provider secret or refresh OAuth.
export async function verifyRestoredTikTokOwner(entry,{rest,fetchImpl=fetch}={}){
 try{
  const scope=scopes.get(entry?.record?.id);
  if(!scope||scope.profile!==entry.profileId||scope.number!==entry.row?.output_number)return false;
  const owner=scope.profile==="recgtK8Z7eNADNtVy"?{prefix:"NYC_",base:"https://auth-nyc.chicagoshining.com"}:
   scope.profile==="recpNlNn6U6eq0M9r"?{prefix:"MIAMI_",base:"https://auth-miami.chicagoshining.com"}:null;
  if(!owner)return false;
  const names=[owner.prefix+"TIKTOK_HANDLE",owner.prefix+"TIKTOK_WORKER_BASE_URL"];
  const rows=await rest("engagement_settings?select=payload&payload->>Setting_Name=in.("+names.join(",")+")&payload->>source=eq.pipeline&limit=5");
  if(!Array.isArray(rows)||rows.length!==2)return false;
  const vals=new Map();
  for(const row of rows){
   const p=row?.payload;
   if(!p||!names.includes(p.Setting_Name)||vals.has(p.Setting_Name)||p.source!=="pipeline"||String(p.Active).toLowerCase()!=="true")return false;
   vals.set(p.Setting_Name,String(p.Setting_Value||"").trim());
  }
  const handle=v=>String(v||"").trim().replace(/^@/,"").toLowerCase();
  const expected=handle(vals.get(names[0]));
  if(!/^[a-z0-9_.]{1,24}$/.test(expected)||vals.get(names[1])!==owner.base)return false;
  const response=await fetchImpl(owner.base+"/tiktok/status",{method:"GET",redirect:"manual",signal:AbortSignal.timeout(15000),headers:{Accept:"application/json"}});
  if(response.status!==200)return false;
  const status=await response.json();
  return status?.ok===true&&status.authorized===true&&status.required_scopes_granted===true&&handle(status.creator_username)===expected;
 }catch{return false;}
}
