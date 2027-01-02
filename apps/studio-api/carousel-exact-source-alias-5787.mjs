// #5787: exact, independently measured source alias for one legacy approved
// carousel. No filename-based inference, creative changes or publisher writes.
export const EXACT_ALIAS = Object.freeze({
  number:10006, output:"recSbBoXbYtlYSZ1w", profile:"63c2e81b-0cd1-423d-a033-11366e69bdee",
  catalogProfile:"recgtK8Z7eNADNtVy", catalog:"recrGPrxUo1mQXW87",
  original:"16Q2TjTbMzUxJU7HO_ZMB6SKb_zK4Tgtc", replacement:"1YhPozCo8rtbWvAdiMWjEPirwY0wfkKpf",
  sha256:"ef8488d0c6ff16809b4b44996f0b72fc9c5d04e23f295cdfeb831b0b67b0fcfa",
  md5:"ae28abd9c178e3df9533ddb8e3113d2c", size:298808,
  slides:Object.freeze(["dfdd1a67-5d77-4de6-8714-2577bee08d66","5dc094e6-ef1f-479b-b41b-1679ed4f08a4","63655dc6-7fbf-41ed-b1dd-3c995a5899b0"]),
  drives:Object.freeze(["1vQdmUFws1qaq-AzFtiemQytLDOlhReq_","16Q2TjTbMzUxJU7HO_ZMB6SKb_zK4Tgtc","1-Jn1hFp9qFRcGYYU3G562AGGchGG56ig"])
});
export const EXACT_ALIAS_RECEIPT="Studio_5787_Exact_Drive_Alias_v1";
const exact=EXACT_ALIAS;
export async function exactAliasDriveProof(env,fetcher=fetch){
  if(!env.GOOGLE_CLIENT_ID||!env.GOOGLE_CLIENT_SECRET||!env.GOOGLE_REFRESH_TOKEN)return false;
  try{
    const token=await fetcher("https://oauth2.googleapis.com/token",{method:"POST",redirect:"error",signal:AbortSignal.timeout(4000),
      body:new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,refresh_token:env.GOOGLE_REFRESH_TOKEN,grant_type:"refresh_token"})});
    if(!token.ok)return false;
    const {access_token}=await token.json();
    if(typeof access_token!=="string"||!access_token)return false;
    const proofs=await Promise.all([exact.original,exact.replacement].map(async id=>{
      const r=await fetcher("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(id)+"?fields=id,mimeType,size,sha256Checksum,md5Checksum,trashed&supportsAllDrives=true",
        {redirect:"error",signal:AbortSignal.timeout(4000),headers:{Authorization:"Bearer "+access_token}});
      if(!r.ok)return false;
      const f=await r.json();
      return f.id===id&&f.trashed===false&&f.mimeType==="image/jpeg"&&String(f.size)===String(exact.size)&&f.sha256Checksum===exact.sha256&&f.md5Checksum===exact.md5;
    }));
    return proofs.every(Boolean);
  }catch{return false;}
}
export async function resolveExactLegacyAlias({row,slides,sources,assets,profile,read,verify,at}){
  if(row?.output_number!==exact.number||row.airtable_record_id!==exact.output||row.content_profile_id!==exact.profile||
     profile!==exact.catalogProfile||!Array.isArray(slides)||slides.length!==3||!Array.isArray(sources)||sources.length!==3||
     !Array.isArray(assets)||assets.length!==2||
     slides.some((s,i)=>s.id!==exact.slides[i]||sources[i].drive!==exact.drives[i])||
     !assets.every(a=>[exact.drives[0],exact.drives[2]].includes(a.google_drive_file_id))||
     new Set(assets.map(a=>a.google_drive_file_id)).size!==2||typeof verify!=="function")return null;
  const found=await read("media_assets?airtable_record_id=eq."+exact.catalog+"&select=airtable_record_id,google_drive_file_id,active,do_not_use,asset_status,rights:metadata->>rights_status,profile:metadata->>content_profile_airtable_id&limit=2");
  if(!Array.isArray(found)||found.length!==1)return null;
  const a=found[0],f=slides[1].fields;
  if(a.airtable_record_id!==exact.catalog||a.google_drive_file_id!==exact.replacement||a.active!==true||a.do_not_use!==false||
     a.asset_status!=="Available"||a.rights!=="Owned"||a.profile!==profile||
     (f["Google Drive File ID"]!=null&&f["Google Drive File ID"]!=="")||
     (f.Asset_Family_Key!=null&&f.Asset_Family_Key!=="")||f[EXACT_ALIAS_RECEIPT]||
     !(await verify()))return null;
  const receipt={at,original_source_url:f.Asset_4x5_File_URL,original_drive_id:exact.original,replacement_drive_id:exact.replacement,
    catalog_record_id:exact.catalog,sha256:exact.sha256,md5:exact.md5,size:exact.size,proof:"both_current_drive_metadata_match_pinned_source"};
  return {assets:[...assets,a],slides:slides.map((s,i)=>i===1?{...s,fields:{...f,Asset_4x5_File_URL:f.Asset_4x5_File_URL.replace("/d/"+exact.original+"/","/d/"+exact.replacement+"/"),[EXACT_ALIAS_RECEIPT]:receipt}}:s)};
}
