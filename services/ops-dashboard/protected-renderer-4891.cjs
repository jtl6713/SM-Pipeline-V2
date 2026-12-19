'use strict';
// #4891: a fixed, constrained transport; arbitrary console commands retain 300s.
const TIMEOUT_MS = 540000; // below the existing 600s local renderer admission lease
const PROTOCOL = 'remotion-same-cap-4891-v1';
const PATHS = Object.freeze([
  'repair/scripts/issue2846-remotion-retry-cutover.ps1',
  'deploy/local-services/Deploy-SMService.ps1',
  'repair/scripts/issue2846-remotion-terminal-handoff.py',
  'deploy/local-services/RemotionDeploymentSafety.ps1',
]);
function buildCommand(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).sort().join(',') !== 'commit,confirm,hashes' ||
      body.confirm !== true || typeof body.commit !== 'string' ||
      body.commit.length !== 40 || !/^[a-f0-9]{40}$/.test(body.commit) || !Array.isArray(body.hashes) ||
      body.hashes.length !== PATHS.length ||
      !body.hashes.every(h => typeof h === 'string' && h.length === 64 && /^[a-f0-9]{64}$/.test(h))) {
    throw Error('invalid protected renderer request');
  }
  const pieces = ["$ErrorActionPreference='Stop';$env:REMOTION4891_OPERATION_STARTED_UTC=[DateTime]::UtcNow.ToString('o');"];
  PATHS.forEach((p, i) => {
    const v = '$p'+i, suffix=p.endsWith('.py') ? '.py' : '.ps1';
    pieces.push(v+"=Join-Path $env:TEMP ('2846-cutover-"+i+"-'+[guid]::NewGuid()+'"+suffix+"');");
    pieces.push("Invoke-WebRequest -Uri 'https://raw.githubusercontent.com/jtl6713/SM-Pipeline-V2/"+body.commit+"/"+p+"' -UseBasicParsing -OutFile "+v+" -TimeoutSec 55;");
    pieces.push("if((Get-FileHash -LiteralPath "+v+" -Algorithm SHA256).Hash.ToLowerInvariant() -ne '"+body.hashes[i]+"'){throw 'source_hash_mismatch'};");
  });
  pieces.push("try{& $p0 -Commit '"+body.commit+"' -DeployScript $p1 -HandoffScript $p2 -DeploymentSafetyScript $p3 -SameCapThreeRelease}finally{Remove-Item -LiteralPath $p0,$p1,$p2,$p3 -Force -ErrorAction SilentlyContinue}");
  return pieces.join('');
}
module.exports={TIMEOUT_MS,PROTOCOL,PATHS,buildCommand};
