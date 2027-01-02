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
// Exact owner-authorized Drive connector metadata, independently re-read on
// Jan 2. Both private owner-only objects had the pinned SHA256, MD5, size and
// JPEG type. No file download or sharing change. Short-lived fallback applies
// ONLY when the Worker cannot obtain provider evidence, never when provider
// evidence contradicts the identity/bytes. Catalog revision must also match.
export const EXACT_ALIAS_EXTERNAL_EVIDENCE_EPOCH="2027-01-02T03:06:00Z";
const EXTERNAL_EVIDENCE_TTL_MS=60*60*1000;
const EXTERNAL_CATALOG_REVISION=/^2026-11-12[T ]06:04:24\.499233(?:Z|\+00(?::00)?)$/;
export function exactAliasExternalObservationFresh(nowMs){
  const observed=Date.parse(EXACT_ALIAS_EXTERNAL_EVIDENCE_EPOCH);
  return Number.isFinite(nowMs)&&nowMs>=observed&&nowMs-observed<EXTERNAL_EVIDENCE_TTL_MS;
}
const unavailable=()=>({status:"unavailable"}),contradicted=()=>({status:"contradicted"}),verified=()=>({status:"verified"});
export async function exactAliasDriveObservation(env,fetcher=fetch){
  const clientId=String(env.GOOGLE_CLIENT_ID||"").trim(),secret=String(env.GOOGLE_CLIENT_SECRET||"").trim(),refresh=String(env.GOOGLE_REFRESH_TOKEN||"").trim();
  if(!clientId||!secret||!refresh)return unavailable();
  try{
    const token=await fetcher("https://oauth2.googleapis.com/token",{method:"POST",redirect:"error",signal:AbortSignal.timeout(4000),
      headers:{"Content-Type":"application/x-www-form-urlencoded"},
      body:new URLSearchParams({client_id:clientId,client_secret:secret,refresh_token:refresh,grant_type:"refresh_token"})});
    if(!token.ok)return unavailable();
    const {access_token}=await token.json();
    if(typeof access_token!=="string"||!access_token)return unavailable();
    const proofs=await Promise.all([exact.original,exact.replacement].map(async id=>{
      try{
        const r=await fetcher("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(id)+"?fields=id,mimeType,size,sha256Checksum,md5Checksum,trashed&supportsAllDrives=true",
          {redirect:"error",signal:AbortSignal.timeout(4000),headers:{Authorization:"Bearer "+access_token}});
        if(!r.ok)return unavailable();
        const f=await r.json();
        return f.id===id&&f.trashed===false&&f.mimeType==="image/jpeg"&&String(f.size)===String(exact.size)&&f.sha256Checksum===exact.sha256&&f.md5Checksum===exact.md5?verified():contradicted();
      }catch{return unavailable();}
    }));
    return proofs.some(p=>p.status==="contradicted")?contradicted():proofs.every(p=>p.status==="verified")?verified():unavailable();
  }catch{return unavailable();}
}
export async function exactAliasDriveProof(env,fetcher=fetch){
  return (await exactAliasDriveObservation(env,fetcher)).status==="verified";
}
export async function resolveExactLegacyAlias({row,slides,sources,assets,profile,read,verify,at}){
  if(row?.output_number!==exact.number||row.airtable_record_id!==exact.output||row.content_profile_id!==exact.profile||
     profile!==exact.catalogProfile||!Array.isArray(slides)||slides.length!==3||!Array.isArray(sources)||sources.length!==3||
     !Array.isArray(assets)||assets.length!==2||
     slides.some((s,i)=>s.id!==exact.slides[i]||sources[i].drive!==exact.drives[i])||
     !assets.every(a=>[exact.drives[0],exact.drives[2]].includes(a.google_drive_file_id))||
     new Set(assets.map(a=>a.google_drive_file_id)).size!==2||typeof verify!=="function")return null;
  const found=await read("media_assets?airtable_record_id=eq."+exact.catalog+"&select=airtable_record_id,google_drive_file_id,active,do_not_use,asset_status,rights:metadata->>rights_status,profile:metadata->>content_profile_airtable_id,updated_at&limit=2");
  if(!Array.isArray(found)||found.length!==1)return null;
  const a=found[0],f=slides[1].fields;
  if(a.airtable_record_id!==exact.catalog||a.google_drive_file_id!==exact.replacement||a.active!==true||a.do_not_use!==false||
     a.asset_status!=="Available"||a.rights!=="Owned"||a.profile!==profile||
     (f["Google Drive File ID"]!=null&&f["Google Drive File ID"]!=="")||
     (f.Asset_Family_Key!=null&&f.Asset_Family_Key!=="")||f[EXACT_ALIAS_RECEIPT])return null;
  const proof=await verify();
  const live=proof===true||proof?.status==="verified";
  const external=proof?.status==="unavailable"&&EXTERNAL_CATALOG_REVISION.test(a.updated_at||"")&&exactAliasExternalObservationFresh(Date.parse(at));
  if(!live&&!external)return null;
  const receipt={at,original_source_url:f.Asset_4x5_File_URL,original_drive_id:exact.original,replacement_drive_id:exact.replacement,
    catalog_record_id:exact.catalog,sha256:exact.sha256,md5:exact.md5,size:exact.size,proof:live?"both_current_drive_metadata_match_pinned_source":"independent_owner_connector_metadata_matches_pinned_source",
    ...(external?{observed_at:EXACT_ALIAS_EXTERNAL_EVIDENCE_EPOCH,catalog_revision:a.updated_at,source_modified_at:"2026-11-09T01:56:57.992Z",replacement_modified_at:"2026-11-09T01:56:29.837Z",provider_access:"owner_only_private",runtime_provider_evidence:"unavailable"}:{})};
  return {assets:[...assets,a],slides:slides.map((s,i)=>i===1?{...s,fields:{...f,Asset_4x5_File_URL:f.Asset_4x5_File_URL.replace("/d/"+exact.original+"/","/d/"+exact.replacement+"/"),[EXACT_ALIAS_RECEIPT]:receipt}}:s)};
}
