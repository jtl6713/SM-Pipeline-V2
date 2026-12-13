"""Read only: exact LA Broadway Facebook Reel renderer terminal evidence."""
import json
import re
import urllib.request
import urllib.error

JOB = 'job-20261213090012-ea007a11-29d260189ac5e3eddf532d993649f12e'
CLAIM = '0ac785c4-360d-4bc7-970e-67b15d47e96a'
URL = 'http://127.0.0.1:3333/status/' + JOB
CODES = ('resource_exhausted', 'process_not_verified', 'asset_or_storage_limit',
         'invalid_input', 'asset_unavailable', 'transient', 'unclassified_exit')
RECOVERY = ('memory_exhausted', 'transient_child_exit_retry_exhausted')

def report(p):
    if p.get('jobId') != JOB or p.get('status') != 'failed':
        raise RuntimeError('exact failed renderer identity not verified')
    error = str(p.get('error') or '')
    logs = p.get('logs') if isinstance(p.get('logs'), list) else []
    observed = re.search(r'Remotion render failed with exit code (-?\d+) \[([a-z_]+)\]', error)
    code = observed.group(2) if observed and observed.group(2) in CODES else None
    retry = p.get('retryDisposition')
    terminal = p.get('terminalRecoveryClass')
    # Do not emit raw logs, paths, URLs, credentials or creative inputs into a public repository.
    text = '\n'.join(str(x) for x in logs[-80:]) + '\n' + error
    signatures = {
        'memory': r'out of memory|heap limit|cannot allocate memory|\bENOMEM\b|paging file is too small|0xc0000017',
        'source_access': r'HTTP status code: (?:401|403|404)|download failed (?:401|403|404)|ERR_BLOCKED_BY_ORB|Error loading image with src:|\bENOENT\b',
        'invalid_input': r'unsupported (?:codec|format)|invalid (?:data|props|composition)|no composition found|corrupt(?:ed)? (?:image|media|file)|unexpected token|syntaxerror',
        'storage': r'file (?:is )?too large|payload too large|\bENOSPC\b|no space left on device|HTTP status code: 413',
        'transient': r'ECONNRESET|ETIMEDOUT|EAI_AGAIN|connection (?:reset|aborted)|timed out|timeout|HTTP status code: (?:429|500|502|503|504)|browser (?:closed|disconnected)|target closed',
        'cancelled': r'force.released|render cancelled|operator cancellation',
    }
    # The first observation confirmed a transient signature in thirteen logs
    # but no child attempt. Bind the precise terminal error and last prepare
    # stage without disclosing source URLs, filenames or raw log strings.
    stage_patterns = (
        ('clip_download', r'^Downloading (?:video |photo |image )?clip '),
        ('music_download', r'^Downloading music from '),
        ('music_complete', r'^Downloaded music to '),
        ('voiceover_download', r'^Downloading voiceover from '),
        ('voiceover_complete', r'^Downloaded voiceover to '),
        ('watermark_download', r'^Downloading watermark from '),
        ('watermark_complete', r'^Downloaded watermark to '),
        ('prepare_complete', r'^Prepare complete; starting Remotion'),
        ('terminal_failure', r'^Prepare/render failed: '),
    )
    stages = [name for line in logs for name,pattern in stage_patterns
              if re.search(pattern,str(line),re.I)]
    errors = (
        ('download_timed_out', r'^Download timed out:'),
        ('download_http_error', r'^Download failed \d{3}:'),
        ('connection_reset', r'\bECONNRESET\b|socket hang up|connection reset'),
        ('connection_timeout', r'\b(?:ETIMEDOUT|ESOCKETTIMEDOUT|UND_ERR_CONNECT_TIMEOUT)\b|connect timed out|connection timed out'),
        ('dns_retry', r'\bEAI_AGAIN\b'),
        ('other_timeout', r'\b(?:timed out|timeout)\b'),
    )
    exact_error = next((name for name,pattern in errors if re.search(pattern,error,re.I)),None)
    http = re.search(r'^Download failed (\d{3}):',error)
    from urllib.parse import urlsplit
    match = re.search(r'https?://[^\s]+',error)
    host = urlsplit(match.group(0)).hostname if match else None
    authority = ('private_runner' if host in ('127.0.0.1','localhost') else
                 'studio_media' if host=='media.chicagoshining.com' else
                 'google_drive' if host in ('drive.google.com','drive.usercontent.google.com','docs.google.com') else
                 'other' if host else None)
    return {'output': 11841, 'job_id': JOB, 'claim_id': CLAIM, 'state': 'failed',
            'error_class': code, 'retry_disposition': retry if retry in CODES else None,
            'terminal_recovery_class': terminal if terminal in RECOVERY else None,
            'exit_code': p.get('exitCode') if type(p.get('exitCode')) is int else None,
            'attempts': p.get('renderAttempts') if type(p.get('renderAttempts')) is int else None,
            'child_present': bool(p.get('childPid')), 'holds_slot': bool(p.get('holdsRemotionSlot')),
            'log_entries': len(logs), 'error_present': bool(error),
            'persisted_only': error == 'Persisted terminal render failure' and not logs,
            'observed_log_signatures': [k for k,v in signatures.items() if re.search(v,text,re.I)],
            'prepare_stages': stages, 'exact_error_kind': exact_error,
            'http_status': int(http.group(1)) if http else None, 'source_authority': authority,
            'props_file_present': bool(p.get('propsFile')),
            'terminal_error_in_log': any(str(x)=='Prepare/render failed: '+error for x in logs),
            'write_actions': 0, 'render_submissions': 0}

if __name__ == '__main__':
    req = urllib.request.Request(URL, headers={'Accept':'application/json','Cache-Control':'no-cache'})
    try:
        with urllib.request.urlopen(req,timeout=20) as resp:
            p=json.load(resp)
    except urllib.error.HTTPError as e:
        raise RuntimeError('exact renderer status HTTP '+str(e.code)) from None
    print('3094_LA_TERMINAL='+json.dumps(report(p),sort_keys=True),flush=True)
