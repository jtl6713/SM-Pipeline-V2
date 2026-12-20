'use strict';
// #4403: observational, host-local capacity measurements. No admission authority.
const os = require('node:os');
const fs = require('node:fs/promises');
const { performance } = require('node:perf_hooks');
const GiB = 1024 ** 3;
const nonnegative = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;
function cpuTotals(cpus) {
    return cpus.reduce((acc, cpu) => {
        for (const [key, value] of Object.entries(cpu.times)) {
            acc.total += value;
            if (key === 'idle') acc.idle += value;
        }
        return acc;
    }, {total: 0, idle: 0});
}
function cpuBusy(previous, current) {
    if (!previous || !current) return null;
    const total = current.total - previous.total;
    const idle = current.idle - previous.idle;
    return total > 0 && idle >= 0 && idle <= total ? 1 - idle / total : null;
}
function estimateCapacity(sample, {
    configuredCap = 1, occupied = 0, fenced = false, now = performance.now(),
    maxAgeMs = 15000, cpuCeiling = 0.8, reserveMemory = 4 * GiB,
    memoryPerJob = 2 * GiB, reserveDisk = 20 * GiB, diskPerJob = 5 * GiB,
} = {}) {
    const cap = Number.isInteger(configuredCap) ? Math.max(0, Math.min(3, configuredCap)) : 0;
    const reservations = Number.isInteger(occupied) && occupied >= 0 ? occupied : null;
    const valid = sample && nonnegative(sample.sampledAt) && now >= sample.sampledAt
        && now - sample.sampledAt <= maxAgeMs
        && Number.isInteger(sample.logicalCpu) && sample.logicalCpu > 0
        && nonnegative(sample.cpuBusy) && sample.cpuBusy <= 1
        && nonnegative(sample.freeMemory) && nonnegative(sample.freeDisk)
        && reservations !== null;
    const blocked = reason => ({configuredCap: cap, occupied: reservations,
        effectiveCap: reservations, available: 0, reason, frameWorkers: null});
    if (fenced) return blocked('admission_fenced');
    if (!valid) return blocked('telemetry_unavailable_or_stale');
    if (sample.cpuBusy >= cpuCeiling) return blocked('cpu_pressure');
    const cpuSlots = Math.max(0, Math.floor(sample.logicalCpu / 2) - reservations);
    // Accepted preparations can consume their memory/disk after the last
    // sample. Conservatively budget every outstanding reservation against
    // that same sample; never grant multiple jobs the same observed headroom.
    // RAM gates only parallel work. Apply the floor before subtracting
    // reservations so a preparing job also consumes the first slot.
    const memoryCap = Math.max(1, Math.floor((sample.freeMemory - reserveMemory) / memoryPerJob));
    const memorySlots = Math.max(0, memoryCap - reservations);
    const diskSlots = Math.max(0, Math.floor((sample.freeDisk - reserveDisk) / diskPerJob) - reservations);
    const available = Math.max(0, Math.min(cap - reservations, cpuSlots, memorySlots, diskSlots));
    const reason = available > 0 ? 'capacity_available' :
        reservations >= cap ? 'configured_capacity' :
        memorySlots === 0 ? 'memory_pressure' : diskSlots === 0 ? 'disk_pressure' : 'cpu_budget';
    const effectiveCap = reservations + available;
    return {configuredCap: cap, occupied: reservations, effectiveCap, available, reason,
        frameWorkers: Math.max(1, Math.floor(Math.max(1, sample.logicalCpu - 1) / Math.max(1, effectiveCap)))};
}
function createResourceMonitor(projectDir, {host = os, statfs = fs.statfs, now = () => performance.now()} = {}) {
    let latest = null, previous = null, pending = false;
    let completed = 0, failed = 0, memoryFailures = 0, lastMemoryFailureAt = null, memoryCooldownUntil = 0;
    const recent = [];
    async function sample() {
        if (pending) return;
        pending = true;
        try {
            const sampledAt = now();
            const cpus = host.cpus();
            const totals = cpuTotals(cpus);
            const busy = cpuBusy(previous, totals);
            previous = totals;
            const disk = await statfs(projectDir);
            const freeDisk = Number(disk.bavail) * Number(disk.bsize);
            latest = {sampledAt, sampledAtUtc: new Date().toISOString(),
                logicalCpu: typeof host.availableParallelism === 'function' ? host.availableParallelism() : cpus.length,
                cpuBusy: busy, totalMemory: host.totalmem(), freeMemory: host.freemem(),
                freeDisk, totalDisk: Number(disk.blocks) * Number(disk.bsize)};
        } catch {
            latest = null;
            previous = null;
        } finally { pending = false; }
    }
    function memoryFailure() {
        memoryFailures++;
        lastMemoryFailureAt = new Date().toISOString();
        memoryCooldownUntil = now() + 10*60*1000;
    }
    function memoryStatus() {
        return {failures:memoryFailures,lastFailureAt:lastMemoryFailureAt,cooldownActive:now()<memoryCooldownUntil};
    }
    function terminal(status, durationMs) {
        if (status === 'completed') completed++;
        else if (status === 'failed') failed++;
        else return;
        if (nonnegative(durationMs)) {
            recent.push({status, durationMs});
            if (recent.length > 100) recent.shift();
        }
    }
    function snapshot(options) {
        const recommendation=estimateCapacity(latest, {...options, now: now()});
        if(memoryStatus().cooldownActive && !options?.fenced) {
            recommendation.available=0;
            recommendation.effectiveCap=recommendation.occupied;
            recommendation.reason='memory_failure_cooldown';
            recommendation.frameWorkers=null;
        }
        return {sample: latest ? {...latest} : null,
            recommendation, memory:memoryStatus(),
            processLifetime: {completed, failed, recent: recent.map(x => ({...x}))}};
    }
    return {sample, terminal, snapshot, memoryFailure, memoryStatus};
}
module.exports = {cpuBusy, estimateCapacity, createResourceMonitor};
