"use strict";
// Retry only after the previous child has conclusively exited. A new job ID,
// source download, paid narration request or publication is never created here.
const RETRY_DELAYS_MS=Object.freeze([15000,45000]);
function isMemoryFailure(value){
  return /out of memory|heap limit|cannot allocate memory|\bENOMEM\b|not enough (?:memory|storage is available to process this command)|paging file is too small|STATUS_NO_MEMORY|0xc0000017/i.test(String(value||""));
}
function classifyRenderFailure({exitCode,diagnostic="",spawnError=false}={}){
  const message=String(diagnostic).replace(/\u001b\[[0-9;]*m/g,"");
  const result=(code,retryable,reason)=>({code,retryable,reason});
  if(isMemoryFailure(message)||exitCode===3221225495||exitCode===-1073741801)
    return result("resource_exhausted",false,"QA must reduce memory pressure before retrying.");
  if(spawnError||!Number.isInteger(exitCode))return result("process_not_verified",false,"Renderer process start or exit requires QA reconciliation.");
  if(/file (?:is )?too large|payload too large|request entity too large|exceeds? (?:the )?(?:maximum|size limit)|HTTP status code: 413|\bENOSPC\b|no space left on device/i.test(message))
    return result("asset_or_storage_limit",false,"Check source file size or available renderer disk space before retrying.");
  if(/unsupported (?:codec|format)|invalid (?:data|props|composition)|no composition found|corrupt(?:ed)? (?:image|media|file)|unexpected token|syntaxerror/i.test(message))
    return result("invalid_input",false,"QA must validate or repair the source or render configuration before retrying.");
  if(/HTTP status code: (?:401|403|404)|download failed (?:401|403|404)|ERR_BLOCKED_BY_ORB|Error loading image with src:|\bENOENT\b/i.test(message))
    return result("asset_unavailable",false,"QA must verify the exact owned media or access configuration before retrying.");
  if(/ECONNRESET|ETIMEDOUT|EAI_AGAIN|connection (?:reset|aborted)|timed out|timeout|HTTP status code: (?:429|500|502|503|504)|browser (?:closed|disconnected)|target closed/i.test(message))
    return result("transient",true,"Temporary renderer or network failure.");
  return result("unclassified_exit",true,"Unclassified renderer exit; bounded same-input retry.");
}
async function runRenderAttempts({attempt,canContinue=()=>true,onRetry=()=>{},sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))}){
  let attempts=0;
  for(;;){
    if(!canContinue())throw Error("Render cancelled before next attempt.");
    attempts++;
    try{return await attempt(attempts);}
    catch(error){
      const failure=error?.renderFailure;
      if(!failure?.retryable||attempts>RETRY_DELAYS_MS.length||!canContinue()){
        if(failure)error.message+=` (attempts=${attempts}; QA review required)`;
        throw error;
      }
      const delay=RETRY_DELAYS_MS[attempts-1];
      onRetry({attempts,delay,failure});
      await sleep(delay);
    }
  }
}
module.exports={classifyRenderFailure,runRenderAttempts,RETRY_DELAYS_MS,isMemoryFailure};
