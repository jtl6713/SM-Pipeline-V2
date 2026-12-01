'use strict';

const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const {cleanupPrivateRenderTemp}=require('./private-render-temp');

const DEFAULT_STALE_HOURS = 72;
const DEFAULT_TEMP_PROFILE_TTL_HOURS = 24;
const ACTIVE_STATUSES = new Set(['preparing', 'rendering', 'queued', 'processing', 'started', 'accepted']);

// Remotion's Chrome leaves one folder per launch in os.tmpdir() and does not
// remove it. Only these exact disposable names, and only as direct children.
const DISPOSABLE_TEMP_DIR = /^(?:puppeteer_dev_chrome_profile-[A-Za-z0-9]+|remotion-webpack-bundle-[A-Za-z0-9]+|remotion-v\d+\.\d+\.\d+-assets[A-Za-z0-9]+)$/;

function isDisposableTempDirName(name) {
    return typeof name === 'string' && DISPOSABLE_TEMP_DIR.test(name);
}

function positiveHours(value, fallback) {
    const hours = Number(value);
    return Number.isFinite(hours) && hours > 0 ? hours : fallback;
}

async function sweepDisposableTempDirs(options) {
    const root = options.root;
    const ttlMs = positiveHours(options.ttlHours, DEFAULT_TEMP_PROFILE_TTL_HOURS) * 3600000;
    const now = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
    const summary = { removed: 0, skippedFresh: 0, errors: 0, skippedUnsafe: 0 };
    let entries;
    try {
        entries = await fsp.readdir(root, { withFileTypes: true });
    } catch (error) {
        if (error.code === 'ENOENT') return summary;
        summary.errors += 1;
        return summary;
    }
    const resolvedRoot = path.resolve(root);
    for (const entry of entries) {
        if (!entry.isDirectory() || !isDisposableTempDirName(entry.name)) continue;
        const target = path.resolve(resolvedRoot, entry.name);
        if (path.dirname(target) !== resolvedRoot) {
            summary.skippedUnsafe += 1;
            continue;
        }
        let mtimeMs;
        try {
            mtimeMs = (await fsp.stat(target)).mtimeMs;
        } catch {
            summary.errors += 1;
            continue;
        }
        if (now - mtimeMs < ttlMs) {
            summary.skippedFresh += 1;
            continue;
        }
        try {
            await fsp.rm(target, { recursive: true, force: true });
            summary.removed += 1;
        } catch {
            summary.errors += 1;
        }
    }
    return summary;
}

function isSafeJobId(value) {
    return typeof value === 'string' && /^job-[A-Za-z0-9_-]+$/.test(value);
}

function safeOutputFilename(value) {
    if (typeof value !== 'string' || !value.trim()) return undefined;
    const name = path.basename(value.trim());
    if (name !== value.trim()) return undefined;
    if (!/^[A-Za-z0-9._-]+\.mp4$/i.test(name)) return undefined;
    return name;
}

function isoNow() {
    return new Date().toISOString();
}

function registerRemotionCleanup(options) {
    const {
        app,
        jobs,
        projectDir,
        outDir,
        renderPropsDir,
        renderAssetsDir,
        staleHours = Number(process.env.REMOTION_STALE_CLEANUP_HOURS || DEFAULT_STALE_HOURS),
        sweepIntervalMs = Number(process.env.REMOTION_STALE_SWEEP_INTERVAL_MS || 60 * 60 * 1000),
        tempRoot = process.env.REMOTION_TEMP_PROFILE_ROOT || os.tmpdir(),
        tempProfileTtlHours = Number(process.env.REMOTION_TEMP_PROFILE_TTL_HOURS || DEFAULT_TEMP_PROFILE_TTL_HOURS),
    } = options;

    if (!app || !jobs || !projectDir || !outDir || !renderPropsDir || !renderAssetsDir) {
        throw new Error('registerRemotionCleanup requires app, jobs, projectDir, outDir, renderPropsDir, and renderAssetsDir.');
    }

    const logDir = path.join(projectDir, 'logs');
    const logFile = path.join(logDir, 'remotion-cleanup.log');

    async function log(message, details) {
        await fsp.mkdir(logDir, { recursive: true });
        const suffix = details === undefined ? '' : ` ${JSON.stringify(details)}`;
        const line = `[${isoNow()}] ${message}${suffix}\n`;
        await fsp.appendFile(logFile, line, 'utf8').catch(() => {});
        console.log(`[cleanup] ${message}${suffix}`);
    }

    // No age-only or caller-filename deletion. Even completed renderer jobs
    // may be awaiting R5, preview, retries or provider reconciliation.
    function ownedFilename(jobId, filename) {
        return isSafeJobId(jobId) && safeOutputFilename(filename) === filename &&
            filename.startsWith('managed-v1-' + jobId + '-') &&
            /^[a-f0-9]{32}\.mp4$/.test(filename.slice('managed-v1-'.length + jobId.length + 1));
    }

    function authorized(token) {
        const secret = String(process.env.REMOTION_CLEANUP_TOKEN || '').trim();
        if (secret.length < 32 || typeof token !== 'string') return false;
        const a = Buffer.from(secret), b = Buffer.from(token);
        return a.length === b.length && crypto.timingSafeEqual(a, b);
    }

    // Serialize private release work in-process; the durable exclusive intent
    // is the final guard against duplicate mutation or a partial replay.
    const privateReleaseInFlight=new Set();
    const privateReleaseStatus=new Map();
    async function reconcilePrivateRelease(job,receipt){
        const id=job.jobId;
        if(privateReleaseInFlight.has(id))return {ok:false,reason:'private_temp_release_busy',files_removed:0,bytes_removed:0};
        const previous=privateReleaseStatus.get(id);
        if(previous?.ok||previous?.reason==='private_temp_interrupted_intent')
            return {...previous,files_removed:0,bytes_removed:0};
        if(previous&&Date.now()-previous.at<15*60*1000)
            return {ok:false,reason:'private_temp_backoff',files_removed:0,bytes_removed:0};
        privateReleaseInFlight.add(id);
        try{
            const result=await cleanupPrivateRenderTemp(projectDir,job,receipt);
            privateReleaseStatus.set(id,{...result,at:Date.now()});
            await log('QA_REMOTION_PRIVATE_TEMP_3498',result);
            return result;
        }finally{privateReleaseInFlight.delete(id);}
    }
    async function sweepPrivateReleases(){
        const summary={scope:'authenticated_private_subprocess_temp',examined:0,released:0,blocked:0,files_removed:0,bytes_removed:0,reasons:{}};
        // Do not trust directory age or reconstruct release from filenames.
        // Only jobs owned by this process and an existing authenticated R5
        // receipt can be eligible. No automatic replay of interrupted intents.
        for(const job of jobs.values()){
            if(summary.examined>=4)break;
            if(!job.privateTemp||job.status!=='completed'||job.holdsRemotionSlot||job.childPid||job.privateTempChildExited!==true)continue;
            const prior=privateReleaseStatus.get(job.jobId);
            if(prior?.ok||prior?.reason==='private_temp_interrupted_intent')continue;
            summary.examined++;
            let result;
            try{
                const receipt=JSON.parse(await fsp.readFile(path.join(projectDir,'artifact-release-receipts-v1',job.jobId+'.json'),'utf8'));
                if(receipt.version!==1||receipt.job_id!==job.jobId||receipt.filename!==job.filename||receipt.state!=='retained_pending_dependency_fence'||
                    !/^[a-f0-9]{64}$/.test(receipt.sha256||'')||!Number.isSafeInteger(receipt.size_bytes)||receipt.size_bytes<=0||
                    !receipt.output_id||!receipt.drive_file_id||!receipt.preview_key)throw Error('invalid_release');
                result=await reconcilePrivateRelease(job,receipt);
            }catch{result={ok:false,reason:'private_temp_durable_release_missing',files_removed:0,bytes_removed:0};}
            summary.reasons[result.reason]=(summary.reasons[result.reason]||0)+1;
            if(result.ok)summary.released++;else summary.blocked++;
            summary.files_removed+=result.files_removed||0;
            summary.bytes_removed+=result.bytes_removed||0;
        }
        return summary;
    }

    async function cleanupJob(jobId, requestedFilename, release, token) {
        const result = {
            ok: false, duplicateSafe: true, jobId, removed: [], errors: [],
            cleanedAt: isoNow(), retained: true,
        };
        const retain = (reason) => { result.reason = reason; return result; };
        if (!isSafeJobId(jobId)) return retain('invalid_job_id');
        const job = jobs.get(jobId);
        if (!job) return retain('unknown_or_restarted_job');
        if (job.status !== 'completed' || job.holdsRemotionSlot || job.childPid) {
            return retain('active_failed_or_unconfirmed_job');
        }
        if (!job.artifactLifecycle || !ownedFilename(jobId, job.filename)) {
            return retain('legacy_or_unverified_filename');
        }
        if (!authorized(token)) return retain('cleanup_authorization_unavailable');
        if (!release || release.job_id !== jobId || release.filename !== job.filename ||
            typeof release.output_id !== 'string' || !release.output_id ||
            typeof release.drive_file_id !== 'string' || !release.drive_file_id ||
            typeof release.preview_key !== 'string' || !release.preview_key ||
            !/^[a-f0-9]{64}$/.test(String(release.sha256 || '')) ||
            !Number.isSafeInteger(release.size_bytes) || release.size_bytes <= 0 ||
            release.canonical_readback !== true || release.drive_readback !== true) {
            return retain('missing_exact_durable_release');
        }
        // Stage one: do not unlink the render or any artifact accessible by
        // HTTP. A final receipt is necessary but not sufficient to prove all
        // review/publish/retry consumers have released their references.
        // Record intent for later fenced housekeeping, never claim deletion.
        const receiptDir = path.join(projectDir, 'artifact-release-receipts-v1');
        await fsp.mkdir(receiptDir, { recursive: true });
        const receiptPath = path.join(receiptDir, jobId + '.json');
        const receipt = { version: 1, job_id: jobId, filename: job.filename,
            output_id: release.output_id, drive_file_id: release.drive_file_id,
            preview_key: release.preview_key, sha256: release.sha256,
            size_bytes: release.size_bytes, state: 'retained_pending_dependency_fence' };
        const contents = JSON.stringify(receipt);
        let handle;
        try {
            handle = await fsp.open(receiptPath, 'wx');
            await handle.writeFile(contents, 'utf8');
            await handle.sync();
        } catch (error) {
            if (error.code !== 'EEXIST') throw error;
            const prior = await fsp.readFile(receiptPath, 'utf8');
            if (prior !== contents) return retain('conflicting_or_incomplete_receipt');
        } finally {
            if (handle) await handle.close();
        }
        // Only new isolated subprocess scratch may be removed. All HTTP
        // job-assets, props and final MP4 files retain the existing protection.
        if(job.privateTemp){
            result.privateTemp=await reconcilePrivateRelease(job,receipt);
        }
        result.ok = true;
        result.reason = 'release_recorded_artifacts_retained';
        return result;
    }

    async function ageHours(target) {
        try {
            const stat = await fsp.stat(target);
            return (Date.now() - stat.mtimeMs) / 3600000;
        } catch {
            return undefined;
        }
    }

    async function listEntries(dir) {
        try {
            return await fsp.readdir(dir, { withFileTypes: true });
        } catch (error) {
            if (error.code === 'ENOENT') return [];
            throw error;
        }
    }

    function activeJobIds() {
        const ids = new Set();
        for (const [jobId, job] of jobs.entries()) {
            if (ACTIVE_STATUSES.has(String(job.status || '').toLowerCase())) ids.add(jobId);
        }
        return ids;
    }

    function activeFilenames() {
        const names = new Set();
        for (const job of jobs.values()) {
            if (ACTIVE_STATUSES.has(String(job.status || '').toLowerCase())) {
                const name = safeOutputFilename(job.filename);
                if (name) names.add(name.toLowerCase());
            }
        }
        return names;
    }

    let lastSweep = null;
    let sweepTimer = null;

    async function runStartupSweep() {
        const threshold = Number.isFinite(staleHours) && staleHours >= 24 ? staleHours : DEFAULT_STALE_HOURS;
        const result = {
            ok: true,
            staleHours: threshold,
            removed: [],
            retainedUnverified: [],
            skippedActive: [],
            errors: [],
            sweptAt: isoNow(),
            tempProfiles: null,
            legacyPublicRenderAssets: { removed: 0, errors: 0 },
        };
        const activeIds = activeJobIds();
        const activeNames = activeFilenames();

        await fsp.mkdir(outDir, { recursive: true });
        await fsp.mkdir(renderPropsDir, { recursive: true });
        await fsp.mkdir(renderAssetsDir, { recursive: true });

        for (const entry of await listEntries(renderAssetsDir)) {
            if (!entry.isDirectory()) continue;
            const jobId = entry.name;
            if (activeIds.has(jobId)) {
                result.skippedActive.push({ type: 'render-assets', jobId });
                continue;
            }
            const target = path.join(renderAssetsDir, entry.name);
            const age = await ageHours(target);
            if (age !== undefined && age >= threshold) {
                result.retainedUnverified.push({ type: 'stale-render-assets', name: entry.name });
            }
        }

        for (const entry of await listEntries(renderPropsDir)) {
            if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.json')) continue;
            const jobId = entry.name.slice(0, -5);
            if (activeIds.has(jobId)) {
                result.skippedActive.push({ type: 'props-json', jobId });
                continue;
            }
            const target = path.join(renderPropsDir, entry.name);
            const age = await ageHours(target);
            if (age !== undefined && age >= threshold) {
                result.retainedUnverified.push({ type: 'stale-props-json', name: entry.name });
            }
        }

        for (const entry of await listEntries(outDir)) {
            if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.mp4')) continue;
            if (activeNames.has(entry.name.toLowerCase())) {
                result.skippedActive.push({ type: 'rendered-mp4', filename: entry.name });
                continue;
            }
            const target = path.join(outDir, entry.name);
            const age = await ageHours(target);
            if (age !== undefined && age >= threshold) {
                result.retainedUnverified.push({ type: 'stale-rendered-mp4', name: entry.name });
            }
        }

        const legacyRoot = path.join(projectDir, 'public', 'render-assets');
        const resolvedProject = path.resolve(projectDir);
        const resolvedLegacy = path.resolve(legacyRoot);
        if (resolvedLegacy.startsWith(resolvedProject + path.sep)) {
            for (const entry of await listEntries(legacyRoot)) {
                if (!entry.isDirectory() || !isSafeJobId(entry.name)) continue;
                if (activeIds.has(entry.name)) {
                    result.skippedActive.push({ type: 'legacy-public-render-assets', jobId: entry.name });
                    continue;
                }
                const target = path.join(legacyRoot, entry.name);
                const age = await ageHours(target);
                if (age !== undefined && age >= threshold) {
                    result.retainedUnverified.push({ type: 'legacy-public-render-assets', name: entry.name });
                }
            }
        }

        // A different process may still own an old Chrome/bundle directory.
        // The standalone helper is retained for explicit scoped tooling only.
        result.tempProfiles = { removed: 0, errors: 0, reportOnly: true };

        result.privateTempRelease=await sweepPrivateReleases();
        result.ok = result.errors.length === 0 && result.tempProfiles.errors === 0 && result.legacyPublicRenderAssets.errors === 0;
        lastSweep = result;
        await log('Stale sweep completed', {
            ok: result.ok,
            staleHours: result.staleHours,
            removed: result.removed.length,
            retainedUnverified: result.retainedUnverified.length,
            skippedActive: result.skippedActive.length,
            errors: result.errors.length,
            tempProfiles: result.tempProfiles,
            privateTempRelease: result.privateTempRelease,
            legacyPublicRenderAssets: result.legacyPublicRenderAssets,
            sweptAt: result.sweptAt,
        });
        return result;
    }

    function startStaleSweepTimer() {
        if (sweepTimer) return sweepTimer;
        const interval = Number.isFinite(sweepIntervalMs) && sweepIntervalMs >= 60 * 1000
            ? sweepIntervalMs
            : 60 * 60 * 1000;
        sweepTimer = setInterval(() => {
            runStartupSweep().catch((error) => {
                log('Stale sweep failed', { error: error.message }).catch(() => {});
            });
        }, interval);
        if (typeof sweepTimer.unref === 'function') sweepTimer.unref();
        return sweepTimer;
    }

    app.post('/cleanup/:jobId', async (req, res) => {
        try {
            const body = req.body || {};
            const token = String(req.headers.authorization || '').replace(/^Bearer /, '');
            const result = await cleanupJob(req.params.jobId, body.filename, body.release, token);
            // Always return HTTP 200. Cleanup is post-commit housekeeping and must not reverse a durable render success.
            res.status(200).json(result);
        } catch (error) {
            await log('Unexpected cleanup endpoint error', { jobId: req.params.jobId, error: error.message });
            res.status(200).json({
                ok: false,
                duplicateSafe: true,
                jobId: req.params.jobId,
                error: error.message,
                cleanedAt: isoNow(),
            });
        }
    });

    return {
        cleanupJob,
        runStartupSweep,
        startStaleSweepTimer,
        staleHours,
        sweepIntervalMs,
        getLastSweep: () => lastSweep,
        logFile,
    };
}

module.exports = {
    registerRemotionCleanup,
    isDisposableTempDirName,
    sweepDisposableTempDirs,
};
