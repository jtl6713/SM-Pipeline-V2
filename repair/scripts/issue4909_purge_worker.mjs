// Owner-authorized exact old upload only. No dynamic key, database, or provider access.
const keys=[
 "studio/master-assets/rec2Gnk1EiGSfrcQY/38e10757ebf44c93a1-43387C10-A64E-4C1B-9464-5FA4DF67B1EE.mov",
 "studio/previews/finished-video/rec2Gnk1EiGSfrcQY/38e10757ebf44c93a1.mp4",
 "studio/previews/clip-posters/rec2Gnk1EiGSfrcQY/38e10757ebf44c93a1.jpg"
];
export default {async fetch(req,env){
 if(req.method!=="POST"||!env.TOKEN||req.headers.get("x-qa-token")!==env.TOKEN)return new Response("Not found",{status:404});
 const action=req.headers.get("x-qa-action");
 if(!["inspect","delete"].includes(action))return new Response("Not found",{status:404});
 try{
  const before=await Promise.all(keys.map(k=>env.STUDIO_MEDIA.head(k)));
  const state=before.map(o=>({exists:!!o,size:o?.size??null}));
  if(action==="inspect")return Response.json({ok:true,request:"rec2Gnk1EiGSfrcQY",objects:state});
  if(!before[0]||before[0].size!==44255186||before[1]||!before[2]||before[2].size!==29740)
   return Response.json({ok:false,error:"exact_object_state_changed"},{status:409});
  await env.STUDIO_MEDIA.delete([keys[0],keys[2]]);
  const after=await Promise.all(keys.map(k=>env.STUDIO_MEDIA.head(k)));
  return Response.json({ok:after.every(o=>o===null),request:"rec2Gnk1EiGSfrcQY",removed:2,remaining:after.filter(Boolean).length});
 }catch{return Response.json({ok:false,error:"storage_operation_unconfirmed"},{status:409});}
}};
