"""Bounded Echo Park normalized audio source proof and content-addressed existing CDN staging.
No database access, renderer submission, Drive permission change, approval, schedule or publication.
"""
import argparse,hashlib,json,os,re,sys
from pathlib import Path
from urllib.parse import urlsplit,urlunsplit
AUDIO=json.loads(r'''{"original_asset_record":"recGi7dAEYQpjJE1Y","original_asset_id":"23b539bd-bd05-4a5d-a58e-e6998d8fbe01","original_drive_id":"1C1TXynRXZHvVro0YiA6pazh9ceMMUBZI","original_sha256":"6f7ec975072e0f7e8ab0b1714b831fa045a9f62f2f7c6802509eff691b66697c","derivative_drive_id":"1yQbvLadgO-GzaQHLekA1lmTN24ZzSQrE","derivative_sha256":"d3937d08d9745651cf51a48d7ddd87a05cbc366d31bae7485babd5ad61062bbe","derivative_bytes":5189215,"duration_seconds":216.189388,"gain_db":12,"source_lufs":-11.8,"source_peak_db":-2.16,"rights":"Owned","publishing_authorized":false}''')
TARGETS=json.loads(r'''[{"number":10794,"job":"job-20261222164337-ae059995-9df30b628769a8f89ad5a3ea00435f03","revision":"294ac7ed-0323-49bf-9c83-eda5db5d0794"},{"number":10806,"job":"job-20261222164507-85b76f9a-79a13930d284e57a0c52658b7f002180","revision":"e241b487-e420-4f90-9e29-7b54adcf0806"},{"number":10807,"job":"job-20261222164628-0709d0b1-4a174ddb715610efe545942cb15cad45","revision":"91da1ed2-2e27-45e9-9c97-52f497370807"},{"number":10808,"job":"job-20261222164803-38eddb8d-59544072a5ff6781d3649876be2e5886","revision":"bdb3f1b9-db23-47be-9a32-431c52200808"}]''')
KEY='studio/previews/item4/recDcsvN9hM2YGrF2/RECOVERY-4874-AUDIO-'+AUDIO['derivative_sha256']+'.mp3'
URL='https://media.chicagoshining.com/'+KEY
def require(ok,reason):
    if not ok:raise RuntimeError(reason)
def fixture():
    assert len(TARGETS)==4 and len({x['job'] for x in TARGETS})==4 and KEY.endswith(AUDIO['derivative_sha256']+'.mp3')
    assert 0<AUDIO['derivative_bytes']<6*1024*1024
    print('ECHO_AUDIO_STAGE_FIXTURE_PASS')
def main():
    import requests
    from dotenv import load_dotenv
    base=Path.cwd()/'Services'/'pipeline-runner'/'service';load_dotenv(base/'.env',override=False);sys.path.insert(0,str(base))
    if not os.environ.get('PORT','').strip():os.environ['PORT']='3350'
    from studio_produce import workload_governor as g
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    def safe():require(g.enabled() and not g.recovery_read_only_active() and not g.circuit_open(),'governor_unavailable')
    safe()
    meter={'db_calls':0,'renderer_posts':0,'drive_permission_changes':0,'drive_authenticated_reads':0,'drive_public_probes':0,'storage_heads':0,'cdn_gets':0,'storage_puts':0,'local_status_reads':0,'approval_actions':0,'schedule_actions':0,'provider_writes':0}
    statuses=[]
    for x in TARGETS:
        with requests.get('http://127.0.0.1:3333/status/'+x['job'],timeout=15,allow_redirects=False) as res:
            require(res.status_code==200,'renderer_status_unavailable')
            d=res.json();d=d.get('data') if isinstance(d.get('data'),dict) else d
            require(d.get('jobId')==x['job'],'renderer_identity')
            meter['local_status_reads']+=1
            status=str(d.get('status','')).lower();require(status in ('failed','error','cancelled','completed','complete','done','rendered','rendering','queued','pending','processing'),'renderer_status_unknown')
            # Only fixed machine diagnostics, never raw logs or source URLs.
            message=str(d.get('error') or d.get('errorMessage') or d.get('reason') or '')
            hints=[k for k,p in [('access_denied',r'403|401|access.denied|forbidden|permission|sign.in'),('audio',r'audio|mp3|music'),('download',r'download|fetch|http'),('exit_code',r'exit.code|unclassified_exit')] if re.search(p,message,re.I)]
            statuses.append({'output_number':x['number'],'job_id':x['job'],'status':status,'has_render_url':bool(d.get('renderUrl')),'hints':hints})
    print('ECHO_AUDIO_STAGE_STATUS='+json.dumps(statuses,separators=(',',':')),flush=True)
    with g.resource_slot('recovery_media_stage',key='issue4874-echo-normalized-audio',limit=1,wait_seconds=30):
        safe()
        # Observe anonymous renderer-style link access; don't grant permissions.
        bprobes=[]
        for label,id in [('original',AUDIO['original_drive_id']),('derivative',AUDIO['derivative_drive_id'])]:
            try:
                with requests.get('https://drive.google.com/uc',params={'export':'download','id':id},headers={'Range':'bytes=0-1023'},stream=True,timeout=(5,20)) as res:
                    meter['drive_public_probes']+=1
                    peek=next(res.iter_content(1024),b'')
                    ctype=res.headers.get('Content-Type','').lower().split(';')[0]
                    bprobes.append({'source':label,'http':res.status_code,'content_type':ctype if re.fullmatch(r'[a-z0-9.+-]+/[a-z0-9.+-]+',ctype) else 'unknown','audio_bytes':peek[:3]==b'ID3' or (len(peek)>1 and peek[0]==255 and peek[1]&224==224)})
            except requests.RequestException:
                bprobes.append({'source':label,'http':0,'content_type':'unverified','audio_bytes':False})
        print('ECHO_AUDIO_STAGE_LINK_PROBE='+json.dumps(bprobes,separators=(',',':')),flush=True)
        drive=GoogleDriveClient();b,_=drive.download_file(AUDIO['derivative_drive_id'],timeout=90);meter['drive_authenticated_reads']+=1
        require(len(b)==AUDIO['derivative_bytes'] and hashlib.sha256(b).hexdigest()==AUDIO['derivative_sha256'],'normalized_drive_digest_changed')
        up=R2UploadClient();key=up.preview_key('recDcsvN9hM2YGrF2','RECOVERY-4874-AUDIO-'+AUDIO['derivative_sha256'],'.mp3')
        require(key==KEY and up.preview_url(key)==URL,'storage_authority')
        origin=urlsplit(up._upload_url());require(origin.scheme=='https' and origin.hostname and not origin.username and not origin.password,'storage_authority')
        endpoint=urlunsplit((origin.scheme,origin.netloc,'/lifecycle/object','',''))
        def head():
            safe()
            with requests.get(endpoint,params={'key':key},headers=up._headers(),timeout=(5,20),allow_redirects=False) as res:
                meter['storage_heads']+=1;body=res.json()
                if res.status_code==404 and body.get('ok') is False and body.get('error')=='Not found' and body.get('key')==key:return False
                require(res.status_code==200 and body.get('ok') is True and body.get('object',{}).get('key')==key and body['object'].get('size')==len(b),'storage_existing_conflict')
                return True
        existed=head()
        if not existed:
            safe();result=up.put_object(key,b,'audio/mpeg');meter['storage_puts']+=1;require(result.get('ok') is True,'storage_write_unconfirmed')
        require(head(),'storage_head_unconfirmed')
        with requests.get(URL,headers={'Cache-Control':'no-cache','Accept-Encoding':'identity'},stream=True,timeout=(5,45),allow_redirects=False) as res:
            meter['cdn_gets']+=1;require(res.status_code==200,'cdn_unavailable')
            h=hashlib.sha256();length=0
            for chunk in res.iter_content(65536):
                length+=len(chunk);require(length<=len(b),'cdn_length_changed');h.update(chunk)
            require(length==len(b) and h.hexdigest()==AUDIO['derivative_sha256'],'cdn_digest_changed')
        print('ECHO_AUDIO_STAGE_PROOF='+json.dumps({'statuses':statuses,'public_drive_probes':bprobes,'key':key,'url':URL,'sha256':AUDIO['derivative_sha256'],'bytes':len(b),'reused':existed,'metrics':meter,'publishing_authorized':False},separators=(',',':')),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();fixture()
    if not a.self_test:
        try:main()
        except Exception as e:
            reason=str(e) if isinstance(e,RuntimeError) and re.fullmatch(r'[a-z0-9_]+',str(e)) else type(e).__name__
            print('ECHO_AUDIO_STAGE_BLOCKED='+json.dumps({'reason':reason,'no_replay':True}),flush=True);sys.exit(1)
