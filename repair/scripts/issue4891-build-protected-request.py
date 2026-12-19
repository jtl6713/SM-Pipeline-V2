"""Build the one protected #4891 request without network or production access."""
import hashlib,json,os,re
from datetime import datetime
from pathlib import Path
from render.isolated_narration_scope_4891 import exact_request,source_identity,OUTPUTS,GROUPS,PROFILE,VOICE
operation,target=os.environ['OPERATION'],os.environ['TARGET']
confirmation=os.environ.get('LEASE_CONFIRMATION','')
manifest_sha=''
if operation in ('activate_lease','deactivate_lease'):
    assert target=='all-nine'
    assert confirmation==('ACTIVATE-EXACT-LA-NINE' if operation=='activate_lease' else 'DEACTIVATE-EXACT-LA-NINE')
    if operation=='activate_lease':
        # Only a reviewed exact manifest committed on protected main admits
        # activation. Staging still independently verifies installed owner
        # receipts and the current canonical source/intent CAS.
        manifest=Path('repair/evidence/issue4891-la-protected-source-receipts.json')
        body=manifest.read_bytes()
        assert len(body)<=48000
        evidence=json.loads(body)
        assert evidence['schema']=='studio.4891-protected-source-review.1' and evidence['status']=='owner_reviewed_source_evidence'
        assert evidence['profile_id']==PROFILE and evidence['voice_id']==VOICE and evidence['publishing_authorized'] is False
        assert re.fullmatch(r'[0-9]{1,20}',str(evidence['source_preflight_run_id']))
        rows=evidence['reviews']; assert len(rows)==9
        assert {str(x['output_number']) for x in rows}==set(OUTPUTS)
        for row in rows:
            exact=OUTPUTS[str(row['output_number'])]
            assert row['output_id']==exact['output_id'] and row['record_id']==exact['record_id']
            assert row['content_item_id']==exact['content_item_id'] and row['profile_id']==PROFILE
            assert row['intent']==GROUPS[exact['group']]
            assert datetime.fromisoformat(row['expected_updated_at'])==datetime.fromisoformat(exact['expected_updated_at'])
            for field in ('source_sha256','render_props_sha256','cover_sha256','watermark_sha256'):
                assert re.fullmatch(r'[a-f0-9]{64}',row[field])
            assert re.fullmatch(r'[A-Za-z0-9_-]{8,128}',row['review_receipt_id'])
        manifest_sha=hashlib.sha256(body).hexdigest()
else:
    assert not confirmation
    exact_request({'operation':operation,'target':int(target) if re.fullmatch(r'[0-9]{5}',target) else target})
source=source_identity('services/pipeline-runner')
assert re.fullmatch(r'[a-f0-9]{64}',source or '')
sha=os.environ['GITHUB_SHA'];assert re.fullmatch(r'[a-f0-9]{40}',sha)
run_id=os.environ['GITHUB_RUN_ID'];assert re.fullmatch(r'[0-9]{1,20}',run_id)
path=Path('repair/scripts/issue4891-exact-protected-render.py')
expected=hashlib.sha256(path.read_bytes()).hexdigest()
url=f'https://raw.githubusercontent.com/jtl6713/SM-Pipeline-V2/{sha}/{path.as_posix()}'
command=("$ErrorActionPreference='Stop';"
  "$tmp=Join-Path $env:TEMP ('issue4891-'+[guid]::NewGuid().ToString('N')+'.py');"
  f"Invoke-WebRequest -Uri '{url}' -OutFile $tmp -UseBasicParsing -TimeoutSec 55;"
  f"if((Get-FileHash $tmp -Algorithm SHA256).Hash.ToLowerInvariant() -ne '{expected}'){{throw 'exact_source_hash_mismatch'}};"
  f"try{{& python $tmp --operation '{operation}' --target '{target}' --source '{source}' --run-id '{run_id}'{f' --manifest-sha {manifest_sha}' if manifest_sha else ''};if($LASTEXITCODE -ne 0){{throw 'exact_operation_failed'}}}}finally{{Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue}}")
Path('/tmp/issue4891-request.json').write_text(json.dumps({'command':command,'confirm':True}))
