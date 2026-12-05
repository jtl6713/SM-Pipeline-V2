'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {createPrivateRenderTemp,cleanupPrivateRenderTemp}=require('./private-render-temp');
const id='job-20261201120000-12345678-'+'a'.repeat(32);
async function fixture(fn){
    const root=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'private-render-temp-test-')));
    try{
        const privateTemp=await createPrivateRenderTemp(root,id);
        const job={jobId:id,status:'completed',filename:'managed-v1-'+id+'-'+'b'.repeat(32)+'.mp4',artifactLifecycle:1,privateTemp,privateTempChildExited:true};
        const receipt={job_id:id,filename:job.filename,sha256:'c'.repeat(64),state:'retained_pending_dependency_fence'};
        await fs.mkdir(path.join(root,'out'));await fs.writeFile(path.join(root,'out',job.filename),'final');
        await fs.mkdir(path.join(privateTemp.dir,'cache'));await fs.writeFile(path.join(privateTemp.dir,'cache','frame.jpg'),'staging');
        await fn(root,job,receipt);
        assert.equal(await fs.readFile(path.join(root,'out',job.filename),'utf8'),'final');
    }finally{await fs.rm(root,{recursive:true,force:true});}
}
test('active, failed, and missing release keep private still',async()=>fixture(async(root,job,receipt)=>{
    const still=path.join(job.privateTemp.dir,'cache','frame.jpg');
    for(const x of [{...job,status:'failed'},{...job,holdsRemotionSlot:true},{...job,childPid:123},{...job,privateTempChildExited:false}]){
        assert.equal((await cleanupPrivateRenderTemp(root,x,receipt)).ok,false);
        assert.equal(await fs.readFile(still,'utf8'),'staging');
    }
    assert.equal((await cleanupPrivateRenderTemp(root,job,null)).ok,false);
}));
test('exact successful owned temp release is bounded and idempotent',async()=>fixture(async(root,job,receipt)=>{
    await fs.mkdir(path.join(root,'job-assets'));await fs.writeFile(path.join(root,'job-assets','shared.mp4'),'shared');
    const result=await cleanupPrivateRenderTemp(root,job,receipt);
    assert.equal(result.ok,true);assert.equal(result.files_removed,1);assert.equal(result.bytes_removed,7);
    assert.equal(await fs.readFile(path.join(root,'job-assets','shared.mp4'),'utf8'),'shared');
    await assert.rejects(fs.stat(job.privateTemp.dir),{code:'ENOENT'});
    const replay=await cleanupPrivateRenderTemp(root,job,receipt);
    assert.equal(replay.reason,'private_temp_already_cleaned');assert.equal(replay.bytes_removed,0);
}));
test('linked or interrupted private data retained, no sweep by age',async()=>fixture(async(root,job,receipt)=>{
    const outside=path.join(root,'outside');await fs.writeFile(outside,'protected');
    await fs.link(outside,path.join(job.privateTemp.dir,'hardlink'));
    const result=await cleanupPrivateRenderTemp(root,job,receipt);
    assert.equal(result.ok,false);assert.equal(result.files_removed,0);
    assert.equal(await fs.readFile(outside,'utf8'),'protected');
}));

test('reject path traversal, absolute paths, Windows separators and coerced owner IDs',async()=>fixture(async(root,job,receipt)=>{
    const outside=path.join(root,'outside');await fs.writeFile(outside,'protected');
    for(const bad of ['../outside','..\\outside',outside,id+'/../outside',id+'\\..\\outside',{toString:()=>id},id+'\n']){
        await assert.rejects(createPrivateRenderTemp(root,bad),/invalid_private_temp_owner|private_temp_path_escape/);
        assert.equal((await cleanupPrivateRenderTemp(root,{...job,jobId:bad},{...receipt,job_id:bad})).ok,false);
    }
    assert.equal((await cleanupPrivateRenderTemp(root,{...job,privateTemp:{...job.privateTemp,dir:outside}},receipt)).reason,'private_temp_owner_mismatch');
    assert.equal(await fs.readFile(outside,'utf8'),'protected');
    assert.equal(await fs.readFile(path.join(job.privateTemp.dir,'cache','frame.jpg'),'utf8'),'staging');
}));
test('reject linked completion receipt and protect staging',async()=>fixture(async(root,job,receipt)=>{
    const outside=path.join(root,'outside-receipt');
    await fs.writeFile(outside,JSON.stringify({jobId:id,nonce:job.privateTemp.owner.nonce,release_sha256:receipt.sha256}));
    const done=path.join(root,'managed-render-temp-ledger-v1',id+'.complete.json');
    await fs.link(outside,done);
    const result=await cleanupPrivateRenderTemp(root,job,receipt);
    assert.equal(result.ok,false);assert.equal(result.reason,'unsafe_owner_receipt');
    assert.equal(await fs.readFile(path.join(job.privateTemp.dir,'cache','frame.jpg'),'utf8'),'staging');
}));
test('reject directory junction or symlink to protected sibling',async()=>fixture(async(root,job,receipt)=>{
    const outside=path.join(root,'protected-dir');await fs.mkdir(outside);
    await fs.writeFile(path.join(outside,'protected.txt'),'protected');
    await fs.symlink(outside,path.join(job.privateTemp.dir,'linked-dir'),process.platform==='win32'?'junction':'dir');
    const result=await cleanupPrivateRenderTemp(root,job,receipt);
    assert.equal(result.ok,false);assert.equal(result.files_removed,0);
    assert.equal(await fs.readFile(path.join(outside,'protected.txt'),'utf8'),'protected');
}));
