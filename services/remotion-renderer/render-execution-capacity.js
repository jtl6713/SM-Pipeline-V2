'use strict';
// Host execution reservation, not a queue or canonical claim. Synchronous
// reservation before any accepted job/localization; release only its owner.
function createRenderExecutionCapacity({enabled, configuredCap, observe}) {
    const reserved = new Map();
    const cap = Number.isSafeInteger(configuredCap) && configuredCap >= 1 && configuredCap <= 3 ? configuredCap : 0;
    function snapshot() {
        const metrics = observe({configuredCap:cap, occupied:reserved.size});
        const recommendation = metrics?.recommendation;
        const valid = cap > 0 && Number.isSafeInteger(recommendation?.available)
            && recommendation.available >= 0 && recommendation.occupied === reserved.size;
        const available = valid ? Math.min(Math.max(0,cap-reserved.size),recommendation.available) : 0;
        return {version:1, enabled:enabled === true, configured:cap,
            reserved:reserved.size, available,
            reason:valid ? recommendation.reason : 'capacity_unverified'};
    }
    function reserve(jobId) {
        if (enabled !== true) return {ok:true, release:()=>{}, frameWorkers:null};
        if (typeof jobId !== 'string' || !jobId || reserved.has(jobId)) return {ok:false,reason:'duplicate_execution'};
        const status=snapshot();
        if (status.available < 1) return {ok:false,reason:status.reason};
        const metrics=observe({configuredCap:cap,occupied:reserved.size});
        // Divide against the full configured ceiling, not currently idle slots.
        // A later job cannot inherit an already-running job's frame budget.
        const cpus=metrics?.sample?.logicalCpu;
        if (!Number.isSafeInteger(cpus)||cpus<2) return {ok:false,reason:'capacity_unverified'};
        const frameWorkers=Math.max(1,Math.min(4,Math.floor((cpus-1)/cap)));
        const owner=Symbol(jobId);
        reserved.set(jobId,owner);
        return {ok:true,frameWorkers,release:()=>{
            if(reserved.get(jobId)===owner)reserved.delete(jobId);
        }};
    }
    return {snapshot,reserve};
}
module.exports={createRenderExecutionCapacity};
