// Protected direct Cloudflare configuration readback; no temporary bridge or action.
import fs from 'node:fs/promises';
import {verifyProductionActiveBindings,verifyProductionCanaryBindings} from './recovery-shadow-canary-4874.mjs';
const phase=process.argv[2];
if(!['before','after'].includes(phase)||process.env.GITHUB_REF!=='refs/heads/main'||process.env.GITHUB_EVENT_NAME!=='push')throw Error('protected_context_required');
const m=JSON.parse(await fs.readFile('deploy/recovery-priority-production-activation-4874.json','utf8'));
const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN;
if(!/^[a-f0-9]{32}$/i.test(account||'')||!token)throw Error('credentials_missing');
const source='chicagoshining-studio-api',target='studio-recovery-worker';
const expected=phase==='before'?m.expected_worker_version:process.env.DEPLOYED_TARGET_VERSION;
for(const v of [expected,m.expected_source_version,m.expected_worker_version])if(!/^[a-f0-9-]{36}$/.test(v||''))throw Error('version_pin_invalid');
if(phase==='after'&&expected===m.expected_worker_version)throw Error('target_version_not_changed');
async function cf(path){
 const r=await fetch('https://api.cloudflare.com/client/v4/accounts/'+account+path,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error('configuration_read_http_'+r.status);
 const body=await r.json();
 if(body.success!==true)throw Error('configuration_read_unverified');
 return body.result;
}
async function version(script){
 const d=await cf('/workers/scripts/'+script+'/deployments');
 const v=d?.deployments?.[0]?.versions;
 if(!Array.isArray(v)||v.length!==1||v[0].percentage!==100||!v[0].version_id)throw Error('active_version_ambiguous');
 return v[0].version_id;
}
async function pins(){if(await version(source)!==m.expected_source_version||await version(target)!==expected)throw Error('active_version_mismatch');}
await pins();
const [settings,schedules,subdomain]=await Promise.all([
 cf('/workers/scripts/'+target+'/versions/'+expected),cf('/workers/scripts/'+target+'/schedules'),cf('/workers/scripts/'+target+'/subdomain')]);
(phase==='before'?verifyProductionCanaryBindings:verifyProductionActiveBindings)(settings?.resources?.bindings,schedules?.schedules,subdomain);
await pins();
const report={schema:1,status:'verified',phase,sourceVersion:m.expected_source_version,targetVersion:expected,observedAt:Date.now()};
await fs.writeFile('recovery-priority-production-activation-'+phase+'.json',JSON.stringify(report,null,2)+'\n',{mode:0o600});
console.log(JSON.stringify(report));
