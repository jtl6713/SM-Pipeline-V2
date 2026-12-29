"""Exact owned-photo staging for ten retired originals. No publishing calls."""
import argparse,datetime as dt,hashlib,io,json,os,re,threading
from pathlib import Path
PROJECT='https://vkwvscgisqsbuwagdvtb.supabase.co'
IDS=[8277,9037,9051,9171,9318,9875,9908,9919,9934,10216]
SCOPE=[{"n":8277,"rev":"2026-12-29 05:54:49.352061+00","id":"64532f36-13d4-4df7-a835-e894153672b6","rid":"recIsQOyT3b139ySl"},{"n":9037,"rev":"2026-12-29 05:54:49.352061+00","id":"24769b1f-3b69-4b7b-add3-bb47f3f2f329","rid":"recRBQgb6cTewTJvv"},{"n":9051,"rev":"2026-12-29 05:54:49.352061+00","id":"529d99c8-9cd1-4878-b869-acb1cc261ed0","rid":"rectaRkYWdWj1DJou"},{"n":9171,"rev":"2026-12-29 05:54:49.352061+00","id":"87de61e3-f7cd-4226-966f-e8156b2fd4de","rid":"recGMGutkv25SbMbe"},{"n":9318,"rev":"2026-12-29 05:54:49.352061+00","id":"138f5fdf-2710-456c-817b-e1c81cbec418","rid":"rec6K2spC0fZEFpkX"},{"n":9875,"rev":"2026-12-29 05:54:49.352061+00","id":"be0ff358-5884-4b1f-8344-8270b5c0e5df","rid":"recDqAoP8BCeQfKKu"},{"n":9908,"rev":"2026-12-29 05:54:49.352061+00","id":"d472f083-1883-4568-8e07-539f920eccb8","rid":"recweABtPaHMMmovC"},{"n":9919,"rev":"2026-12-29 05:54:49.352061+00","id":"814cb1d2-ae81-432f-85df-b4909c29f862","rid":"rec6NLq5oW1m5h57u"},{"n":9934,"rev":"2026-12-29 05:54:49.352061+00","id":"97e63617-0b38-41bc-a01c-479192c1520d","rid":"recfwQHCbt0EvSLNY"},{"n":10216,"rev":"2026-12-29 05:54:49.352061+00","id":"a52b4a9d-954a-4e6f-a404-66ca3dfb51f3","rid":"recmocnmj0BrQv7p1"}]
PARENTS={"8277":"rechNK46opxxg0AoF","9037":"recfraTmhivy9gJhA","9051":"recJ4pFCfElkx6yBk","9171":"rec6v0tqTGlUxTcau","9318":"recvWXmza4SZ0RoGK","9875":"rec0Sz4YnfikBnS35","9908":"reczp6xE1Gk0Ghcxm","9919":"rec1QNRThPWKqwFh6","9934":"recONqBt6X1WAMlRH","10216":"recRj2lzkLv6cOK2i"}
PLAN=[[8277,"rechhpsu9v42Rk89p","recpNlNn6U6eq0M9r"],[8277,"reccqlSsdFW4k5rc3","recpNlNn6U6eq0M9r"],[8277,"recBOMT5QwhVc7OgU","recpNlNn6U6eq0M9r"],[8277,"recHi77HuixtLIYCs","recpNlNn6U6eq0M9r"],[9037,"recDqFW50Au6Junbt","recgtK8Z7eNADNtVy"],[9037,"recbE18CH9CjYhNL8","recgtK8Z7eNADNtVy"],[9037,"recf28QotzzuAKbbN","recgtK8Z7eNADNtVy"],[9037,"rec84zrD7HJyvOs7y","recgtK8Z7eNADNtVy"],[9037,"recnT4CqIbtYLwfiw","recgtK8Z7eNADNtVy"],[9051,"recT7gohwbhkJ8HsN","recgtK8Z7eNADNtVy"],[9051,"rec768KX9tuam3c0q","recgtK8Z7eNADNtVy"],[9051,"recPIObJ4A5itS8wN","recgtK8Z7eNADNtVy"],[9051,"receaa64lQT0odrSX","recgtK8Z7eNADNtVy"],[9051,"rec3mHP1LeF9HBMUf","recgtK8Z7eNADNtVy"],[9171,"rec9TbqZND6HpIGVn","recgtK8Z7eNADNtVy"],[9171,"rec6R8cq8bRQmGiZx","recgtK8Z7eNADNtVy"],[9171,"rec9khUF1tcEVqwaq","recgtK8Z7eNADNtVy"],[9318,"rece7Qjkv4nJsvFii","recgtK8Z7eNADNtVy"],[9318,"recciaNFFv2qmWvGz","recgtK8Z7eNADNtVy"],[9318,"recv4kDroNRBqbx50","recgtK8Z7eNADNtVy"],[9318,"rec1ljCVu3aasUBqf","recgtK8Z7eNADNtVy"],[9318,"recDSo6VFREnFlTOQ","recgtK8Z7eNADNtVy"],[9875,"recuhOc4ACldiX3m4","recgtK8Z7eNADNtVy"],[9875,"recTY1rzYykQWdcvC","recgtK8Z7eNADNtVy"],[9875,"recxYSsfCsqm3XauM","recgtK8Z7eNADNtVy"],[9875,"recKnodaL0AFCiyJk","recgtK8Z7eNADNtVy"],[9875,"recR34nILpKDepB4u","recgtK8Z7eNADNtVy"],[9908,"rec6tRaLkqRKFHKvA","recgtK8Z7eNADNtVy"],[9908,"recfaHMl8nIbFRt7U","recgtK8Z7eNADNtVy"],[9908,"recUSgVj3CNsyXl1e","recgtK8Z7eNADNtVy"],[9908,"recVUoKrTxa0nyigJ","recgtK8Z7eNADNtVy"],[9908,"rec9gfdOrVcb5gh5i","recgtK8Z7eNADNtVy"],[9919,"rec1KW8dPLqAScPb1","recgtK8Z7eNADNtVy"],[9919,"recFMKwDf7R4lKVpI","recgtK8Z7eNADNtVy"],[9919,"recIYWk3jEdgxj9Sv","recgtK8Z7eNADNtVy"],[9919,"rec6isdKhw6NKToYY","recgtK8Z7eNADNtVy"],[9919,"reczvj9tkZkFIMhLA","recgtK8Z7eNADNtVy"],[9934,"recKS9sFcZZiFkUd6","recgtK8Z7eNADNtVy"],[9934,"recWLeX5COlWz38cM","recgtK8Z7eNADNtVy"],[9934,"recwNbEuoQRNCBUXv","recgtK8Z7eNADNtVy"],[9934,"reckdavaLs3xu486Z","recgtK8Z7eNADNtVy"],[9934,"recROyyW6XLXPu7nW","recgtK8Z7eNADNtVy"],[10216,"recBombYsQCBkQ8PA","recF7UAn0LkMZZrWZ"],[10216,"reckAW4YxXN2JvbvQ","recF7UAn0LkMZZrWZ"],[10216,"recpTuLYvpxspzrG1","recF7UAn0LkMZZrWZ"],[10216,"recEI4CjXOYufSO4c","recF7UAn0LkMZZrWZ"],[10216,"recPUiF5kq2sbGVv1","recF7UAn0LkMZZrWZ"]]
LIMIT={'db_calls':2,'db_rows':60,'db_bytes':65536}
def need(x,m):
    if not x:raise RuntimeError(m)
def ts(s):return dt.datetime.fromisoformat(str(s).replace('Z','+00:00'))

def compact(o):return json.dumps(o,separators=(',',':'),ensure_ascii=True)

def governor_guard(governor):
    need(governor.enabled(),'governor_unavailable:disabled')
    need(not governor.recovery_read_only_active(),'governor_unavailable:recovery_read_only')
    need(not governor.circuit_open(),'governor_unavailable:circuit_open')

def test():
    need([x['n'] for x in SCOPE]==IDS and len(set(IDS))==10,'scope')
    need(len(PLAN)==len(set(x[1] for x in PLAN))<=50,'assets')
    need(all(2<=sum(x[0]==n for x in PLAN)<=5 and PARENTS[str(n)] for n in IDS),'profile')
def main():
    import requests
    from dotenv import load_dotenv
    from PIL import Image
    import sys
    runner=Path.cwd()/'Services'/'pipeline-runner'/'service'
    # Load the existing service environment BEFORE importing the governor,
    # exactly as the previously successful #4630 FB2 protected repair does.
    # Do not override existing process variables or change live governor policy.
    load_dotenv(runner/'.env',override=False)
    if not os.environ.get('PORT','').strip():os.environ['PORT']='3350'
    sys.path.insert(0,str(runner))
    from studio_produce import workload_governor as governor
    need(str(os.environ.get('SUPABASE_URL') or '').rstrip('/')==PROJECT and os.environ.get('SUPABASE_SERVICE_ROLE_KEY'),'canonical_project')
    key=os.environ['SUPABASE_SERVICE_ROLE_KEY'];headers={'apikey':key,'Authorization':'Bearer '+key}
    m={k:0 for k in LIMIT};lock=threading.Lock()
    def tick(k,n=1):
        with lock:m[k]+=n;need(m[k]<=LIMIT[k],'budget_'+k)
    def guarded():
        import time
        for attempt in range(60):
            try:governor_guard(governor);return
            except RuntimeError as exc:
                if str(exc)!='governor_unavailable:circuit_open':raise
                time.sleep(10)
        governor_guard(governor)
    def db(table,params,n):
        guarded();tick('db_calls')
        with requests.get(PROJECT+'/rest/v1/'+table,headers=headers,params=params,timeout=25,allow_redirects=False) as r:
            need(r.status_code==200,'indexed_read');tick('db_bytes',len(r.content));v=r.json()
            need(isinstance(v,list) and len(v)==n,'exact_cardinality');tick('db_rows',len(v));return v
    h=requests.get('http://127.0.0.1:3350/health',timeout=15).json();need(h.get('ok') is True and h.get('studio_write_source')==h.get('studio_runner_output_read_source')=='supabase','canonical_runner')
    guarded()
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    from branding.watermark import FALLBACK_SMALL_WATERMARK_DRIVE_ID,apply_watermark_bytes
    from studio_produce import native_gallery as ng
    from lettering.compositor import letter_jpeg_bytes

    base=Path.home()/'Pictures'/'Factory-Replacements-4630-20261229'
    with governor.resource_slot('recovery_media_stage',key='issue4630-new-ten',limit=1,wait_seconds=0):
        probe=db('platform_outputs',{'id':'in.('+','.join(t['id'] for t in SCOPE)+')','select':'id,updated_at','do_not_publish':'eq.true','auto_publish_enabled':'eq.false','published_at':'is.null','output_status':'eq.Skipped','limit':10},10)
        need({(x['id'],ts(x['updated_at'])) for x in probe}=={(x['id'],ts(x['rev'])) for x in SCOPE},'retirement_drift')
        assets=db('media_assets',{'airtable_record_id':'in.('+','.join(x[1] for x in PLAN)+')','active':'eq.true','asset_status':'eq.Available','do_not_use':'eq.false','media_class':'eq.Image','select':'airtable_record_id,asset_name,google_drive_file_id,rights:metadata->>rights_status,profile:metadata->>content_profile_airtable_id','limit':50},len(PLAN))
        byid={r['airtable_record_id']:r for r in assets}
        need(all(byid[r]['rights']=='Owned' and byid[r]['profile']==p and byid[r]['google_drive_file_id'] for _,r,p in PLAN),'ownership')
        base.mkdir(exist_ok=False)
        drive=GoogleDriveClient()
        mark,_=drive.download_file(FALLBACK_SMALL_WATERMARK_DRIVE_ID,timeout=60)
        uploader=R2UploadClient()
        results={}
        for n,rid,p in PLAN:
            guarded()
            row=byid[rid]
            fid=row['google_drive_file_id']
            try:
                raw,_=drive.download_file(fid,timeout=45)
                jpeg=ng._prepare_body_jpeg(raw)
                final=apply_watermark_bytes(jpeg,mark,output_format='jpeg')
                sha=ng._image_proof(final)
            except Exception:
                print('source_unavailable',n,rid,flush=True)
                continue
            url,digest=ng._stage(uploader,final,PARENTS[str(n)])
            need(sha==digest and url.startswith('https://media.chicagoshining.com/') and url.endswith(digest+'.jpg'),'staged')
            res=requests.get(url,timeout=30,allow_redirects=False)
            need(res.status_code==200 and res.content==final,'public_readback')
            folder=base/str(n)
            folder.mkdir(exist_ok=True)
            (folder/(rid+'.jpg')).write_bytes(final)
            proof=dict(name=row['asset_name'],fid=fid,rid=rid,url=url,sha256=sha,original=hashlib.sha256(raw).hexdigest())
            (folder/(rid+'.json')).write_text(compact(proof),encoding='utf8')
            results[n]=results.get(n,0)+1
        print('ISSUE4630_FRESH_DRAFTS_OUTCOME='+compact(dict(scope=IDS,results=results,db_provider_budgets=m,output_writes=0,provider_writes=0,retry_authorized=False)),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();test()
    if not a.self_test:main()
