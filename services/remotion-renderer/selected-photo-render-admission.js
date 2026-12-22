'use strict';
// Durable acceptance receipts, not a second job queue. No payload/media,
// credentials, or arbitrary paths are persisted. Unknown interrupted jobs
// remain fenced until canonical/provider reconciliation proves their outcome.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
// Random v4 and deterministic v5 canonical claim identities share the same
// authenticated, payload-bound durable ledger. No other UUID versions/variants.
const CLAIM = /^[0-9a-f]{8}-[0-9a-f]{4}-[45][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const JOB = /^job-\d{14}-[a-f0-9]{8}-[a-f0-9]{32}$/;
const FILE = /^managed-v1-job-\d{14}-[a-f0-9]{8}-[a-f0-9]{32}-[a-f0-9]{32}\.mp4$/;
const equalPath = (a,b) => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;

function canonical(value) {
    if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
    if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(k => JSON.stringify(k)+':'+canonical(value[k])).join(',') + '}';
    return JSON.stringify(value);
}
function digest(body) {
    return crypto.createHash('sha256').update(canonical(body)).digest('hex');
}
function createAdmissionLedger(root) {
    const dir = path.resolve(root,'selected-photo-render-admission-v1');
    const prefix = dir + path.sep;
    function filename(claim) {
        if (typeof claim !== 'string' || claim.length !== 36 || !CLAIM.test(claim)) throw Error('invalid_render_claim');
        fs.mkdirSync(dir,{recursive:true,mode:0o700});
        const stat=fs.lstatSync(dir);
        if (!stat.isDirectory() || stat.isSymbolicLink() || !equalPath(fs.realpathSync(dir),path.resolve(dir))) throw Error('render_claim_directory_unverified');
        // A caller supplies an identity, never a filename. The digest has
        // a fixed hex alphabet and cannot contain path separators or ADS.
        const name=crypto.createHash('sha256').update(claim,'utf8').digest('hex')+'.json';
        const file=path.resolve(dir,name);
        if (!file.startsWith(prefix) || path.dirname(file)!==dir) throw Error('render_claim_path_unverified');
        return file;
    }
    function read(claim) {
        const file=filename(claim);
        if (!file.startsWith(prefix)) throw Error('render_claim_path_unverified');
        let stat;
        try { stat=fs.lstatSync(file); } catch(e) { if(e.code==='ENOENT') return null; throw e; }
        if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink!==1 || stat.size<1 || stat.size>4096 || !equalPath(fs.realpathSync(file),path.resolve(file))) throw Error('render_claim_receipt_unverified');
        const receipt=JSON.parse(fs.readFileSync(file,'utf8'));
        if(receipt.schema!==1 || (receipt.recoveryProtocol!==undefined&&receipt.recoveryProtocol!==1) || receipt.claim!==claim || !/^[a-f0-9]{64}$/.test(receipt.digest||'')
            || !JOB.test(receipt.jobId||'') || !FILE.test(receipt.filename||'')
            || !receipt.filename.startsWith('managed-v1-'+receipt.jobId+'-')) throw Error('render_claim_receipt_invalid');
        return receipt;
    }
    function reserve(claim,body,job,{recoveryProtocol}={}) {
        const hash=digest(body);
        if(!JOB.test(job.jobId)||!FILE.test(job.filename)||!job.filename.startsWith('managed-v1-'+job.jobId+'-')) throw Error('invalid_managed_render_receipt');
        const receipt={schema:1,claim,digest:hash,jobId:job.jobId,filename:job.filename,...(recoveryProtocol===1?{recoveryProtocol:1}:{})};
        const file=filename(claim);
        if (!file.startsWith(prefix)) throw Error('render_claim_path_unverified');
        let fd;
        try {
            fd=fs.openSync(file,'wx',0o600);
            fs.writeFileSync(fd,JSON.stringify(receipt));
            fs.fsyncSync(fd);
        } catch(e) {
            if(e.code==='EEXIST') return {created:false,receipt:read(claim)};
            // A partial receipt is deliberately retained; never infer absence.
            throw e;
        } finally { if(fd!==undefined) fs.closeSync(fd); }
        return {created:true,receipt};
    }
    function replay(claim,body,jobs) {
        const receipt=read(claim);
        if(!receipt) return null;
        if(receipt.digest!==digest(body)) return {conflict:true,reason:'render_claim_payload_changed'};
        const job=jobs.get(receipt.jobId);
        if(!job || job.filename!==receipt.filename || job.artifactLifecycle!==1)
            return {conflict:true,reason:'render_claim_reconciliation_required'};
        return {accepted:true,jobId:job.jobId,status:job.status,statusUrl:job.statusUrl,renderUrl:job.renderUrl,replayed:true};
    }
    return {read,reserve,replay};
}
module.exports={CLAIM,createAdmissionLedger};
