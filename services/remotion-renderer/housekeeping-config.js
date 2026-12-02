'use strict';
const fs=require('node:fs');
const path=require('node:path');
function readCredentials(file){
    let fd;
    try{
        fd=fs.openSync(file,'r');
        const bytes=Buffer.alloc(4097);
        let n=0;
        while(n<bytes.length){
            const count=fs.readSync(fd,bytes,n,bytes.length-n,null);
            if(count===0)break;
            n+=count;
        }
        if(n>4096)return null;
        const data=JSON.parse(bytes.subarray(0,n).toString('utf8'));
        if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).sort().join(',')!=='admission,cleanup,version'||data.version!==1)return null;
        if(typeof data.admission!=='string'||typeof data.cleanup!=='string'||!(/^[a-f0-9]{64}$/).test(data.admission)||!(/^[a-f0-9]{64}$/).test(data.cleanup)||data.admission.length!==64||data.cleanup.length!==64||data.admission===data.cleanup)return null;
        return {admission:data.admission,cleanup:data.cleanup};
    }catch{return null;}
    finally{if(fd!==undefined)fs.closeSync(fd);}
}
function configureRenderer(root,env=process.env,platform=process.platform){
    if(platform!=='win32'||path.basename(root).toLowerCase()!=='remotion_renderer'||path.basename(path.dirname(root)).toLowerCase()!=='services')return false;
    const file=path.join(path.dirname(root),'pipeline-runner','service','.env.remotion-housekeeping');
    if(!fs.existsSync(file)){
        env.REMOTION_PRIVATE_RENDER_TEMP='0';
        return false;
    }
    const data=readCredentials(file);
    if(!data||(env.REMOTION_ADMISSION_TOKEN&&env.REMOTION_ADMISSION_TOKEN!==data.admission)||(env.REMOTION_CLEANUP_TOKEN&&env.REMOTION_CLEANUP_TOKEN!==data.cleanup)){
        delete env.REMOTION_ADMISSION_TOKEN;
        delete env.REMOTION_CLEANUP_TOKEN;
        env.REMOTION_PRIVATE_RENDER_TEMP='0';
        return false;
    }
    env.REMOTION_ADMISSION_TOKEN=data.admission;
    env.REMOTION_CLEANUP_TOKEN=data.cleanup;
    // This production release opts in only on the explicitly provisioned Windows
    // runtime. An existing explicit override remains authoritative.
    if(env.REMOTION_PRIVATE_RENDER_TEMP===undefined)env.REMOTION_PRIVATE_RENDER_TEMP='1';
    return true;
}
module.exports={readCredentials,configureRenderer};
