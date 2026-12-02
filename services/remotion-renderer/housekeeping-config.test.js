'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {readCredentials,configureRenderer}=require('./housekeeping-config');
test('shared credentials enable provisioned runtime only and preserve explicit disable',()=>{
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'housekeeping3498-'));
    try{
        const services=path.join(dir,'Services');
        const root=path.join(services,'Remotion_Renderer');
        const runner=path.join(services,'pipeline-runner','service');
        fs.mkdirSync(root,{recursive:true});fs.mkdirSync(runner,{recursive:true});
        const file=path.join(runner,'.env.remotion-housekeeping');
        const a='a'.repeat(64),c='b'.repeat(64),valid={version:1,admission:a,cleanup:c};
        const env={REMOTION_PRIVATE_RENDER_TEMP:'0'};
        assert.equal(configureRenderer(root,env,'win32'),false);
        fs.writeFileSync(file,JSON.stringify(valid));
        assert.deepEqual(readCredentials(file),{admission:a,cleanup:c});
        assert.equal(configureRenderer(root,env,'win32'),true);
        assert.equal(env.REMOTION_ADMISSION_TOKEN,a);
        assert.equal(env.REMOTION_CLEANUP_TOKEN,c);
        assert.equal(env.REMOTION_PRIVATE_RENDER_TEMP,'0');
        const provisioned={};
        assert.equal(configureRenderer(root,provisioned,'win32'),true);
        assert.equal(provisioned.REMOTION_PRIVATE_RENDER_TEMP,'1');
        const nonWindows={};
        assert.equal(configureRenderer(root,nonWindows,'linux'),false);
        assert.equal(nonWindows.REMOTION_PRIVATE_RENDER_TEMP,undefined);
        env.REMOTION_ADMISSION_TOKEN='c'.repeat(64);
        assert.equal(configureRenderer(root,env,'win32'),false);
        assert.equal(env.REMOTION_ADMISSION_TOKEN,undefined);
        assert.equal(env.REMOTION_CLEANUP_TOKEN,undefined);
        for(const invalid of [{...valid,cleanup:a},{...valid,cleanup:c+'\n'},{...valid,version:true},{...valid,extra:1}]){
            fs.writeFileSync(file,JSON.stringify(invalid));assert.equal(readCredentials(file),null);
        }
        fs.writeFileSync(file,'x'.repeat(4097));assert.equal(readCredentials(file),null);
    }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
