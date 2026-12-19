'use strict';
// Issue #5217: the R5 render-done callback secret comes only from the
// renderer's runtime env. With no secret configured the renderer skips the
// callback; the scheduled R5 poll still collects the finished render.
const DEFAULT_R5_DONE_CALLBACK_URL = 'https://studio.chicagoshining.com/api/hooks/r5-done';

function buildR5DoneCallbackRequest(job, env = process.env) {
    const secret = String(env.STUDIO_R5_CALLBACK_SECRET || '').trim();
    if (!secret) return null;
    const url = String(env.STUDIO_R5_CALLBACK_URL || DEFAULT_R5_DONE_CALLBACK_URL).trim();
    return {
        url,
        init: {
            method: 'POST',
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

module.exports = { DEFAULT_R5_DONE_CALLBACK_URL, buildR5DoneCallbackRequest };
