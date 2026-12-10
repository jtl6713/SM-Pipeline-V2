const express = require('express');
const rateLimit = require('express-rate-limit');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { registerRemotionCleanup } = require('./remotion-cleanup');
const {createPrivateRenderTemp}=require('./private-render-temp');
const {createAdmissionFence,authorized:authorizeDrain} = require('./remotion-admission-fence');
const { authoritativeRenderPlan } = require('./authoritative-duration');
const { verifyFirstFrame } = require('./first-frame-verify');
const { classifyRenderFailure, runRenderAttempts, isMemoryFailure } = require('./render-retry-policy');

const housekeepingConfigured = require('./housekeeping-config').configureRenderer(__dirname);
const app = express();

const PORT = Number(process.env.PORT || 3333);
const DEFAULT_FPS = 30;
const DEFAULT_VOICEOVER_TAIL_SECONDS = 0;
const DEFAULT_MUSIC_BOOST_DELTA = 0.05;
const DEFAULT_MUSIC_BOOST_FADE_SECONDS = 0.5;
const DEFAULT_MUSIC_END_FADE_SECONDS = 0.5;
const PIPELINE_RUNNER_INTERNAL_URL = String(
    process.env.PIPELINE_RUNNER_INTERNAL_URL || 'http://127.0.0.1:3350'
).replace(/\/$/, '');
const SERVICE_VERSION = '2026-12-06-4090-interrupted-recovery-v1';
const PROJECT_DIR = __dirname;
const PUBLIC_DIR = path.join(PROJECT_DIR, 'public');
const OUT_DIR = path.join(PROJECT_DIR, 'out');
const RENDER_PROPS_DIR = path.join(PROJECT_DIR, 'render-props');
// Keep job media OUT of public/. Remotion copies public/ into every Chrome
// bundle; putting multi-GB render-assets there caused "Copying public dir 5GB"
// and Chrome connect timeouts when Content 239–242 burst concurrent renders.
const RENDER_ASSETS_DIR = path.join(PROJECT_DIR, 'job-assets');
const RENDER_ASSETS_URL_PREFIX = '/job-assets';
const MAX_CONCURRENT_REMOTION_RENDERS = Math.max(
    1,
    Number(process.env.REMOTION_MAX_CONCURRENT || 1) || 1,
);
// Media Asset recTnq3abS2rcsTzK — hard-pinned (ignore env; a wrong override once
// pointed Remotion at a music-library MP3 as the brand watermark).
const CHICAGO_WATERMARK_DRIVE_FILE_ID = '1WQyd5W1__HkaEkWyC38IMErW8702Rd4u';
const STUDIO_BRAND_WATERMARK_HOST_MARKERS = [
    'studio.chicagoshining.com/api/public/branding/watermark',
    'media.chicagoshining.com/studio/previews/branding/',
];

app.set('trust proxy', true);

// A single bounded bucket for render admission, not req.ip (this server
// trusts the tunnel proxy). Spoofed forwarding headers and arbitrary claim
// identifiers cannot create additional buckets. Keep status/cleanup separate.
const renderRateLimiter = rateLimit({
    windowMs: 60_000,
    limit: 60,
    keyGenerator: () => 'render-admission',
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    passOnStoreError: false,
    message: {accepted:false,error:'render_admission_rate_limited'},
});
const parseJson = express.json({ limit: '100mb' });
app.use((req,res,next) => {
    // Let the render route apply its limiter BEFORE parsing the large body.
    if (req.method === 'POST' && /^\/render\/?$/i.test(req.path)) return next();
    return parseJson(req,res,next);
});

const jobs = require('./terminal-status-handoff').loadTerminalHandoff(PROJECT_DIR);
const {CLAIM: SELECTED_PHOTO_CLAIM,createAdmissionLedger}=require('./selected-photo-render-admission');
const renderAdmissionLedger=createAdmissionLedger(PROJECT_DIR);
const executionLedger=require('./selected-photo-execution').createExecutionLedger(PROJECT_DIR);
const terminalJournal=require('./selected-photo-terminal-journal').createTerminalJournal(PROJECT_DIR);
const keyedTerminal=require('./keyed-terminal-lifecycle').createKeyedTerminalLifecycle(terminalJournal,jobs,PORT);
function isLocalRendererRequest(req){
    return req.get('host')===`127.0.0.1:${PORT}`
        && ['127.0.0.1','::ffff:127.0.0.1','::1'].includes(req.socket.remoteAddress);
}
const terminalReadLimiter=rateLimit({
    windowMs:60_000,limit:60,keyGenerator:()=> 'terminal-journal-read',
    skip:req=>jobs.has(req.params.jobId)||!isLocalRendererRequest(req),
    standardHeaders:'draft-8',legacyHeaders:false,passOnStoreError:false,
    message:{found:false,error:'terminal_journal_rate_limited'},
});
const {terminalProof}=require('./selected-photo-terminal-proof');
const terminalProofLimiter=rateLimit({
    windowMs:60_000,limit:60,keyGenerator:()=> 'terminal-proof-read',
    standardHeaders:'draft-8',legacyHeaders:false,passOnStoreError:false,
    message:{ok:false,error:'terminal_proof_rate_limited'},
});
app.get('/internal/terminal-proof/:jobId',terminalProofLimiter,(req,res)=>{
    res.set('Cache-Control','private, no-store');
    if(!isLocalRendererRequest(req)||!authorizeDrain(req.headers.authorization,process.env.REMOTION_ADMISSION_TOKEN))
        return res.status(403).json({ok:false,error:'terminal_proof_authorization_unavailable'});
    const proof=terminalProof(terminalJournal,keyedTerminal,req.params.jobId,req.headers['x-studio-render-claim']);
    return res.status(proof.status).json(proof.body);
});
const admissionFence = createAdmissionFence();
// #4403: baseline observation only; do not change live admission or existing cap.
const renderCapacityObserver = require('./render-capacity-observer').createResourceMonitor(PROJECT_DIR);
void renderCapacityObserver.sample();
const renderCapacityTimer = setInterval(() => { void renderCapacityObserver.sample(); }, 5000);
renderCapacityTimer.unref();
// The trial is deliberately disabled until canonical claim/refill integration
// and protected deployment acceptance. Legacy callers retain current behavior.
const RESOURCE_CAPACITY_TRIAL = process.env.REMOTION_RESOURCE_CAPACITY_TRIAL === '1';
const executionCapacity = require('./render-execution-capacity').createRenderExecutionCapacity({
    enabled:RESOURCE_CAPACITY_TRIAL, configuredCap:MAX_CONCURRENT_REMOTION_RENDERS,
    observe: options => renderCapacityObserver.snapshot({...options,fenced:admissionFence.snapshot().admissionClosed}),
});
app.get('/internal/render-capacity', (req,res)=>{
    res.set('Cache-Control','private, no-store');
    if(!isLocalRendererRequest(req)||!authorizeDrain(req.headers.authorization,process.env.REMOTION_ADMISSION_TOKEN))
        return res.status(403).json({ok:false,error:'capacity_authorization_unavailable'});
    const fence = admissionFence.snapshot();
    const occupied = Math.max(countSlotHoldingRemotionJobs(), fence.activeAcceptedOperations);
    return res.json({ok:true, mode:RESOURCE_CAPACITY_TRIAL?'execution_reservation_trial':'observation_only', execution:executionCapacity.snapshot(), active:countSlotHoldingRemotionJobs(),
        preparing:countPreparingRemotionJobs(), queued:remotionRenderWaiters.length,
        ...renderCapacityObserver.snapshot({configuredCap:MAX_CONCURRENT_REMOTION_RENDERS,occupied,fenced:fence.admissionClosed})});
});
// Controlled cutover can start the new listener closed before it accepts work.
// The owner value is ephemeral, not a credential; the normal authenticated
// end route releases the lease. Ordinary boots have no bootstrap owner.
const bootstrapAdmissionOwner = process.env.REMOTION_BOOTSTRAP_ADMISSION_OWNER;
if (bootstrapAdmissionOwner !== undefined) {
    if (!housekeepingConfigured || !admissionFence.begin(bootstrapAdmissionOwner))
        throw Error('controlled_first_boot_admission_unverified');
}
// Token is independent of cleanup authority. No configured secret = no control.
app.post('/admin/admission-fence', (req,res)=>{
    if(!authorizeDrain(req.headers.authorization, process.env.REMOTION_ADMISSION_TOKEN))return res.status(403).json({ok:false});
    const {action,owner}=req.body||{};
    const accepted=action==='begin'?admissionFence.begin(owner):action==='end'?admissionFence.end(owner):false;
    return res.status(accepted?200:409).json({ok:accepted,...admissionFence.snapshot()});
});
const remotionCleanup = registerRemotionCleanup({
    app,
    jobs,
    projectDir: PROJECT_DIR,
    outDir: OUT_DIR,
    renderPropsDir: RENDER_PROPS_DIR,
    renderAssetsDir: RENDER_ASSETS_DIR,
});

let activeRemotionRenders = 0;
const remotionRenderWaiters = [];

// Slot holders only — preparing (Drive localize) must NOT inflate activeRenders.
// Accept-before-download leaves jobs in preparing before acquireRemotionSlot;
// counting them made reconcile set active=2 > max=1 and park the waiter queue.
function countSlotHoldingRemotionJobs() {
    let count = 0;
    for (const job of jobs.values()) {
        if (job?.holdsRemotionSlot) {
            count += 1;
            continue;
        }
        const status = String(job?.status || '').trim().toLowerCase();
        if (status === 'rendering') {
            count += 1;
        }
    }
    return count;
}

function countPreparingRemotionJobs() {
    let count = 0;
    for (const job of jobs.values()) {
        const status = String(job?.status || '').trim().toLowerCase();
        if (status === 'preparing' && !job?.holdsRemotionSlot) {
            count += 1;
        }
    }
    return count;
}

function reconcileRemotionSlots(reason = 'health') {
    const holders = countSlotHoldingRemotionJobs();
    const preparing = countPreparingRemotionJobs();
    // Never let reconcile push active above maxConcurrent (old preparing bug).
    const target = Math.min(holders, MAX_CONCURRENT_REMOTION_RENDERS);
    if (activeRemotionRenders === target) {
        return {
            corrected: false,
            inFlight: holders,
            preparing,
            activeRemotionRenders,
        };
    }
    console.warn(
        `[remotion] slot counter drift (${reason}): active=${activeRemotionRenders} ` +
            `holders=${holders} preparing=${preparing} → active=${target}`,
    );
    activeRemotionRenders = target;
    while (activeRemotionRenders < MAX_CONCURRENT_REMOTION_RENDERS && remotionRenderWaiters.length) {
        const next = remotionRenderWaiters.shift();
        if (next) next();
    }
    return {
        corrected: true,
        inFlight: holders,
        preparing,
        activeRemotionRenders,
    };
}

// Liveness before static middleware. Deploy-SMService polls /health; a multi-GB
// job-assets stale sweep must never run inside the listen callback or public
// health stays Cloudflare 502 past the deploy timeout.
app.get('/health', (req, res) => {
    const slotSync = reconcileRemotionSlots('health');
    res.json({
        ok: true,
        service: 'SM Pipeline V2 Remotion Render Server',
        version: SERVICE_VERSION,
        voiceoverSupport: true,
        voiceoverAwareDuration: true,
        defaultVoiceoverTailSeconds: DEFAULT_VOICEOVER_TAIL_SECONDS,
        postVoiceoverMusicBoost: true,
        privateDriveImageLocalization: true,
        watermarkLocalization: true,
        jobAssetsOutsidePublic: true,
        remotionMaxConcurrent: MAX_CONCURRENT_REMOTION_RENDERS,
        remotionExecutionCapacity: executionCapacity.snapshot(),
        remotionMemoryIncident: renderCapacityObserver.memoryStatus(),
        admissionFence: admissionFence.snapshot(),
        selectedPhotoAdmissionV1: true,
        selectedPhotoTerminalJournalV1: true,
        selectedPhotoTerminalProofV1: true,
        selectedPhotoInterruptedRecoveryV1: true,
        remotionActiveRenders: activeRemotionRenders,
        // Slot holders only (rendering / holdsRemotionSlot) — not preparing.
        remotionInFlightJobs: slotSync.inFlight,
        remotionPreparingJobs: slotSync.preparing ?? countPreparingRemotionJobs(),
        remotionSlotReconciled: slotSync.corrected,
        remotionQueuedRenders: remotionRenderWaiters.length,
        remotionJobs: [...jobs.values()].map((job) => ({
            jobId: job.jobId,
            status: keyedTerminal.publicStatus(job),
            holdsRemotionSlot: Boolean(job.holdsRemotionSlot),
            createdAt: job.createdAt || null,
            updatedAt: job.updatedAt || null,
            filename: job.filename || null,
        })),
        cleanup: {
            enabled: true,
            legacyReportOnly: true,
            artifactLifecycleV1: true,
            privateRenderTempV1: true,
            privateRenderTempEnabled: process.env.REMOTION_PRIVATE_RENDER_TEMP === '1',
            cleanupAuthorizationConfigured: String(process.env.REMOTION_CLEANUP_TOKEN || '').trim().length >= 32,
            staleHours: remotionCleanup.staleHours,
            sweepIntervalMs: remotionCleanup.sweepIntervalMs,
            lastSweep: remotionCleanup.getLastSweep(),
        },
        port: PORT,
        time: nowIso(),
    });
});

// Serve rendered output files.
app.use('/out', express.static(OUT_DIR));

// Serve public files.
// This makes URLs like http://localhost:3333/Assets/video1_proxy.mp4 work.
// It is also useful for the controlled V4 remote URL test.
app.use(express.static(PUBLIC_DIR));

// Job-local clips/music/VO/watermarks — outside public/, fetched by Remotion via HTTP.
app.use(RENDER_ASSETS_URL_PREFIX, express.static(RENDER_ASSETS_DIR));

function acquireRemotionSlot(job) {
    return new Promise((resolve) => {
        const tryAcquire = () => {
            if (activeRemotionRenders < MAX_CONCURRENT_REMOTION_RENDERS) {
                activeRemotionRenders += 1;
                if (job) job.holdsRemotionSlot = true;
                appendLog(
                    job,
                    `Acquired Remotion slot (${activeRemotionRenders}/${MAX_CONCURRENT_REMOTION_RENDERS})`,
                );
                resolve();
                return;
            }
            appendLog(
                job,
                `Waiting for Remotion slot (${activeRemotionRenders}/${MAX_CONCURRENT_REMOTION_RENDERS} busy, queue=${remotionRenderWaiters.length + 1})`,
            );
            remotionRenderWaiters.push(tryAcquire);
        };
        tryAcquire();
    });
}

function releaseRemotionSlot(job) {
    if (job) job.holdsRemotionSlot = false;
    activeRemotionRenders = Math.max(0, activeRemotionRenders - 1);
    const next = remotionRenderWaiters.shift();
    if (next) next();
}

function nowIso() {
    return new Date().toISOString();
}

function makeJobId() {
    const timestamp = new Date()
        .toISOString()
        .replace(/[-:.TZ]/g, '')
        .slice(0, 14);

    const random = crypto.randomBytes(4).toString('hex');

    return `job-${timestamp}-${random}`;
}

function appendLog(job, message) {
    if (!job.logs) {
        job.logs = [];
    }

    const text = String(message);
    job.logs.push(text);

    // Keep the last 80 log chunks so status responses do not get huge.
    if (job.logs.length > 80) {
        job.logs = job.logs.slice(job.logs.length - 80);
    }
}

const DEFAULT_R5_DONE_CALLBACK_URL = "https://studio.chicagoshining.com/api/hooks/r5-done";
const DEFAULT_R5_DONE_CALLBACK_TOKEN = "r5done_7kqp2nvm4w8x1c9h3z";

function notifyStudioR5Done(job) {
    if(keyedTerminal.isPending(job.jobId))return;
    if(RESOURCE_CAPACITY_TRIAL){
        if(!job.capacityCallbackReady||job.capacityCallbackSent)return;
        job.capacityCallbackSent=true;
    }
    const url = String(process.env.STUDIO_R5_CALLBACK_URL || DEFAULT_R5_DONE_CALLBACK_URL).trim();
    const secret = String(process.env.STUDIO_R5_CALLBACK_SECRET || DEFAULT_R5_DONE_CALLBACK_TOKEN).trim();
    const target = `${url}${url.includes("?") ? "&" : "?"}k=${encodeURIComponent(secret)}`;

    const payload = JSON.stringify({
        source: "remotion-render-server",
        jobId: job.jobId,
        status: job.status,
        renderUrl: job.renderUrl || null,
        completedAt: job.completedAt || null,
        error: job.error || null,
    });

    appendLog(job, `Telling Studio the render finished (${job.status})`);
    fetch(target, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${secret}`,
            "Content-Type": "application/json",
            Accept: "application/json",
        },
        body: payload,
    }).then((response) => {
        appendLog(job, `Studio R5 ping HTTP ${response.status}`);
    }).catch((error) => {
        appendLog(job, `Studio R5 ping failed: ${error.message}`);
    });
}

function getBaseUrl(req) {
    const protocol = req.protocol || 'http';
    const host = req.get('host');
    return `${protocol}://${host}`;
}

function isHttpUrl(value) {
    return typeof value === 'string' && /^https?:\/\//i.test(value);
}

function sanitizeSimpleName(value, fallback) {
    const raw = String(value || fallback || 'asset');

    return raw
        .replace(/\.[a-zA-Z0-9]+$/, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80) || fallback || 'asset';
}

function sanitizeOutputFilename(value) {
    const raw = String(value || 'render.mp4');

    let cleaned = raw
        .replace(/[^a-zA-Z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, '');

    if (!cleaned) {
        cleaned = 'render.mp4';
    }

    if (!path.extname(cleaned)) {
        cleaned += '.mp4';
    }

    return cleaned;
}

function googleDriveFileIdFromUrl(rawUrl) {
    const text = String(rawUrl || '').trim();
    if (!text) return '';
    try {
        const parsed = new URL(text);
        const host = parsed.hostname.toLowerCase();
        if (!host.includes('drive.google.com') && !host.includes('docs.google.com') && !host.includes('googleusercontent.com')) {
            return '';
        }
        const queryId = String(parsed.searchParams.get('id') || '').trim();
        if (/^[A-Za-z0-9_-]+$/.test(queryId)) return queryId;
        const fileMatch = parsed.pathname.match(/\/file\/d\/([A-Za-z0-9_-]+)/i);
        if (fileMatch) return fileMatch[1];
        const dMatch = parsed.pathname.match(/\/d\/([A-Za-z0-9_-]+)/i);
        if (dMatch) return dMatch[1];
    } catch {}
    return '';
}

function getExtensionFromUrl(rawUrl, fallbackExt) {
    try {
        const parsed = new URL(rawUrl);
        const ext = path.extname(parsed.pathname).toLowerCase();

        if (ext && /^[.][a-z0-9]+$/i.test(ext)) {
            return ext;
        }
    } catch (error) {
        // Ignore and use fallback.
    }

    return fallbackExt;
}

function makeUniqueFilename(filename, usedFilenames) {
    const ext = path.extname(filename);
    const base = path.basename(filename, ext);

    let candidate = filename;
    let counter = 2;

    while (usedFilenames.has(candidate.toLowerCase())) {
        candidate = `${base}-${counter}${ext}`;
        counter += 1;
    }

    usedFilenames.add(candidate.toLowerCase());
    return candidate;
}

function toPublicSrc(absoluteFilePath) {
    // Prefer absolute HTTP URLs under /job-assets so Remotion never needs these
    // files inside public/ (staticFile + public-dir copy).
    const relativeToJobAssets = path.relative(RENDER_ASSETS_DIR, absoluteFilePath);
    if (relativeToJobAssets && !relativeToJobAssets.startsWith('..') && !path.isAbsolute(relativeToJobAssets)) {
        const posix = relativeToJobAssets.split(path.sep).join('/');
        return `http://127.0.0.1:${PORT}${RENDER_ASSETS_URL_PREFIX}/${posix}`;
    }
    return path
        .relative(PUBLIC_DIR, absoluteFilePath)
        .split(path.sep)
        .join('/');
}

function toProjectRelative(absoluteFilePath) {
    return path
        .relative(PROJECT_DIR, absoluteFilePath)
        .split(path.sep)
        .join('/');
}


function toFiniteNumber(value, fallback) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

function resolvePublicAssetPath(src) {
    if (!src || typeof src !== 'string') {
        return undefined;
    }

    const trimmed = src.trim();
    // toPublicSrc returns http://127.0.0.1:PORT/job-assets/... so Remotion can
    // fetch outside public/. ffprobe must use the real filesystem path — never
    // path.join(public/, "http://...") which on Windows becomes
    // public\http:\127.0.0.1:...\voiceover.mp3 (CI 239–242 Blocked).
    if (/^https?:\/\//i.test(trimmed)) {
        try {
            const parsed = new URL(trimmed);
            const pathname = decodeURIComponent(parsed.pathname || '');
            if (pathname.startsWith(`${RENDER_ASSETS_URL_PREFIX}/`)) {
                const under = pathname.slice(RENDER_ASSETS_URL_PREFIX.length + 1);
                const jobPath = path.join(RENDER_ASSETS_DIR, under);
                if (fs.existsSync(jobPath)) return jobPath;
            }
            if (pathname.startsWith('/render-assets/')) {
                const under = pathname.slice('/render-assets/'.length);
                const jobPath = path.join(RENDER_ASSETS_DIR, under);
                if (fs.existsSync(jobPath)) return jobPath;
                const legacy = path.join(PUBLIC_DIR, 'render-assets', under);
                if (fs.existsSync(legacy)) return legacy;
            }
        } catch {}
        return undefined;
    }

    // Windows treats "http:..." as an absolute path; still never ffprobe a URL.
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/i.test(trimmed) && !/^[a-zA-Z]:[\\/]/.test(trimmed)) {
        return undefined;
    }

    if (path.isAbsolute(trimmed)) {
        return trimmed;
    }

    const normalized = trimmed.replace(/^[/\\]+/, '');
    if (normalized.startsWith('job-assets/') || normalized.startsWith('render-assets/')) {
        const under = normalized.replace(/^(job-assets|render-assets)\//, '');
        const jobPath = path.join(RENDER_ASSETS_DIR, under);
        if (fs.existsSync(jobPath)) return jobPath;
        const legacy = path.join(PUBLIC_DIR, 'render-assets', under);
        if (fs.existsSync(legacy)) return legacy;
    }
    return path.join(PUBLIC_DIR, normalized);
}

function probeMediaDurationSeconds(filePath, job) {
    return new Promise((resolve, reject) => {
        const args = [
            '-v',
            'error',
            ...(RESOURCE_CAPACITY_TRIAL?['-threads','1']:[]),
            '-show_entries',
            'format=duration',
            '-of',
            'default=noprint_wrappers=1:nokey=1',
            filePath,
        ];

        appendLog(job, `Probing media duration with ffprobe: ${toProjectRelative(filePath)}`);

        const child = spawn('ffprobe', args, {
            cwd: PROJECT_DIR,
            windowsHide: true,
        });

        let stdout = '';
        let stderr = '';

        child.stdout.on('data', (data) => {
            stdout += data.toString();
        });

        child.stderr.on('data', (data) => {
            stderr += data.toString();
        });

        child.on('error', (error) => {
            reject(
                new Error(
                    `Unable to start ffprobe for ${filePath}: ${error.message}`
                )
            );
        });

        child.on('close', (code) => {
            if (code !== 0) {
                reject(
                    new Error(
                        `ffprobe failed for ${filePath} with exit code ${code}: ${stderr.trim()}`
                    )
                );
                return;
            }

            const duration = Number.parseFloat(stdout.trim());

            if (!Number.isFinite(duration) || duration <= 0) {
                reject(
                    new Error(
                        `ffprobe returned an invalid duration for ${filePath}: ${stdout.trim()}`
                    )
                );
                return;
            }

            appendLog(job, `Measured voiceover duration: ${duration.toFixed(3)} seconds`);
            resolve(duration);
        });
    });
}

function getRequestedDurationFrames(body, clips, fps) {
    const explicit = toFiniteNumber(body.durationInFrames, 0);

    if (explicit > 0) {
        return Math.max(1, Math.round(explicit));
    }

    const clipTotal = Array.isArray(clips)
        ? clips.reduce(
            (sum, clip) =>
                sum + Math.max(1, Math.round(toFiniteNumber(clip.durationFrames, 1))),
            0
        )
        : 0;

    if (clipTotal > 0) {
        return clipTotal;
    }

    const requestedSeconds = toFiniteNumber(body.requestedDurationSeconds, 0);

    if (requestedSeconds > 0) {
        return Math.max(1, Math.ceil(requestedSeconds * fps));
    }

    return fps * 5;
}

function redistributeClipDurations(clips, targetFrames) {
    if (!Array.isArray(clips) || clips.length === 0) {
        throw new Error('Cannot redistribute an empty clips array.');
    }

    const safeTarget = Math.max(clips.length, Math.round(targetFrames));
    const originalDurations = clips.map((clip) =>
        Math.max(1, Math.round(toFiniteNumber(clip.durationFrames, 1)))
    );
    const originalTotal = originalDurations.reduce((sum, value) => sum + value, 0);

    if (originalTotal === safeTarget) {
        return clips.map((clip, index) => ({
            ...clip,
            durationFrames: originalDurations[index],
        }));
    }

    const raw = originalDurations.map(
        (duration) => (duration / originalTotal) * safeTarget
    );
    const allocated = raw.map((value) => Math.max(1, Math.floor(value)));
    let allocatedTotal = allocated.reduce((sum, value) => sum + value, 0);

    if (allocatedTotal < safeTarget) {
        const order = raw
            .map((value, index) => ({
                index,
                remainder: value - Math.floor(value),
            }))
            .sort((a, b) => b.remainder - a.remainder);

        let cursor = 0;

        while (allocatedTotal < safeTarget) {
            allocated[order[cursor % order.length].index] += 1;
            allocatedTotal += 1;
            cursor += 1;
        }
    } else if (allocatedTotal > safeTarget) {
        const order = allocated
            .map((value, index) => ({ index, value }))
            .sort((a, b) => b.value - a.value);

        let cursor = 0;

        while (allocatedTotal > safeTarget) {
            const target = order[cursor % order.length].index;

            if (allocated[target] > 1) {
                allocated[target] -= 1;
                allocatedTotal -= 1;
            }

            cursor += 1;

            if (cursor > safeTarget * clips.length * 2) {
                throw new Error('Unable to redistribute clip durations safely.');
            }
        }
    }

    return clips.map((clip, index) => ({
        ...clip,
        durationFrames: allocated[index],
    }));
}

async function ensureDirectories() {
    await fsp.mkdir(OUT_DIR, { recursive: true });
    await fsp.mkdir(RENDER_PROPS_DIR, { recursive: true });
    await fsp.mkdir(RENDER_ASSETS_DIR, { recursive: true });
}

function isStudioBrandWatermarkUrl(rawUrl) {
    const href = String(rawUrl || '').trim().toLowerCase();
    if (!href) return false;
    return STUDIO_BRAND_WATERMARK_HOST_MARKERS.some((marker) => href.includes(marker));
}

function assertDownloadedImageFile(filePath, sourceUrl) {
    const fd = fs.openSync(filePath, 'r');
    try {
        const header = Buffer.alloc(16);
        const bytesRead = fs.readSync(fd, header, 0, 16, 0);
        const slice = header.subarray(0, bytesRead);
        const isPng = slice.length >= 8
            && slice[0] === 0x89 && slice[1] === 0x50 && slice[2] === 0x4e && slice[3] === 0x47;
        const isJpeg = slice.length >= 3
            && slice[0] === 0xff && slice[1] === 0xd8 && slice[2] === 0xff;
        const isWebp = slice.length >= 12
            && slice.toString('ascii', 0, 4) === 'RIFF'
            && slice.toString('ascii', 8, 12) === 'WEBP';
        const isGif = slice.length >= 6
            && (slice.toString('ascii', 0, 6) === 'GIF87a' || slice.toString('ascii', 0, 6) === 'GIF89a');
        if (!isPng && !isJpeg && !isWebp && !isGif) {
            const sniff = slice.toString('utf8').slice(0, 48).replace(/\s+/g, ' ');
            throw new Error(
                `Downloaded watermark is not an image (got "${sniff}" from ${sourceUrl}). `
                + 'Studio Access HTML or an empty body was saved as watermark.png.'
            );
        }
    } finally {
        fs.closeSync(fd);
    }
    const size = fs.statSync(filePath).size;
    if (size < 80) {
        throw new Error(`Downloaded watermark too small (${size} bytes) from ${sourceUrl}`);
    }
}

function downloadUrlToFile(rawUrl, destinationFilePath, redirectsLeft = 5, options = {}) {
    const expectImage = Boolean(options && options.expectImage);
    return new Promise((resolve, reject) => {
        const client = rawUrl.startsWith('https://') ? https : http;

        const request = client.get(
            rawUrl,
            {
                headers: {
                    'User-Agent': 'SM-Pipeline-V2-Remotion-Render-Server',
                    Accept: expectImage
                        ? 'image/png,image/jpeg,image/webp,image/*;q=0.8,*/*;q=0.5'
                        : '*/*',
                },
            },
            (response) => {
                const statusCode = response.statusCode || 0;

                if (
                    [301, 302, 303, 307, 308].includes(statusCode) &&
                    response.headers.location
                ) {
                    if (redirectsLeft <= 0) {
                        reject(new Error(`Too many redirects while downloading ${rawUrl}`));
                        return;
                    }

                    const redirectedUrl = new URL(response.headers.location, rawUrl).toString();
                    response.resume();

                    downloadUrlToFile(redirectedUrl, destinationFilePath, redirectsLeft - 1, options)
                        .then(resolve)
                        .catch(reject);

                    return;
                }

                if (statusCode < 200 || statusCode >= 300) {
                    response.resume();
                    reject(new Error(`Download failed ${statusCode}: ${rawUrl}`));
                    return;
                }

                const contentType = String(response.headers['content-type'] || '').toLowerCase();
                if (expectImage && (contentType.includes('text/html') || contentType.includes('application/json'))) {
                    response.resume();
                    reject(new Error(
                        `Download returned ${contentType || 'non-image'} for ${rawUrl} `
                        + '(likely Cloudflare Access HTML, not the watermark PNG)'
                    ));
                    return;
                }

                const fileStream = fs.createWriteStream(destinationFilePath);

                response.pipe(fileStream);

                fileStream.on('finish', () => {
                    fileStream.close(() => {
                        try {
                            if (expectImage) {
                                assertDownloadedImageFile(destinationFilePath, rawUrl);
                            } else {
                                const size = fs.statSync(destinationFilePath).size;
                                if (size < 32) {
                                    throw new Error(`Downloaded file too small (${size} bytes) from ${rawUrl}`);
                                }
                            }
                            resolve(destinationFilePath);
                        } catch (error) {
                            try { fs.unlinkSync(destinationFilePath); } catch {}
                            reject(error);
                        }
                    });
                });

                fileStream.on('error', (error) => {
                    reject(error);
                });
            }
        );

        request.setTimeout(5 * 60 * 1000, () => {
            request.destroy(new Error(`Download timed out: ${rawUrl}`));
        });

        request.on('error', (error) => {
            reject(error);
        });
    });
}

function inferClipMediaKind(clip) {
    const explicit = String(clip?.mediaKind || clip?.media_kind || '').trim().toLowerCase();
    if (explicit === 'video' || explicit === 'photo' || explicit === 'image') {
        return explicit === 'image' ? 'photo' : explicit;
    }
    const name = String(clip?.assetName || clip?.asset_name || clip?.fileName || clip?.file_name || '').trim();
    if (/\.(mp4|mov|m4v|webm)$/i.test(name)) return 'video';
    const src = String(clip?.src || clip?.url || '').trim();
    if (/\.(mp4|mov|m4v|webm)(\?|#|$)/i.test(src)) return 'video';
    return 'photo';
}

function sniffIsMp4File(filePath) {
    try {
        const fd = fs.openSync(filePath, 'r');
        try {
            const header = Buffer.alloc(12);
            const bytesRead = fs.readSync(fd, header, 0, 12, 0);
            if (bytesRead < 8) return false;
            // ISO BMFF: size(4) + 'ftyp'(4)
            return header.toString('ascii', 4, 8) === 'ftyp';
        } finally {
            fs.closeSync(fd);
        }
    } catch {
        return false;
    }
}

async function rewriteClipAssets({ clips, jobId, jobAssetDir, job }) {
    if (!Array.isArray(clips) || clips.length === 0) {
        throw new Error('Request body must include a non-empty clips array.');
    }

    const usedFilenames = new Set();
    const rewrittenClips = [];
    // Vibe-cut / beat-cut often stamps 20–28 clips from one Drive master. Re-download
    // of the same file stalls prepare for many minutes and piles preparingJobs.
    const driveLocalCache = new Map();

    for (let index = 0; index < clips.length; index += 1) {
        const clip = clips[index];
        const clipId = clip.id || `clip-${index + 1}`;
        let mediaKind = inferClipMediaKind(clip);
        const driveFileId = String(
            clip.googleDriveFileId
            || clip.google_drive_file_id
            || googleDriveFileIdFromUrl(clip.url)
            || googleDriveFileIdFromUrl(clip.src)
            || ''
        ).trim();
        const sourceUrl = driveFileId
            ? `${PIPELINE_RUNNER_INTERNAL_URL}/internal/drive-media/${encodeURIComponent(driveFileId)}`
            : clip.url;

        if (driveFileId && driveLocalCache.has(driveFileId)) {
            const cached = driveLocalCache.get(driveFileId);
            appendLog(
                job,
                `Reusing downloaded Drive file ${driveFileId} for clip ${clipId}`
            );
            const rewrittenClip = {
                ...clip,
                mediaKind: cached.mediaKind,
                media_kind: cached.mediaKind,
                src: toPublicSrc(cached.destination),
            };
            delete rewrittenClip.url;
            rewrittenClips.push(rewrittenClip);
            continue;
        }

        if (isHttpUrl(sourceUrl)) {
            const fallbackExt = mediaKind === 'video' ? '.mp4' : '.jpg';
            const nameExt = path.extname(String(clip.assetName || clip.asset_name || '')).toLowerCase();
            const extFromName = nameExt && /^[.][a-z0-9]+$/i.test(nameExt) ? nameExt : '';
            const ext = mediaKind === 'video'
                ? (extFromName || '.mp4')
                : (driveFileId
                    ? (extFromName || getExtensionFromUrl(clip.url || clip.src || '', fallbackExt))
                    : (extFromName || getExtensionFromUrl(sourceUrl, fallbackExt)));
            const baseName = sanitizeSimpleName(clipId, `clip-${index + 1}`);
            const filename = makeUniqueFilename(`${baseName}${ext}`, usedFilenames);
            const destination = path.join(jobAssetDir, filename);

            appendLog(
                job,
                driveFileId
                    ? `Downloading ${mediaKind} clip ${clipId} from private Drive authority`
                    : `Downloading clip ${clipId} from ${sourceUrl}`
            );
            await downloadUrlToFile(sourceUrl, destination);

            // CI 242: Drive uc?id= + missing mediaKind saved MP4 bytes as .jpg; Remotion Img failed.
            if (mediaKind !== 'video' && sniffIsMp4File(destination)) {
                const videoName = makeUniqueFilename(`${baseName}.mp4`, usedFilenames);
                const videoPath = path.join(jobAssetDir, videoName);
                fs.renameSync(destination, videoPath);
                mediaKind = 'video';
                appendLog(
                    job,
                    `Clip ${clipId} bytes are MP4 (ftyp); renamed to ${toProjectRelative(videoPath)} and mediaKind=video`
                );
                if (driveFileId) {
                    driveLocalCache.set(driveFileId, { destination: videoPath, mediaKind: 'video' });
                }
                const rewrittenClip = {
                    ...clip,
                    mediaKind: 'video',
                    media_kind: 'video',
                    src: toPublicSrc(videoPath),
                };
                delete rewrittenClip.url;
                rewrittenClips.push(rewrittenClip);
                continue;
            }

            appendLog(job, `Downloaded clip ${clipId} to ${toProjectRelative(destination)}`);
            if (driveFileId) {
                driveLocalCache.set(driveFileId, { destination, mediaKind });
            }

            const rewrittenClip = {
                ...clip,
                mediaKind,
                media_kind: mediaKind,
                src: toPublicSrc(destination),
            };

            delete rewrittenClip.url;

            rewrittenClips.push(rewrittenClip);
            continue;
        }

        if (clip.src) {
            const rewrittenClip = {
                ...clip,
            };

            delete rewrittenClip.url;

            rewrittenClips.push(rewrittenClip);
            continue;
        }

        if (clip.url && !isHttpUrl(clip.url)) {
            // Allows a local path accidentally sent as url instead of src.
            const rewrittenClip = {
                ...clip,
                src: clip.url,
            };

            delete rewrittenClip.url;

            rewrittenClips.push(rewrittenClip);
            continue;
        }

        throw new Error(`Clip ${index + 1} must include either src or url.`);
    }

    return rewrittenClips;
}

async function rewriteMusicAsset({ music, jobAssetDir, job }) {
    if (!music) {
        return undefined;
    }

    if (isHttpUrl(music.url)) {
        const ext = getExtensionFromUrl(music.url, '.mp3');
        const filename = `music${ext}`;
        const destination = path.join(jobAssetDir, filename);

        appendLog(job, `Downloading music from ${music.url}`);
        await downloadUrlToFile(music.url, destination);
        appendLog(job, `Downloaded music to ${toProjectRelative(destination)}`);

        const rewrittenMusic = {
            ...music,
            src: toPublicSrc(destination),
        };

        delete rewrittenMusic.url;

        return rewrittenMusic;
    }

    if (music.src) {
        const rewrittenMusic = {
            ...music,
        };

        delete rewrittenMusic.url;

        return rewrittenMusic;
    }

    if (music.url && !isHttpUrl(music.url)) {
        const rewrittenMusic = {
            ...music,
            src: music.url,
        };

        delete rewrittenMusic.url;

        return rewrittenMusic;
    }

    return undefined;
}


function normalizeVoiceover(body) {
    if (!body || typeof body !== 'object') {
        return undefined;
    }

    if (body.voiceover && typeof body.voiceover === 'object') {
        return body.voiceover;
    }

    // Backward-compatible alias for callers that send voiceoverUrl directly.
    if (typeof body.voiceoverUrl === 'string' && body.voiceoverUrl.trim()) {
        return {
            url: body.voiceoverUrl.trim(),
            volume:
                typeof body.voiceoverVolume === 'number'
                    ? body.voiceoverVolume
                    : 1,
        };
    }

    return undefined;
}

async function rewriteVoiceoverAsset({ voiceover, jobAssetDir, job }) {
    if (!voiceover) {
        return undefined;
    }

    if (isHttpUrl(voiceover.url)) {
        const ext = getExtensionFromUrl(voiceover.url, '.mp3');
        const filename = `voiceover${ext}`;
        const destination = path.join(jobAssetDir, filename);

        appendLog(job, `Downloading voiceover from ${voiceover.url}`);
        await downloadUrlToFile(voiceover.url, destination);
        appendLog(
            job,
            `Downloaded voiceover to ${toProjectRelative(destination)}`
        );

        const rewrittenVoiceover = {
            ...voiceover,
            src: toPublicSrc(destination),
        };

        delete rewrittenVoiceover.url;

        return rewrittenVoiceover;
    }

    if (voiceover.src) {
        const rewrittenVoiceover = {
            ...voiceover,
        };

        delete rewrittenVoiceover.url;

        return rewrittenVoiceover;
    }

    if (voiceover.url && !isHttpUrl(voiceover.url)) {
        const rewrittenVoiceover = {
            ...voiceover,
            src: voiceover.url,
        };

        delete rewrittenVoiceover.url;

        return rewrittenVoiceover;
    }

    throw new Error('Voiceover must include either src or url.');
}

async function rewriteWatermarkAsset({ watermarkUrl, jobAssetDir, job }) {
    const raw = String(watermarkUrl || '').trim();
    if (!raw) return '';

    // ChicagoShining brand watermark is a single known Drive PNG. Never trust an
    // arbitrary Drive id from props — R4/catalog have sent VO/music/clip ids and
    // Remotion then saved ID3/MP4 bytes as watermark.png (CI 239–243).
    const extractedId = googleDriveFileIdFromUrl(raw);
    const driveFileId = CHICAGO_WATERMARK_DRIVE_FILE_ID;
    if (extractedId && extractedId !== driveFileId) {
        appendLog(
            job,
            `Ignoring non-brand watermark Drive id ${extractedId}; using authority ${driveFileId}`
        );
    } else if (isStudioBrandWatermarkUrl(raw) || !extractedId) {
        appendLog(job, `Using Chicago brand watermark Drive authority ${driveFileId}`);
    }

    const sourceUrl = `${PIPELINE_RUNNER_INTERNAL_URL}/internal/drive-media/${encodeURIComponent(driveFileId)}`;

    if (!isHttpUrl(sourceUrl)) return raw;

    const destination = path.join(jobAssetDir, 'watermark.png');

    appendLog(job, `Downloading watermark from private Drive authority (${driveFileId})`);
    await downloadUrlToFile(sourceUrl, destination, 5, { expectImage: true });
    appendLog(job, `Downloaded watermark to ${toProjectRelative(destination)}`);
    return toPublicSrc(destination);
}

function compactRemotionFailure(job, exitCode, diagnostic, spawnError) {
    const failure = classifyRenderFailure({exitCode, diagnostic, spawnError});
    const error = new Error(`Remotion render failed with exit code ${exitCode} [${failure.code}]: ${failure.reason}`);
    error.renderFailure = failure;
    return error;
}

async function rewriteYouTubeFirstFrame({ config, originalClips, rewrittenClips, jobAssetDir, job }) {
    if (!config?.enabled) return null;
    const cover = String(config.coverUrl || '').trim();
    if (!cover) {
        throw new Error('YouTube first-frame cover unavailable: Studio Thumbnail_URL is empty. No substitute image was generated.');
    }
    const driveId = googleDriveFileIdFromUrl(cover);
    const sourceUrl = driveId
        ? `${PIPELINE_RUNNER_INTERNAL_URL}/internal/drive-media/${encodeURIComponent(driveId)}`
        : cover;
    if (!isHttpUrl(sourceUrl)) {
        throw new Error('YouTube first-frame cover is not a fetchable URL or Drive asset.');
    }
    // Reuse the localized original when Studio's cover is also a still clip.
    for (let i = 0; i < (originalClips || []).length; i += 1) {
        const clip = originalClips[i];
        if (clip?.url !== cover && clip?.src !== cover) continue;
        if (inferClipMediaKind(clip) === 'video') continue;
        const local = resolvePublicAssetPath(rewrittenClips[i]?.src);
        if (local) {
            assertDownloadedImageFile(local, 'localized clip cover');
            appendLog(job, 'YouTube cover reused from existing localized source image.');
            return {
                enabled: true,
                src: toPublicSrc(local),
                holdFrames: clamp(Math.round(toFiniteNumber(config.holdFrames, 21)), 15, 23),
                fadeFrames: clamp(Math.round(toFiniteNumber(config.fadeFrames, 4)), 1, 8),
            };
        }
    }
    const temp = path.join(jobAssetDir, 'youtube-first-frame-cover.download');
    await downloadUrlToFile(sourceUrl, temp, 5, { expectImage: true });
    const bytes = await fsp.readFile(temp);
    const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
    const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
    const isWebp = bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
    const isGif = bytes.toString('ascii', 0, 3) === 'GIF';
    const ext = isPng ? '.png' : isJpeg ? '.jpg' : isWebp ? '.webp' : isGif ? '.gif' : '';
    if (!ext) throw new Error('Localized YouTube cover format is unsupported.');
    const filename = path.join(jobAssetDir, 'youtube-first-frame-cover' + ext);
    await fsp.rename(temp, filename);
    appendLog(job, 'Localized existing Studio YouTube cover; no AI generation or MP4 re-encode.');
    return {
        enabled: true,
        src: toPublicSrc(filename),
        holdFrames: clamp(Math.round(toFiniteNumber(config.holdFrames, 21)), 15, 23),
        fadeFrames: clamp(Math.round(toFiniteNumber(config.fadeFrames, 4)), 1, 8),
    };
}

async function buildRewrittenProps({ body, jobId, job }) {
    if (String(body.compositionId || '') === 'ARM-SMOKE') {
        const filename = sanitizeOutputFilename(body.filename || 'arm-smoke.mp4');
        return {
            filename,
            props: { filename },
        };
    }

    const jobAssetDir = path.join(RENDER_ASSETS_DIR, jobId);

    await fsp.mkdir(jobAssetDir, { recursive: true });

    const expectedClipCount = Math.max(
        0,
        Math.round(toFiniteNumber(body.expectedClipCount, 0))
    );
    const receivedClipCount = Array.isArray(body.clips) ? body.clips.length : 0;

    if (expectedClipCount > 0 && receivedClipCount !== expectedClipCount) {
        throw new Error(
            `Render clip count mismatch before asset download: expected ` +
            `${expectedClipCount}, received ${receivedClipCount}.`
        );
    }

    const rewrittenClips = await rewriteClipAssets({
        clips: body.clips,
        jobId,
        jobAssetDir,
        job,
    });

    if (
        expectedClipCount > 0 &&
        rewrittenClips.length !== expectedClipCount
    ) {
        throw new Error(
            `Render clip count mismatch after asset download: expected ` +
            `${expectedClipCount}, retained ${rewrittenClips.length}.`
        );
    }

    const rewrittenMusic = await rewriteMusicAsset({
        music: body.music,
        jobAssetDir,
        job,
    });

    const rewrittenVoiceover = await rewriteVoiceoverAsset({
        voiceover: normalizeVoiceover(body),
        jobAssetDir,
        job,
    });

    const rewrittenWatermarkUrl = await rewriteWatermarkAsset({
        watermarkUrl: body.watermarkUrl,
        jobAssetDir,
        job,
    });
    const youtubeFirstFrame = await rewriteYouTubeFirstFrame({
        config: body.youtubeFirstFrame,
        originalClips: body.clips,
        rewrittenClips,
        jobAssetDir,
        job,
    });

    const filename = sanitizeOutputFilename(body.filename || `${jobId}.mp4`);
    const fps = Math.max(
        1,
        Math.round(toFiniteNumber(body.fps, DEFAULT_FPS))
    );
    const requestedDurationFrames = getRequestedDurationFrames(
        body,
        rewrittenClips,
        fps
    );

    let voiceoverDurationSeconds;
    let voiceoverEndFrame;
    let effectiveTailSeconds = 0;
    let finalDurationFrames = requestedDurationFrames;

    if (rewrittenVoiceover) {
        const voiceoverPath = resolvePublicAssetPath(rewrittenVoiceover.src);

        if (!voiceoverPath) {
            throw new Error(
                'Voiceover was provided, but its local file path could not be resolved.'
            );
        }

        voiceoverDurationSeconds = await probeMediaDurationSeconds(
            voiceoverPath,
            job
        );

        // Picture after speech is not a separate budget. Slide and video
        // length follow the measured voiceover (and any silent hold already
        // baked into the clip list).
        effectiveTailSeconds = 0;

        voiceoverEndFrame = Math.ceil(voiceoverDurationSeconds * fps);
        const voiceoverRequiredFrames = Math.ceil(
            (voiceoverDurationSeconds + effectiveTailSeconds) * fps
        );

        const durationIsExplicit = body.durationIsExplicit === true || body.durationIsExplicit === true;
        finalDurationFrames = durationIsExplicit
            ? Math.max(requestedDurationFrames, voiceoverRequiredFrames)
            : voiceoverRequiredFrames;

        appendLog(
            job,
            `Voiceover-aware duration: requested=${requestedDurationFrames} frames, ` +
            `voiceover=${voiceoverEndFrame} frames, tail=${effectiveTailSeconds}s, ` +
            `explicit=${durationIsExplicit}, final=${finalDurationFrames} frames`
        );
    } else {
        appendLog(
            job,
            `No voiceover supplied. Ignoring voiceoverTailSeconds and keeping ` +
            `${requestedDurationFrames} requested frames.`
        );
    }

    const authoritativePlan = authoritativeRenderPlan(body, rewrittenClips);
    if (authoritativePlan) {
        finalDurationFrames = authoritativePlan.finalDurationFrames;
        effectiveTailSeconds = 0;
        appendLog(
            job,
            `Authoritative timed script: locking ${finalDurationFrames} frames ` +
            `and keeping imported scene boundaries.`
        );
    }
    const hasTimingPlan = !authoritativePlan && Boolean(body.timingPlan && typeof body.timingPlan === 'object');
    const adjustedClips = (authoritativePlan || hasTimingPlan)
        ? rewrittenClips.map((clip) => ({
            ...clip,
            durationFrames: Math.max(1, Math.round(toFiniteNumber(clip.durationFrames, 1))),
        }))
        : redistributeClipDurations(
            rewrittenClips,
            finalDurationFrames
        );
    if (authoritativePlan) {
        finalDurationFrames = adjustedClips.reduce(
            (sum, clip) => sum + Math.max(1, Math.round(toFiniteNumber(clip.durationFrames, 1))),
            0
        );
    } else if (hasTimingPlan) {
        const timedTotal = adjustedClips.reduce(
            (sum, clip) => sum + Math.max(1, Math.round(toFiniteNumber(clip.durationFrames, 1))),
            0
        );
        if (finalDurationFrames > timedTotal) {
            appendLog(
                job,
                `Timing plan present; keeping authored clip durations ` +
                `(not holding last clip; plan=${timedTotal} final=${finalDurationFrames}).`
            );
        } else {
            appendLog(job, 'Timing plan present; keeping authored clip durations.');
            finalDurationFrames = timedTotal;
        }
    }

    const baseMusicVolume = rewrittenMusic
        ? clamp(
            toFiniteNumber(
                rewrittenMusic.volume,
                toFiniteNumber(body.musicVolume, 0.072)
            ),
            0,
            1
        )
        : 0;

    const defaultBoostedMusicVolume = clamp(
        baseMusicVolume + DEFAULT_MUSIC_BOOST_DELTA,
        baseMusicVolume,
        1
    );

    const postVoiceoverMusicVolume = rewrittenVoiceover
        ? clamp(
            toFiniteNumber(
                body.postVoiceoverMusicVolume,
                defaultBoostedMusicVolume
            ),
            baseMusicVolume,
            1
        )
        : baseMusicVolume;

    const musicBoostFadeSeconds = clamp(
        toFiniteNumber(
            body.musicBoostFadeSeconds,
            DEFAULT_MUSIC_BOOST_FADE_SECONDS
        ),
        0,
        5
    );

    const musicEndFadeSeconds = clamp(
        toFiniteNumber(
            body.musicEndFadeSeconds,
            DEFAULT_MUSIC_END_FADE_SECONDS
        ),
        0,
        5
    );

    const props = {
        ...body,
        filename,
        fps,
        durationInFrames: finalDurationFrames,
        requestedDurationFrames,
        voiceoverTailSeconds: effectiveTailSeconds,
        ...(authoritativePlan ? { endHoldFrames: 0, timingMode: "authoritative", timingSource: "timed_script" } : {}),
        voiceoverDurationSeconds,
        voiceoverEndFrame,
        postVoiceoverMusicVolume,
        musicBoostFadeFrames: Math.round(musicBoostFadeSeconds * fps),
        musicEndFadeFrames: Math.round(musicEndFadeSeconds * fps),
        sourceClipCount: rewrittenClips.length,
        clips: adjustedClips,
        ...(youtubeFirstFrame ? { youtubeFirstFrame } : {}),
    };

    if (rewrittenMusic) {
        props.music = {
            ...rewrittenMusic,
            volume: baseMusicVolume,
        };
        props.musicVolume = baseMusicVolume;
    }

    if (rewrittenVoiceover) {
        props.voiceover = rewrittenVoiceover;
    }

    if (rewrittenWatermarkUrl) {
        props.watermarkUrl = rewrittenWatermarkUrl;
    } else {
        delete props.watermarkUrl;
    }

    if (
        rewrittenVoiceover &&
        typeof rewrittenVoiceover.volume === 'number'
    ) {
        props.voiceoverVolume = rewrittenVoiceover.volume;
    }

    // Remove the top-level compatibility alias after normalizing it.
    delete props.voiceoverUrl;

    // These are server-only controls and should not be passed into Remotion props.
    delete props.compositionId;
    delete props.requestedDurationSeconds;

    return {
        filename,
        props,
    };
}

async function savePropsFile({ jobId, props }) {
    const propsFilePath = path.join(RENDER_PROPS_DIR, `${jobId}.json`);

    // Node writes UTF-8 without BOM by default.
    await fsp.writeFile(propsFilePath, JSON.stringify(props, null, 2), 'utf8');

    return propsFilePath;
}

function runRemotionRenderAttempt({ jobId, compositionId, filename, propsFilePath }) {
    const job = jobs.get(jobId);

    return (async () => {
        await acquireRemotionSlot(job);
        try {
            if (job.status === 'failed') throw Error(job.error || 'Render cancelled.');
            await new Promise((resolve, reject) => {
                const outputRelative = `out/${filename}`;
                const propsRelative = `./${toProjectRelative(propsFilePath)}`;

                const browser = String(process.env.REMOTION_BROWSER_EXECUTABLE || '').trim();
                const browserFlag = browser ? ` --browser-executable="${browser}"` : '';
                // Empty public-dir keeps Remotion from copying multi-GB job assets.
                // Clips/music/VO/watermark are absolute http://127.0.0.1:PORT/job-assets/... URLs.
                const emptyPublicDir = path.join(PROJECT_DIR, 'public-empty');
                fs.mkdirSync(emptyPublicDir, { recursive: true });
                const command =
                    `npx remotion render src/index.ts ${compositionId} ` +
                    `"${outputRelative}" ` +
                    `"--props=${propsRelative}" ` +
                    `--public-dir="${emptyPublicDir}" ` +
                    `--overwrite${browserFlag}` +
                    (Number.isSafeInteger(job.frameWorkers) ? ` --concurrency=${job.frameWorkers}` : '');

                job.status = 'rendering';
                job.renderCommand = command;
                job.updatedAt = nowIso();

                appendLog(job, `Starting Remotion render: ${command}`);

                const child = spawn(command, {
                    cwd: PROJECT_DIR,
                    shell: true,
                    windowsHide: true,
                    ...(job.privateTemp ? {env:{...process.env,TEMP:job.privateTemp.dir,TMP:job.privateTemp.dir,TMPDIR:job.privateTemp.dir}} : {}),
                });
                job.childPid = child.pid || null;

                let diagnostic = '';
                let spawnError = null;
                const capture = data => {
                    const text = data.toString();
                    diagnostic = (diagnostic + text).slice(-65536);
                    appendLog(job, text);
                };
                child.stdout.on('data', capture);
                child.stderr.on('data', capture);
                // Node emits close after error. Do not release the slot or
                // authorize another attempt while the child may still exist.
                child.on('error', error => {
                    spawnError = error;
                    capture(`Render process error: ${error.message}`);
                });

                child.on('close', async (code) => {
                    job.exitCode = code;
                    job.updatedAt = nowIso();
                    job.childPid = null;
                    job.privateTempChildExited = code === 0 && !spawnError;
                    if (job.status === 'failed') {
                        reject(Error(job.error || 'Render cancelled.'));
                        return;
                    }

                    if (code === 0 && !spawnError) {
                        try {
                            if (job.props?.youtubeFirstFrame?.enabled) {
                                const coverPath = resolvePublicAssetPath(job.props.youtubeFirstFrame.src);
                                if (!coverPath) throw new Error('Cover path missing after MP4 encoding.');
                                const videoPath = path.join(OUT_DIR, filename);
                                const previewPath = path.join(OUT_DIR, filename.replace(/\.mp4$/i, '') + '-opening.jpg');
                                job.firstFrameVerification = await verifyFirstFrame({videoPath, coverPath, previewPath,bounded:RESOURCE_CAPACITY_TRIAL});
                                job.firstFramePreviewUrl = job.renderUrl.replace(/\.mp4$/i, '-opening.jpg');
                                appendLog(job, 'YouTube first encoded frame verified against the intended Studio cover.');
                            }
                        } catch (error) {
                            job.status = 'preparing';
                            const failure = new Error('YouTube first-frame verification failed: ' + error.message);
                            appendLog(job, failure.message);
                            reject(failure);
                            return;
                        }
                        job.status = 'completed';
                        job.completedAt = nowIso();
                        appendLog(job, `Render completed: ${outputRelative}`);
                        notifyStudioR5Done(job);
                        resolve();
                    } else {
                        // The process is closed. Keep the existing admitted
                        // job active while deciding whether a retry is safe.
                        job.status = 'preparing';
                        const failure = compactRemotionFailure(job, code, diagnostic, Boolean(spawnError));
                        job.retryDisposition = failure.renderFailure.code;
                        appendLog(job, failure.message);
                        reject(failure);
                    }
                });
            });
        } finally {
            if (job.holdsRemotionSlot) releaseRemotionSlot(job);
            reconcileRemotionSlots('render-finally');
        }
    })();
}

async function runRemotionRender(args) {
    const job = jobs.get(args.jobId);
    try {
        await runRenderAttempts({
            canContinue: () => jobs.get(args.jobId) === job && job.status !== 'failed',
            attempt: async attempts => {
                job.renderAttempts = attempts;
                job.nextRetryAt = null;
                await runRemotionRenderAttempt(args);
            },
            onRetry: ({attempts, delay, failure}) => {
                job.status = 'preparing';
                job.updatedAt = nowIso();
                job.nextRetryAt = new Date(Date.now() + delay).toISOString();
                job.retryDisposition = failure.code;
                appendLog(job, `QA same-job retry scheduled after attempt ${attempts} (${failure.code})`);
            },
        });
    } catch (error) {
        // Explicit operator cancellation/force-release already sent its own
        // terminal callback. Never overwrite or retry that decision.
        if (job.status !== 'failed') {
            job.status = 'failed';
            job.error = error.message;
            // Only the final classified child-exit failure is retry evidence.
            // Operator cancellation and prepare failures never receive it.
            if(error?.renderFailure?.code === 'resource_exhausted' || isMemoryFailure(error?.message)){
                job.terminalRecoveryClass='memory_exhausted';
            }
            if(error?.renderFailure?.code === 'transient' && job.renderAttempts === 3 &&
                !job.childPid && !job.holdsRemotionSlot) {
                job.terminalRecoveryClass = 'transient_child_exit_retry_exhausted';
            }
            job.nextRetryAt = null;
            job.updatedAt = nowIso();
            appendLog(job, job.error);
            notifyStudioR5Done(job);
        }
        throw error;
    }
}

app.get('/status/:jobId', terminalReadLimiter, async (req, res) => {
    let job = jobs.get(req.params.jobId);
    if(!job && isLocalRendererRequest(req) && /^job-\d{14}-[a-f0-9]{8}-[a-f0-9]{32}$/.test(req.params.jobId) && req.params.jobId.length===60){
        // Unknown or corrupted durable state is never reported as failure.
        try{job=await keyedTerminal.restore(req.params.jobId);}
        catch{return res.status(409).json({found:false,error:'terminal_journal_unverified'});}
    }

    if (!job) {
        res.status(404).json({
            found: false,
            error: 'Job not found.',
        });
        return;
    }

    // Never expose private ownership nonce or absolute temp path.
    res.json({found:true,...keyedTerminal.publicJob(job)});
});

// Desk: clear a ghost slot after process crash / orphan holdsRemotionSlot so Worker
// admitRenderQueue is not parked on remotionInFlightJobs>=1 with zero Airtable Rendering.
app.post('/admin/force-release-slots', (req, res) => {
    const before = {
        active: activeRemotionRenders,
        waiters: remotionRenderWaiters.length,
        jobs: [...jobs.values()].map((job) => ({
            jobId: job.jobId,
            status: job.status,
            holdsRemotionSlot: Boolean(job.holdsRemotionSlot),
        })),
    };
    for (const job of jobs.values()) {
        const status = String(job.status || '').toLowerCase();
        if (job.holdsRemotionSlot || status === 'rendering' || status === 'preparing') {
            job.holdsRemotionSlot = false;
            if (status === 'rendering' || status === 'preparing') {
                job.status = 'failed';
                job.error = 'Force-released Remotion slot (desk admin).';
                job.updatedAt = nowIso();
                appendLog(job, job.error);
                notifyStudioR5Done(job);
            }
        }
    }
    remotionRenderWaiters.length = 0;
    activeRemotionRenders = 0;
    const after = reconcileRemotionSlots('force-release');
    res.json({
        ok: true,
        before,
        after,
        remotionActiveRenders: activeRemotionRenders,
        remotionInFlightJobs: after.inFlight,
        remotionQueuedRenders: remotionRenderWaiters.length,
    });
});

// Desk / heal: abandon a stuck preparing job (e.g. vibe-cut re-downloading one Drive
// master 28×) so R4 can requeue after a remotion deploy. Does not kill an active
// Remotion child — use only while status is preparing/queued.
app.post('/cancel/:jobId', (req, res) => {
    const job = jobs.get(req.params.jobId);
    if (!job) {
        res.status(404).json({ ok: false, found: false, error: 'Job not found.' });
        return;
    }
    const status = String(job.status || '').toLowerCase();
    if (status !== 'preparing' && status !== 'queued' && status !== 'accepted') {
        res.status(409).json({
            ok: false,
            found: true,
            jobId: job.jobId,
            status: job.status,
            error: `Refusing cancel while job status is ${job.status}.`,
        });
        return;
    }
    job.status = 'failed';
    job.error = 'Cancelled while preparing (desk remotion cancel).';
    job.updatedAt = nowIso();
    appendLog(job, job.error);
    notifyStudioR5Done(job);
    res.json({
        ok: true,
        found: true,
        jobId: job.jobId,
        status: job.status,
        cancelled: true,
    });
});

app.post('/render', renderRateLimiter, parseJson, async (req, res) => {
    // Acquire synchronously before the first await. Keep the operation counted
    // through actual background completion, even if status is cancelled/failed.
    const releaseAdmission=admissionFence.admit();
    if(!releaseAdmission)return res.status(503).set('Retry-After','30').json({accepted:false,error:'Renderer admission temporarily fenced.'});
    let handedOff=false;
    let releaseExecution=()=>{};
    try {
    await ensureDirectories();

    const body = req.body || {};
    const managed = body.artifactLifecycle === 1;
    const claim=req.headers['x-studio-render-claim'];
    const expectedJob=req.headers['x-studio-expected-job'];
    let recoveryReceipt=null;
    if(expectedJob!==undefined&&claim===undefined)return res.status(403).json({accepted:false,error:'render_claim_authorization_unavailable'});
    if(claim!==undefined){
        // This extension is for the host-local authenticated Runner only.
        // Never expose existing admission credentials to public clients.
        if(!managed || typeof claim!=='string' || !SELECTED_PHOTO_CLAIM.test(claim)
            || !authorizeDrain(req.headers.authorization, process.env.REMOTION_ADMISSION_TOKEN)
            || !isLocalRendererRequest(req))
            return res.status(403).json({accepted:false,error:'render_claim_authorization_unavailable'});
        try{
            const receipt=renderAdmissionLedger.read(claim);
            if(expectedJob!==undefined&&(!receipt||expectedJob!==receipt.jobId))
                return res.status(409).json({accepted:false,error:'render_recovery_expected_job_conflict'});
            if(receipt && !jobs.has(receipt.jobId))await keyedTerminal.restore(receipt.jobId);
            const prior=renderAdmissionLedger.replay(claim,body,jobs);
            if(prior){
                if(!prior.conflict){
                    prior.status=keyedTerminal.publicStatus(jobs.get(prior.jobId));
                    return res.status(200).json(prior);
                }
                if(prior.reason!=='render_claim_reconciliation_required'||!receipt||jobs.has(receipt.jobId))
                    return res.status(409).json(prior);
                // Only exact payload match with a missing in-memory job can
                // enter the durable, bounded pre-subprocess recovery fence.
                recoveryReceipt=receipt;
            }
        }catch{return res.status(409).json({accepted:false,error:'render_claim_reconciliation_required'});}
    }
    // Managed jobs never reuse a caller's job ID or physical output filename.
    const jobId = recoveryReceipt ? recoveryReceipt.jobId : managed ? makeJobId() + '-' + crypto.randomBytes(16).toString('hex') : (body.jobId || makeJobId());
    if (typeof jobId !== 'string' || !/^job-[A-Za-z0-9_-]+$/.test(jobId) || jobs.has(jobId)) {
        return res.status(409).json({ accepted: false, error: 'Invalid or already owned render job ID.' });
    }
    const compositionId = body.compositionId || 'TEST-REMOTION-V4';
    const baseUrl = claim!==undefined ? `http://127.0.0.1:${PORT}` : getBaseUrl(req);

    // Fail fast on clip-count mismatch before accepting — no Drive download needed.
    const expectedClipCount = Math.max(
        0,
        Math.round(toFiniteNumber(body.expectedClipCount, 0))
    );
    const receivedClipCount = Array.isArray(body.clips) ? body.clips.length : 0;
    if (expectedClipCount > 0 && receivedClipCount !== expectedClipCount) {
        return res.status(400).json({
            accepted: false,
            jobId,
            status: 'failed',
            error:
                `Render clip count mismatch before asset download: expected ` +
                `${expectedClipCount}, received ${receivedClipCount}.`,
        });
    }

    const filename = recoveryReceipt ? recoveryReceipt.filename : managed ? `managed-v1-${jobId}-${crypto.randomBytes(16).toString('hex')}.mp4` : sanitizeOutputFilename(body.filename || `${jobId}.mp4`);
    if (!managed && filename.toLowerCase().startsWith('managed-v1-')) {
        return res.status(409).json({ accepted: false, error: 'Reserved managed artifact namespace.' });
    }
    const renderUrl = `${baseUrl}/out/${filename}`;
    const statusUrl = `${baseUrl}/status/${jobId}`;

    const job = {
        jobId,
        compositionId,
        status: 'preparing',
        accepted: true,
        artifactLifecycle: managed ? 1 : 0,
        filename,
        renderUrl,
        statusUrl,
        createdAt: nowIso(),
        updatedAt: nowIso(),
        logs: [],
    };

    // Existing claim replays above return without consuming a new slot.
    // This is synchronous and precedes durable renderer receipt creation.
    const executionReservation=executionCapacity.reserve(jobId,{keyed:claim!==undefined});
    if(!executionReservation.ok)return res.status(503).set('Retry-After','30').json({accepted:false,error:'render_capacity_deferred'});
    releaseExecution=executionReservation.release;
    job.frameWorkers=executionReservation.frameWorkers;
    let executionReceipt=null,executionAttempt=null;
    if(claim!==undefined){
        try{
            const reservation=recoveryReceipt ? {created:true,receipt:recoveryReceipt} : renderAdmissionLedger.reserve(claim,body,job,{recoveryProtocol:1});
            if(!reservation.created){
                const prior=renderAdmissionLedger.replay(claim,body,jobs);
                if(prior&&!prior.conflict)prior.status=keyedTerminal.publicStatus(jobs.get(prior.jobId));
                return res.status(prior?.conflict||!prior?409:200).json(prior||{accepted:false,error:'render_claim_reconciliation_required'});
            }
            executionReceipt=reservation.receipt;
            const admitted=executionLedger.begin(executionReceipt);
            if(!admitted.ok)return res.status(409).json({accepted:false,error:admitted.reason});
            executionAttempt=admitted.attempt;
        }catch{return res.status(409).json({accepted:false,error:'render_claim_reconciliation_required'});}
    }
    if(claim!==undefined)keyedTerminal.begin(jobId,claim);
    jobs.set(jobId, job);
    appendLog(
        job,
        `Accepted job before Drive localize (clips=${receivedClipCount}, ` +
        `queue=${remotionRenderWaiters.length}, active=${activeRemotionRenders})`
    );

    // Return immediately so R4 / produce are not blocked on multi-GB Drive downloads.
    // Prepare + Remotion run continue in the background; clients poll statusUrl.
    res.json({
        accepted: true,
        jobId,
        status: job.status,
        statusUrl,
        renderUrl,
        ...(recoveryReceipt?{replayed:true,resumed:true}:{}),
    });

    setImmediate(() => {
        (async () => {
            try {
                const { filename: preparedName, props } = await buildRewrittenProps({
                    body,
                    jobId,
                    job,
                });
                const propsFilePath = await savePropsFile({
                    jobId,
                    props,
                });
                const outName = managed ? filename : (preparedName || filename);
                job.filename = outName;
                job.propsFile = toProjectRelative(propsFilePath);
                job.renderUrl = `${baseUrl}/out/${outName}`;
                job.props = props;
                job.updatedAt = nowIso();
                appendLog(job, 'Prepare complete; starting Remotion');

                // Before any private temp allocation or renderer subprocess,
                // durably close the pre-render restart window.
                if(executionReceipt)executionLedger.markRenderStart(executionReceipt,executionAttempt);
                if (managed && process.env.REMOTION_PRIVATE_RENDER_TEMP === '1') {
                    job.privateTemp = await createPrivateRenderTemp(PROJECT_DIR,jobId);
                }
                await runRemotionRender({
                    jobId,
                    compositionId,
                    filename: outName,
                    propsFilePath,
                });
            } catch (error) {
                const failedJob = jobs.get(jobId);
                if (failedJob && failedJob.status !== 'failed') {
                    failedJob.status = 'failed';
                    failedJob.error = error.message;
                    failedJob.updatedAt = nowIso();
                    appendLog(failedJob, `Prepare/render failed: ${error.message}`);
                    notifyStudioR5Done(failedJob);
                }
            }
        })().catch((error) => {
            const failedJob = jobs.get(jobId);
            if (failedJob) {
                failedJob.status = 'failed';
                failedJob.error = error.message;
                failedJob.updatedAt = nowIso();
            }
        }).finally(async()=>{
            let terminalSettled=false;
            // Record explicit memory failures before releasing the slot.
            // Do not classify unknown process exits as out-of-memory.
            if(job.status==='failed' && (job.terminalRecoveryClass==='memory_exhausted'||isMemoryFailure(job.error))){
                job.terminalRecoveryClass='memory_exhausted';
                renderCapacityObserver.memoryFailure();
                console.error('4403_RENDER_MEMORY_EXHAUSTED',JSON.stringify({jobId:job.jobId,at:nowIso(),admissionCooldownSeconds:600}));
            }
            try{
                if(await keyedTerminal.settle(job))notifyStudioR5Done(job);
                terminalSettled=true;
            }catch{
                // Preserve uncertain state and suppress terminal callback. The
                // claim remains fenced; never turn a journal failure into a
                // new render or fabricate a provider failure.
                appendLog(job,'Durable terminal receipt unverified; reconciliation required.');
            }finally{
                renderCapacityObserver.terminal(job.status, Date.now() - Date.parse(job.createdAt));
                releaseExecution();
                releaseAdmission();
                if(RESOURCE_CAPACITY_TRIAL && terminalSettled && ['completed','failed'].includes(job.status)){
                    job.capacityCallbackReady=true;
                    notifyStudioR5Done(job);
                }
            }
        });
    });
    handedOff=true;
    } finally {
        if(!handedOff){releaseExecution();releaseAdmission();}
    }
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`SM Pipeline V2 Remotion render server running on port ${PORT}`);
    console.log(`Health: http://127.0.0.1:${PORT}/health`);
    console.log(`Render: http://127.0.0.1:${PORT}/render`);
    console.log(`Cleanup: http://127.0.0.1:${PORT}/cleanup/<jobId>`);

    // Housekeeping after listen so Deploy-SMService / Cloudflare Tunnel see /health
    // immediately. A recursive job-assets sweep can run for minutes on this box.
    setImmediate(() => {
        ensureDirectories()
            .then(() => remotionCleanup.runStartupSweep())
            .then(() => {
                remotionCleanup.startStaleSweepTimer();
            })
            .catch((error) => {
                console.error(`Startup sweep failed: ${error.message}`);
                remotionCleanup.startStaleSweepTimer();
            });
    });
});
