// Only the fixed, deterministic remove-scenes proposal probe. No saves,
// approvals, provider calls, arbitrary route, or retry of a write command.
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const TRANSIENT=new Set([0,404,500,502,503,504]);
const WAIT=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const ROUTE='/api/scripted-short/revise';
const REMAINING=['Scene 1','Scene 3','Scene 5','Scene 6','Scene 7'];
export function classifyProbe(http,body){
 if(TRANSIENT.has(http))return 'retry_outer_transport';
 if(http!==200||!body||body.route!==ROUTE)return 'invalid_contract';
 if(body.status===200){
  return body.ok===true&&body.scene_count===5&&body.revision_count===2&&
   JSON.stringify(body.remaining_voiceovers)===JSON.stringify(REMAINING)?'pass':'invalid_contract';
 }
 if(body.ok!==true&&TRANSIENT.has(body.status)&&body.status!==0)return 'retry_inner_transport';
 return 'invalid_contract';
}
export function exactActiveSource(body,expected){
 const versions=body?.result?.deployments?.[0]?.versions;
 return body?.success===true&&Array.isArray(versions)&&versions.length===1&&
  versions[0]?.version_id===expected&&Number(versions[0]?.percentage)===100;
}
export async function verifyMultiProbe({request,verifyPinned,wait=WAIT,report=()=>{}}){
 for(let i=1;i<=6;i++){
  if(!await verifyPinned())throw Error('scripted_multi_source_pin_unverified');
  let http=0,body=null;
  try{const r=await request();http=r.status;if(http===200)body=await r.json();}catch{if(http===200)throw Error('scripted_multi_contract_unreadable');}
  const result=classifyProbe(http,body);
  report({attempt:i,http,innerStatus:Number.isSafeInteger(body?.status)?body.status:null,result});
  if(result==='pass'){
   if(!await verifyPinned())throw Error('scripted_multi_source_pin_unverified');
   return true;
  }
  if(result==='invalid_contract')throw Error('scripted_multi_semantic_contract_failed');
  if(i<6)await wait(3000);
 }
 throw Error('scripted_multi_transport_retry_exhausted');
}
async function main(){
 const {SCRIPTED_MULTI_PROBE_URL:raw,CLOUDFLARE_ACCOUNT_ID:account,CLOUDFLARE_API_TOKEN:token,VERIFY_BRIDGE:bridge,TARGET_WORKER:target}=process.env;
 const expected=(await fs.readFile('/tmp/active-after.txt','utf8')).trim();
 if(!/^[a-f0-9-]{36}$/i.test(expected)||!/^[a-f0-9]{32}$/i.test(account||'')||!token||
    target!=='chicagoshining-studio-api'||!/^chicagoshining-studio-deploy-verify-[0-9]+-[0-9]+$/.test(bridge||'')||bridge.length>63)
  throw Error('scripted_multi_pin_config_invalid');
 const url=new URL(raw);
 if(url.protocol!=='https:'||!url.hostname.startsWith(bridge+'.')||!url.hostname.endsWith('.workers.dev')||
    !/^\/[A-Za-z0-9_-]{43}\/scripted-short-revise-probe$/.test(url.pathname)||url.search!=='?mode=multi'||
    url.username||url.password||url.port||url.hash)throw Error('scripted_multi_route_invalid');
 const readVersion=async()=>{
  for(let i=0;i<3;i++){
   let r;
   try{r=await fetch('https://api.cloudflare.com/client/v4/accounts/'+account+'/workers/scripts/'+target+'/deployments',
     {headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(10000)});}
   catch{if(i<2){await WAIT(2000);continue;}return false;}
   if(r.status===200){try{return exactActiveSource(await r.json(),expected);}catch{return false;}}
   if(!TRANSIENT.has(r.status))return false;
   if(i<2)await WAIT(2000);
  }
  return false;
 };
 await verifyMultiProbe({verifyPinned:readVersion,request:()=>fetch(url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(35000)}),
  report:r=>console.log('scripted_multi_attempt='+JSON.stringify(r))});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 main().catch(e=>{const message=String(e?.message||'');console.error(/^scripted_multi_[a-z_]+$/.test(message)?message:'scripted_multi_probe_unavailable');process.exitCode=1;});
}
