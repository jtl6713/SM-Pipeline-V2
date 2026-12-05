'use strict';
// #3498: admission fencing is not restart authorization. Legacy or unresolved
// consumers and durable final-output readback must be checked separately.
const crypto = require('node:crypto');
const {performance} = require('node:perf_hooks');
function createAdmissionFence({now=()=>performance.now(), ttlMs=600000}={}) {
    if (!Number.isSafeInteger(ttlMs)||ttlMs<1||ttlMs>600000) throw Error('invalid ttl');
    let lease=null, active=0;
    const refresh=()=>{if(lease && now()>=lease.deadline) lease=null;};
    const validOwner=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
    function snapshot(){
        refresh();
        return {version:1,admissionClosed:lease!==null,activeAcceptedOperations:active,
            remainingMs:lease?Math.max(0,Math.floor(lease.deadline-now())):0,
            admittedOperationsDrained:lease!==null&&active===0,restartAuthorized:false};
    }
    function begin(owner){
        refresh();
        if(!validOwner(owner)||lease) return false;
        lease={owner,deadline:now()+ttlMs};
        return true;
    }
    function end(owner){
        refresh();
        if(!lease||lease.owner!==owner)return false;
        lease=null;return true;
    }
    function admit(){
        refresh();
        if(lease)return null;
        active++;
        let released=false;
        return ()=>{if(!released){released=true;active--;}};
    }
    return {snapshot,begin,end,admit};
}
function authorized(header,secret){
    if(typeof header!=='string'||typeof secret!=='string'||secret.length<32||secret.length>512)return false;
    const supplied=Buffer.from(header), expected=Buffer.from('Bearer '+secret);
    return supplied.length===expected.length&&crypto.timingSafeEqual(supplied,expected);
}
module.exports={createAdmissionFence,authorized};
