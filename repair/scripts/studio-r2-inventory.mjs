// Issue #3498: isolated, temporary audit Worker. GET metadata only.
// Never return keys, provider bytes, binding names, tokens or deletion authority.
const LIMIT=500;
const validToken=s=>typeof s==="string"&&s.length>=32&&s.length<=128;
function equal(a,b){
  if(!validToken(a)||!validToken(b)||a.length!==b.length)return false;
  let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;
}
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
function role(k){
  if(k.startsWith("studio/previews/branding/"))return "branding_protected";
  if(k.startsWith("studio/previews/item4/"))return "item4_protected";
  if(k.startsWith("studio/previews/story-voiceover/"))return "story_voiceover_protected";
  if(k.startsWith("studio/previews/"))return "preview_protected";
  if(k.startsWith("publish/"))return "publish_protected";
  if(k.startsWith("studio/recovery/"))return "recovery_protected";
  if(k.startsWith("studio/"))return "studio_other_unknown";
  return "unknown_protected";
}
function type(k){const ext=k.split(".").pop().toLowerCase();return ["mp4","mov","jpg","jpeg","png","webp","wav","mp3","json"].includes(ext)?ext:"other";}
export default {async fetch(request,env){
  const url=new URL(request.url);
  const supplied=(request.headers.get("Authorization")||"").replace(/^Bearer /,"");
  const expires=Number(env.AUDIT_EXPIRES_AT);
  if(!equal(supplied,env.AUDIT_TOKEN)||!Number.isSafeInteger(expires)||Date.now()>=expires)return json({ok:false},403);
  if(request.method!=="GET")return json({ok:false},405);
  if(url.pathname==="/health")return json({ok:true,read_only:true,binding_available:typeof env.AUDIT_BUCKET?.list==="function"});
  if(url.pathname!=="/inventory")return json({ok:false},405);
  const cursor=url.searchParams.get("cursor")||"";
  if(cursor.length>8192||/[\x00-\x1f\x7f]/.test(cursor))return json({ok:false},400);
  try{
    const page=await env.AUDIT_BUCKET.list({limit:LIMIT,...(cursor?{cursor}:{})});
    if(!Array.isArray(page.objects)||page.objects.length>LIMIT||
       (page.truncated&&(typeof page.cursor!=="string"||!page.cursor||page.cursor===cursor||page.cursor.length>8192)))return json({ok:false},502);
    const now=Date.now();
    const rows=await Promise.all(page.objects.map(async o=>{
      if(typeof o.key!=="string"||!o.key)throw Error("identity");
      const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(o.key));
      const id=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
      const days=(now-new Date(o.uploaded).getTime())/86400000;
      const age=!Number.isFinite(days)||days<0?"unknown":days<2?"under_2d":days<7?"2_to_7d":days<30?"7_to_30d":"30d_plus";
      return {id,size:Number.isSafeInteger(o.size)&&o.size>=0?o.size:null,age,role:role(o.key),type:type(o.key)};
    }));
    return json({ok:true,read_only:true,rows,truncated:!!page.truncated,next_cursor:page.truncated?page.cursor:null});
  }catch{return json({ok:false},502);}
}};
