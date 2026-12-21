#!/usr/bin/env bash
# Independent live Factory projection check. Signed media baseline was
# separately decoded in 48918297376. Never upload raw media or source URLs.
set -euo pipefail
test -n "$QA_BASE" && test -n "$QA_TOKEN"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p evidence-2593
curl --fail --silent --show-error --max-time 90 --max-filesize 30000000 -H "Authorization: Bearer $QA_TOKEN" -H 'Accept: application/json' "$QA_BASE/api/factory/desk" -o "$tmp/desk.json"
node - "$tmp/desk.json" <<'NODE' | tee evidence-2593/factory-readback.jsonl
const d=JSON.parse(require('node:fs').readFileSync(process.argv[2],'utf8'));
if(d.ok!==true||d.read_source!=='supabase')throw Error('Factory authority not verified');
const rows=Object.entries(d.lanes||{}).flatMap(([lane,cards])=>Array.isArray(cards)?cards.map(c=>({lane,c})):[]);
for(const [n,id,profile] of [[11032,'recXlCf1u9NOY5TRK','recT2rbKX3MF7cVFU'],[11035,'rec41qXdPgUTOF3p9','recpNlNn6U6eq0M9r'],[11036,'rec85K1JEs728lA8s','recpNlNn6U6eq0M9r']]){
 const matches=rows.filter(({c})=>Number(c.output_id)===n&&c.id===id), c=matches[0]?.c;
 const lifecycle=n===11032?c?.output_status==='Changes Requested'&&c?.review_status==='Changes Requested'&&c?.publish_status==='Not Ready'&&c?.auto_publish_enabled===false:
 c?.output_status==='Approved for Publishing'&&c?.review_status==='Approved'&&c?.do_not_publish===true;
 const result={output:n,matches:matches.length,lane:matches[0]?.lane||null,profile_verified:c?.profile_id===profile,can_preview:c?.can_preview===true,original_lifecycle_preserved:lifecycle,repair_only:c?.creative_qa_hold===true&&c?.review_package_ready===false&&c?.can_approve===false&&c?.can_retry===false&&c?.can_publish===false};
 console.log(JSON.stringify(result));
 if(matches.length!==1||result.lane!=='manual'||!result.profile_verified||!result.can_preview||!result.original_lifecycle_preserved||!result.repair_only)process.exitCode=1;
}
NODE
