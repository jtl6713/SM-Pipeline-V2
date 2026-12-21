'use strict';
// Issue #5217: the R5 render-done callback secret comes only from the
// renderer's runtime env, or from a .env file in the renderer's own runtime
// folder. With no secret configured the renderer skips the callback; the
// scheduled R5 poll still collects the finished render.
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_R5_DONE_CALLBACK_URL = 'https://studio.chicagoshining.com/api/hooks/r5-done';
const R5_CALLBACK_SECRET_KEY = 'STUDIO_R5_CALLBACK_SECRET';
const MAX_ENV_FILE_BYTES = 64 * 1024;

// Minimal KEY=VALUE reader: blank lines and # comments are skipped, an
// optional "export " prefix and one pair of matching quotes are removed.
function readEnvFileValue(file, key) {
    let text;
    try {
        const stat = fs.statSync(file);
        if (!stat.isFile() || stat.size > MAX_ENV_FILE_BYTES) return '';
        text = fs.readFileSync(file, 'utf8');
    } catch {
        return '';
    }
    let value = '';
    for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
        const line = raw.trim();
        if (!line || line.startsWith('#')) continue;
        const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
        if (!match || match[1] !== key) continue;
        let next = match[2].trim();
        if (next.length >= 2 && (next[0] === '"' || next[0] === "'") && next[next.length - 1] === next[0]) {
            next = next.slice(1, -1);
        }
        value = next.trim();
    }
    return value;
}

// Process env wins over the file. Returns where the secret came from, never
// the secret itself, so the caller can log the source safely.
function loadR5CallbackSecretFromEnvFile(runtimeDir, env = process.env) {
    if (String(env[R5_CALLBACK_SECRET_KEY] || '').trim()) return 'env';
    const value = readEnvFileValue(path.join(runtimeDir, '.env'), R5_CALLBACK_SECRET_KEY);
    if (!value) return 'unset';
    env[R5_CALLBACK_SECRET_KEY] = value;
    return 'file';
}

function buildR5DoneCallbackRequest(job, env = process.env) {
    const secret = String(env[R5_CALLBACK_SECRET_KEY] || '').trim();
    if (!secret) return null;
    const url = String(env.STUDIO_R5_CALLBACK_URL || DEFAULT_R5_DONE_CALLBACK_URL).trim();
    return {
        url,
        init: {
            method: 'POST',
            // #5217: never follow a redirect (e.g. a Cloudflare Access login
            // page); it would be logged as a successful callback.
            redirect: 'manual',
            headers: {
                Authorization: `Bearer ${secret}`,
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify({
                source: 'remotion-render-server',
                jobId: job.jobId,
                status: job.status,
                renderUrl: job.renderUrl || null,
                completedAt: job.completedAt || null,
                error: job.error || null,
            }),
        },
    };
}

// Log line for the callback response. Only a 2xx from Studio is delivered;
// a redirect (manual 3xx or opaque redirect) means the request never reached
// the Worker. Never includes headers, the Location target or the secret.
function describeR5CallbackResponse(response) {
    const status = Number(response?.status) || 0;
    if (response?.type === 'opaqueredirect' || (status >= 300 && status < 400)) {
        return `Studio R5 ping redirected (HTTP ${status}); not delivered, the scheduled R5 poll will collect this render`;
    }
    if (status >= 200 && status < 300) return `Studio R5 ping HTTP ${status}`;
    return `Studio R5 ping rejected (HTTP ${status}); the scheduled R5 poll will collect this render`;
}

module.exports = {
    DEFAULT_R5_DONE_CALLBACK_URL,
    buildR5DoneCallbackRequest,
    describeR5CallbackResponse,
    loadR5CallbackSecretFromEnvFile,
};
