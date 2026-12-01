'use strict';

// Only render subprocess temp files created in a unique, private directory.
// Public job-assets, props, output MP4s, source media and legacy TEMP are never
// included. Successful renderer exit AND authenticated durable R5 release are
// required before the first unlink. Unknown/restarted jobs remain protected.
const fs=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const MAX_ENTRIES=20000;
const OWNER=/^job-\d{14}-[a-f0-9]{8}-[a-f0-9]{32}$/;
const equalPath=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
// Canonical separator-bounded confinement before filesystem access. Do not
// accept sibling-prefix matches, absolute escapes, or caller-selected roots.
async function safeDirectory(root,p){
    p=path.resolve(p);
    if(p!==root&&!p.startsWith(root+path.sep))throw Error('private_temp_path_escape');
    const st=await fs.lstat(p);
    if(!st.isDirectory()||st.isSymbolicLink()||!equalPath(await fs.realpath(p),path.resolve(p)))throw Error('unsafe_private_temp_directory');
    return st;
}
async function writeOnce(ledger,file,contents){
    file=path.resolve(file);
    if(!file.startsWith(ledger+path.sep)||path.dirname(file)!==ledger)throw Error('private_temp_path_escape');
    await safeDirectory(ledger,ledger);
    let h;
    try{h=await fs.open(file,'wx',0o600);await h.writeFile(JSON.stringify(contents));await h.sync();}
    finally{if(h)await h.close();}
}
function identity(st){return {dev:String(st.dev),ino:String(st.ino),size:st.size,mtimeMs:st.mtimeMs};}
function same(a,b){return JSON.stringify(a)===JSON.stringify(b);}
async function createPrivateRenderTemp(projectDir,jobId){
    if(typeof jobId!=='string'||jobId.length!==60||!OWNER.test(jobId))throw Error('invalid_private_temp_owner');
    const project=path.resolve(projectDir);
    await safeDirectory(project,project);
    const root=path.join(project,'managed-render-temp-v1');
    const ledger=path.join(project,'managed-render-temp-ledger-v1');
    for(const p of [root,ledger]){
        if(!p.startsWith(project+path.sep))throw Error('private_temp_path_escape');
        await fs.mkdir(p,{recursive:true,mode:0o700});await safeDirectory(project,p);
    }
    const dir=path.resolve(root,jobId);
    if(!dir.startsWith(root+path.sep)||path.dirname(dir)!==root)throw Error('private_temp_path_escape');
    await fs.mkdir(dir,{mode:0o700}); // exclusive; cannot reuse after reboot
    const st=await safeDirectory(root,dir);
    const owner={schema:1,jobId,nonce:crypto.randomBytes(16).toString('hex'),dev:String(st.dev),ino:String(st.ino)};
    await writeOnce(ledger,path.resolve(ledger,jobId+'.owner.json'),owner);
    return {dir,owner};
}
async function collect(dir,root,rows){
    dir=path.resolve(dir);
    if(dir!==root&&!dir.startsWith(root+path.sep))throw Error('private_temp_path_escape');
    await safeDirectory(root,dir);
    for(const entry of await fs.readdir(dir,{withFileTypes:true})){
        if(rows.length>=MAX_ENTRIES)throw Error('private_temp_inventory_limit');
        const p=path.resolve(dir,entry.name);
        if(!p.startsWith(root+path.sep)||path.dirname(p)!==dir)throw Error('private_temp_path_escape');
        const rel=path.relative(root,p);
        if(!rel||rel.startsWith('..')||path.isAbsolute(rel))throw Error('private_temp_path_escape');
        const st=await fs.lstat(p);
        if(st.isSymbolicLink()||!equalPath(await fs.realpath(p),path.resolve(p)))throw Error('private_temp_link_protected');
        if(st.isDirectory()){
            rows.push({rel,kind:'directory',identity:identity(st)});
            await collect(p,root,rows);
        }else if(st.isFile()&&st.nlink===1){
            rows.push({rel,kind:'file',identity:identity(st)});
        }else throw Error('private_temp_unknown_object');
    }
}
async function cleanupPrivateRenderTemp(projectDir,job,releaseReceipt){
    const out={ok:false,files_removed:0,bytes_removed:0,reason:'private_temp_not_owned',scope:'private_subprocess_temp_only'};
    const jobId=job?.jobId;
    if(typeof jobId!=='string'||jobId.length!==60||!OWNER.test(jobId)||job.artifactLifecycle!==1||!job.privateTemp)return out;
    if(job.status!=='completed'||job.holdsRemotionSlot||job.childPid||job.privateTempChildExited!==true){
        out.reason='private_temp_active_or_unconfirmed';return out;
    }
    if(!releaseReceipt||releaseReceipt.job_id!==jobId||releaseReceipt.filename!==job.filename||releaseReceipt.state!=='retained_pending_dependency_fence'){
        out.reason='private_temp_durable_release_missing';return out;
    }
    // The caller has authenticated and durably recorded the R5 release.
    const project=path.resolve(projectDir),root=path.join(project,'managed-render-temp-v1'),ledger=path.join(project,'managed-render-temp-ledger-v1');
    const dir=path.resolve(root,jobId),owner=job.privateTemp.owner;
    if(!dir.startsWith(root+path.sep)||path.dirname(dir)!==root){out.reason='private_temp_path_escape';return out;}
    if(typeof job.privateTemp.dir!=='string'||!owner||!equalPath(job.privateTemp.dir,dir)){out.reason='private_temp_owner_mismatch';return out;}
    try{
        await safeDirectory(project,project);await safeDirectory(project,root);await safeDirectory(project,ledger);
        const ownerFile=path.resolve(ledger,jobId+'.owner.json');
        if(!ownerFile.startsWith(ledger+path.sep)||path.dirname(ownerFile)!==ledger)throw Error('private_temp_path_escape');
        const ownerStat=await fs.lstat(ownerFile);
        if(!ownerStat.isFile()||ownerStat.isSymbolicLink()||ownerStat.nlink!==1||!equalPath(await fs.realpath(ownerFile),ownerFile))throw Error('unsafe_owner_receipt');
        if(!same(JSON.parse(await fs.readFile(ownerFile,'utf8')),owner))throw Error('private_temp_owner_mismatch');
        const done=path.resolve(ledger,jobId+'.complete.json'),intent=path.resolve(ledger,jobId+'.intent.json');
        if(!done.startsWith(ledger+path.sep)||path.dirname(done)!==ledger||!intent.startsWith(ledger+path.sep)||path.dirname(intent)!==ledger)throw Error('private_temp_path_escape');
        try{
            const doneStat=await fs.lstat(done);
            if(!doneStat.isFile()||doneStat.isSymbolicLink()||doneStat.nlink!==1||!equalPath(await fs.realpath(done),done))throw Error('unsafe_owner_receipt');
            const prior=JSON.parse(await fs.readFile(done,'utf8'));
            if(prior.jobId!==jobId||prior.nonce!==owner.nonce||prior.release_sha256!==releaseReceipt.sha256)throw Error('private_temp_conflicting_completion');
            return {...out,ok:true,reason:'private_temp_already_cleaned',files_removed:0,bytes_removed:0};
        }catch(e){if(e.code!=='ENOENT')throw e;}
        const st=await safeDirectory(root,dir);
        if(String(st.dev)!==owner.dev||String(st.ino)!==owner.ino)throw Error('private_temp_identity_changed');
        const entries=[];await collect(dir,dir,entries);
        const fileRows=entries.filter(x=>x.kind==='file');
        const total=fileRows.reduce((n,x)=>n+x.identity.size,0);
        if(!Number.isSafeInteger(total))throw Error('private_temp_size_unverified');
        // Never overwrite an interrupted intent or guess at partial outcomes.
        // A later QA reconciliation can inspect the immutable journal.
        await writeOnce(ledger,intent,{schema:1,jobId,nonce:owner.nonce,release_sha256:releaseReceipt.sha256,entries});
        for(const row of fileRows){
            const p=path.resolve(dir,row.rel);
            if(!p.startsWith(dir+path.sep))throw Error('private_temp_path_escape');
            await safeDirectory(dir,path.dirname(p));
            const current=await fs.lstat(p);
            if(!current.isFile()||current.isSymbolicLink()||current.nlink!==1||!same(identity(current),row.identity)||!equalPath(await fs.realpath(p),p))throw Error('private_temp_file_changed');
            await fs.unlink(p);
            out.files_removed++;out.bytes_removed+=row.identity.size;
        }
        for(const row of entries.filter(x=>x.kind==='directory').reverse()){
            const p=path.resolve(dir,row.rel);
            if(!p.startsWith(dir+path.sep))throw Error('private_temp_path_escape');
            const current=await safeDirectory(dir,p);
            if(String(current.dev)!==row.identity.dev||String(current.ino)!==row.identity.ino)throw Error('private_temp_directory_changed');
            await fs.rmdir(p); // refuses any new or unrecognized entry
        }
        const finalDir=await safeDirectory(root,dir);
        if(String(finalDir.dev)!==owner.dev||String(finalDir.ino)!==owner.ino)throw Error('private_temp_identity_changed');
        await fs.rmdir(dir);
        await writeOnce(ledger,done,{schema:1,jobId,nonce:owner.nonce,release_sha256:releaseReceipt.sha256,files_removed:out.files_removed,bytes_removed:out.bytes_removed});
        out.ok=true;out.reason='private_temp_released';return out;
    }catch(e){
        out.reason=e.code==='EEXIST'?'private_temp_interrupted_intent':(['unsafe_private_temp_directory','unsafe_owner_receipt','private_temp_owner_mismatch','private_temp_identity_changed','private_temp_inventory_limit','private_temp_path_escape','private_temp_link_protected','private_temp_unknown_object','private_temp_size_unverified','private_temp_file_changed','private_temp_directory_changed','private_temp_conflicting_completion'].includes(e.message)?e.message:'private_temp_cleanup_unverified');
        return out;
    }
}
module.exports={createPrivateRenderTemp,cleanupPrivateRenderTemp};
