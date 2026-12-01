'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {isDisposableTempDirName, sweepDisposableTempDirs} = require('./remotion-cleanup');

function touch(dir, hoursAgo) {
    fs.mkdirSync(dir, {recursive: true});
    const when = new Date(Date.now() - hoursAgo * 3600000);
    fs.utimesSync(dir, when, when);
}

test('disposable temp names stay exact', () => {
    assert.equal(isDisposableTempDirName('puppeteer_dev_chrome_profile-LSL5Ah'), true);
    assert.equal(isDisposableTempDirName('remotion-webpack-bundle-TY9bKM'), true);
    assert.equal(isDisposableTempDirName('remotion-v4.0.484-assets0dpq9ndulw'), true);
    assert.equal(isDisposableTempDirName('puppeteer_dev_chrome_profile-../Windows'), false);
    assert.equal(isDisposableTempDirName('remotion-renderer'), false);
    assert.equal(isDisposableTempDirName('chrome_url_fetcher_1'), false);
});

test('temp sweep deletes only stale disposable directories', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'remotion-cleanup-test-'));
    try {
        touch(path.join(root, 'puppeteer_dev_chrome_profile-STALE1'), 48);
        touch(path.join(root, 'remotion-webpack-bundle-STALE2'), 30);
        touch(path.join(root, 'remotion-v4.0.484-assetsstale3'), 25);
        touch(path.join(root, 'puppeteer_dev_chrome_profile-FRESH1'), 2);
        touch(path.join(root, 'keep-me'), 100);
        fs.writeFileSync(path.join(root, 'puppeteer_dev_chrome_profile-FILE99'), 'nope');

        const summary = await sweepDisposableTempDirs({root, ttlHours: 24});
        assert.deepEqual(summary, {removed: 3, skippedFresh: 1, errors: 0, skippedUnsafe: 0});
        assert.equal(fs.existsSync(path.join(root, 'puppeteer_dev_chrome_profile-STALE1')), false);
        assert.equal(fs.existsSync(path.join(root, 'remotion-webpack-bundle-STALE2')), false);
        assert.equal(fs.existsSync(path.join(root, 'remotion-v4.0.484-assetsstale3')), false);
        assert.equal(fs.existsSync(path.join(root, 'puppeteer_dev_chrome_profile-FRESH1')), true);
        assert.equal(fs.existsSync(path.join(root, 'keep-me')), true);
        assert.equal(fs.existsSync(path.join(root, 'puppeteer_dev_chrome_profile-FILE99')), true);
    } finally {
        fs.rmSync(root, {recursive: true, force: true});
    }
});

const {registerRemotionCleanup} = require('./remotion-cleanup');

function fixture() {
    const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'remotion-fence-test-')));
    const out = path.join(root, 'out'), props = path.join(root, 'props'), assets = path.join(root, 'assets');
    for (const dir of [out, props, assets]) fs.mkdirSync(dir);
    const jobs = new Map();
    const cleanup = registerRemotionCleanup({app: {post() {}}, jobs,
        projectDir: root, outDir: out, renderPropsDir: props, renderAssetsDir: assets,
        tempRoot: path.join(root, 'tmp')});
    return {root,out,props,assets,jobs,cleanup};
}
test('age sweep retains unknown render, props, and job assets', async () => {
    const f = fixture();
    try {
        const video = path.join(f.out, 'finished.mp4'), props = path.join(f.props, 'job-old.json');
        for (const p of [video,props]) {
            fs.writeFileSync(p, 'fixture');
            const old = new Date(Date.now()-100*3600000);
            fs.utimesSync(p,old,old);
        }
        touch(path.join(f.assets,'job-old'),100);
        const result = await f.cleanup.runStartupSweep();
        assert.equal(result.removed.length,0);
        assert.equal(result.retainedUnverified.length,3);
        assert.ok(fs.existsSync(video) && fs.existsSync(props));
    } finally { fs.rmSync(f.root,{recursive:true,force:true}); }
});
test('unknown and legacy cleanup cannot delete a shared filename', async () => {
    const f = fixture();
    try {
        const video = path.join(f.out,'shared.mp4');
        fs.writeFileSync(video,'fixture');
        assert.equal((await f.cleanup.cleanupJob('job-old','shared.mp4')).reason,'unknown_or_restarted_job');
        f.jobs.set('job-old',{status:'completed',filename:'shared.mp4'});
        f.jobs.set('job-new',{status:'rendering',filename:'shared.mp4'});
        assert.equal((await f.cleanup.cleanupJob('job-old','shared.mp4')).reason,'legacy_or_unverified_filename');
        assert.equal(fs.readFileSync(video,'utf8'),'fixture');
    } finally { fs.rmSync(f.root,{recursive:true,force:true}); }
});
test('authenticated exact release records proof without deleting deliverables', async () => {
    const f = fixture();
    const previous = process.env.REMOTION_CLEANUP_TOKEN;
    const token = 'fixture-token-abcdefghijklmnopqrstuvwxyz';
    process.env.REMOTION_CLEANUP_TOKEN = token;
    try {
        const id = 'job-fixture', filename = 'managed-v1-'+id+'-'+'a'.repeat(32)+'.mp4';
        const video = path.join(f.out,filename);
        fs.writeFileSync(video,'fixture');
        f.jobs.set(id,{status:'completed',filename,artifactLifecycle:1});
        const release = {job_id:id,filename,output_id:'output',drive_file_id:'drive',
            preview_key:'preview',sha256:'a'.repeat(64),size_bytes:7,canonical_readback:true,drive_readback:true};
        assert.equal((await f.cleanup.cleanupJob(id,filename,release,'wrong')).reason,'cleanup_authorization_unavailable');
        assert.equal((await f.cleanup.cleanupJob(id,filename,{...release,filename:'other.mp4'},token)).reason,'missing_exact_durable_release');
        assert.equal((await f.cleanup.cleanupJob(id,filename,release,token)).reason,'release_recorded_artifacts_retained');
        assert.equal((await f.cleanup.cleanupJob(id,filename,release,token)).ok,true);
        assert.equal((await f.cleanup.cleanupJob(id,filename,{...release,drive_file_id:'changed'},token)).reason,'conflicting_or_incomplete_receipt');
        assert.equal(fs.readFileSync(video,'utf8'),'fixture');
        const stored=JSON.parse(fs.readFileSync(path.join(f.root,'artifact-release-receipts-v1',id+'.json'),'utf8'));
        assert.equal(stored.state,'retained_pending_dependency_fence');
    } finally {
        if(previous===undefined) delete process.env.REMOTION_CLEANUP_TOKEN;
        else process.env.REMOTION_CLEANUP_TOKEN=previous;
        fs.rmSync(f.root,{recursive:true,force:true});
    }
});


test('hourly sweep does not acquire private temp without durable release; retries exact release only', async()=>{
    const f=fixture();
    const {createPrivateRenderTemp}=require('./private-render-temp');
    const id='job-20261201120000-12345678-'+'a'.repeat(32);
    const filename='managed-v1-'+id+'-'+'b'.repeat(32)+'.mp4';
    try{
        const privateTemp=await createPrivateRenderTemp(f.root,id);
        const file=path.join(privateTemp.dir,'fixture.jpg');
        fs.writeFileSync(file,'still');
        f.jobs.set(id,{jobId:id,filename,status:'completed',artifactLifecycle:1,privateTemp,privateTempChildExited:true});
        const before=await f.cleanup.runStartupSweep();
        assert.equal(before.privateTempRelease.reasons.private_temp_durable_release_missing,1);
        assert.equal(fs.readFileSync(file,'utf8'),'still');
        const dir=path.join(f.root,'artifact-release-receipts-v1');fs.mkdirSync(dir);
        fs.writeFileSync(path.join(dir,id+'.json'),JSON.stringify({version:1,job_id:id,filename,output_id:'fixture',drive_file_id:'drive',preview_key:'preview',sha256:'c'.repeat(64),size_bytes:10,state:'retained_pending_dependency_fence'}));
        const after=await f.cleanup.runStartupSweep();
        assert.equal(after.privateTempRelease.files_removed,1);
        assert.equal(after.privateTempRelease.bytes_removed,5);
        assert.equal(fs.existsSync(file),false);
        const repeat=await f.cleanup.runStartupSweep();
        assert.equal(repeat.privateTempRelease.files_removed,0);
    }finally{fs.rmSync(f.root,{recursive:true,force:true});}
});
