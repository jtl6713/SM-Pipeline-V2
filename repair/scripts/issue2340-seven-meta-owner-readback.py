"""#2340/#4630 exact seven historical Meta output account readback.
GET only; exact settings IDs, 7 canonical outputs and 3 accounts. A candidate
is not delivery proof, absent history is NOT nonpublication or retry authority.
"""
from __future__ import annotations
import argparse, datetime as dt, json, os, re
from pathlib import Path
from urllib.parse import urlsplit

PROJECT='https://vkwvscgisqsbuwagdvtb.supabase.co'
LA='aa4b857d-e588-46aa-97ba-77cdd3c25dff';MIA='65e9071a-d2fd-4898-88a4-111bf8a3bfb5'
TARGETS={10635:('20e952fe-1aba-43af-a3ee-99520ebc094f','recRUDVEZnps4kAAb',MIA,'Instagram','2026-11-19T21:30:54Z'),10678:('86bfe6a0-90a3-427b-9bd5-a67f55296328','recT7rcahHGbyfXYE',MIA,'Instagram','2026-11-20T10:30:35Z'),10734:('f6a36646-3d45-4352-949c-0deb0348cddc','recDSrTOA5GyF0F5K',LA,'Instagram','2026-11-20T13:30:27Z'),10821:('3c8603e6-10f2-48ae-9683-0af72dea5ce0','recOKxetxFH2qYJX6',LA,'Instagram','2026-11-20T00:34:10Z'),10746:('c4de52eb-1844-43b9-92cb-7041fb602d6c','recYwmeX3Oke0hYXR',LA,'Facebook',None),10750:('f8f79563-4c72-4dcb-b29e-afa6ba4ecf36','recXQHqefp7gsIgjH',LA,'Facebook',None),10760:('eac42a22-6836-40a3-97d5-ff9d0c8f6931','recHApvA1qyGhHqKB',LA,'Facebook',None)}
SETTINGS={'META_GRAPH_API_VERSION':'recUsExLNk9dinsg2','FACEBOOK_GRAPH_API_VERSION':'rec9GezMFUC7UMGf9','LA_META_GRAPH_API_ACCESS_TOKEN':'recr8FNuhSU9qGS01','LA_INSTAGRAM_BUSINESS_ACCOUNT_ID':'recow1qgZiNQSzAgP','MIAMI_META_GRAPH_API_ACCESS_TOKEN':'recYzVIQ4nYA46HzV','MIAMI_INSTAGRAM_BUSINESS_ACCOUNT_ID':'reckEjqg7uyTnPpeC','LA_FACEBOOK_PAGE_ID':'recOxzVEpqcKYdrPb','LA_FACEBOOK_PAGE_ACCESS_TOKEN':'rec7pBcLqG8mkoxiK'}
ACCOUNTS=((MIA,'Instagram','MIAMI_'),(LA,'Instagram','LA_'),(LA,'Facebook','LA_'))
SINCE='2026-11-19T00:00:00+00:00';UNTIL='2026-11-22T00:00:00+00:00'
COUNTS={'db_calls':0,'db_rows':0,'db_bytes':0,'graph_gets':0}

def need(ok,msg):
    if not ok:raise RuntimeError(msg)

def ts(s):return dt.datetime.fromisoformat(s.replace('Z','+00:00'))
def norm(s):return re.sub(r'[^a-z0-9]+',' ',str(s or '').lower().replace('\\n',' ')).strip()
def match(row,remote):
    cap=norm(row.get('output_caption'));body=norm(remote.get('caption') or remote.get('message'))
    if len(cap)<85 or len(body)<85:return False
    if not(body==cap or body.startswith(cap[:115])):return False
    return row['platform']=='Facebook' or remote.get('media_type')=='CAROUSEL_ALBUM'

def canonical(row):
    t=TARGETS[row['output_number']];need((row['id'],row['airtable_record_id'],row['content_profile_id'],row['platform'])==t[:4],'target_identity')
    need(row['output_status']=='In Production' and row['publish_status']=='Not Ready' and row['do_not_publish'] is True and row['auto_publish_enabled'] is False and not any(row.get(k) for k in ('published_at','platform_post_url','studio_scheduled_at','test_run_id')),'target_state')
    m=row['repair'] or {};p=row['preflight'] or {};need(m.get('issue')==2563 and m.get('publishing_authorized') is False and bool(p.get('prior_schedule')),'preflight_provenance')
    if t[4]:need(row['attempt']==t[4] and row['stage']=='AP0C Asset Preparation' and row['last_stage']=='None' and p.get('reason')=='AP0C failed before provider creation: zero C9 carousel_slides records for original approved output' and p.get('no_external_creation_identity_found') is True,'ap0c_identity')
    else:need(not row.get('attempt') and p.get('no_provider_call_executed') is True,'fb_preflight_identity')

def resolve_settings(rows):
    names={v:k for k,v in SETTINGS.items()};out={}
    for r in rows:
        name=names.get(r['airtable_record_id']);need(name and name==r['name'] and r.get('source')=='pipeline' and str(r.get('active')).lower()=='true' and name not in out and r.get('value'),'credential_identity')
        out[name]=r['value']
    need(set(out)==set(SETTINGS),'credential_cardinality');return out

def selftest():
    assert len(TARGETS)==7 and len(SETTINGS)==8 and len(ACCOUNTS)==3
    row={'output_caption':'The quick brown fox jumps over the lazy dog. '*4,'platform':'Instagram'}
    assert match(row,{'caption':row['output_caption'],'media_type':'CAROUSEL_ALBUM'})
    assert not match(row,{'caption':row['output_caption'],'media_type':'VIDEO'}) and not match(row,{'caption':'other','media_type':'CAROUSEL_ALBUM'})
    rows=[{'airtable_record_id':rid,'name':k,'source':'pipeline','active':'True','value':'fixture'} for k,rid in SETTINGS.items()];assert set(resolve_settings(rows))==set(SETTINGS)
    try:resolve_settings(rows+[rows[0]])
    except RuntimeError:pass
    else:raise AssertionError('duplicate_setting')
    print('ISSUE4630_PROVIDER_SEVEN_FIXTURE_PASS')

def main():
    import requests
    from dotenv import dotenv_values
    env=dotenv_values(Path.cwd()/'Services'/'pipeline-runner'/'service'/'.env');su=str(env.get('SUPABASE_URL') or '').rstrip('/');key=env.get('SUPABASE_SERVICE_ROLE_KEY');need(su==PROJECT and key,'canonical_source')
    with requests.Session() as s:
        h=s.get('http://127.0.0.1:3350/health',timeout=15).json();need(h.get('ok') is True and h.get('studio_write_source')==h.get('studio_runner_output_read_source')=='supabase','health')
        def db(table,field,ids,select,cap):
            COUNTS['db_calls']+=1;need(COUNTS['db_calls']<=3,'db_calls')
            with s.get(PROJECT+'/rest/v1/'+table,headers={'apikey':key,'Authorization':'Bearer '+key},params={'select':select,field:'in.('+','.join(ids)+')','limit':cap+1},timeout=20,allow_redirects=False) as r:
                need(r.status_code==200,'db_read');COUNTS['db_bytes']+=len(r.content);need(COUNTS['db_bytes']<=96*1024,'db_bytes');rows=r.json()
            need(isinstance(rows,list) and len(rows)<=cap,'db_rows');COUNTS['db_rows']+=len(rows);need(COUNTS['db_rows']<=22,'db_rows');return rows
        sel='id,airtable_record_id,output_number,content_profile_id,platform,output_status,publish_status,do_not_publish,auto_publish_enabled,published_at,platform_post_url,studio_scheduled_at,test_run_id,updated_at,output_caption,repair:error_messages->SM_False_Changes_Requested_Recovery_2563,preflight:error_messages->Studio_Overdue_Preflight_Repair_20261120,attempt:error_messages->>Last_Publish_Attempt_At,stage:error_messages->>IG_Carousel_Error_Stage,last_stage:error_messages->>IG_Carousel_Last_Completed_Stage'
        ids=[t[0] for t in TARGETS.values()];rows=db('platform_outputs','id',ids,sel,7);need({r['output_number'] for r in rows}==set(TARGETS) and len(rows)==7,'cardinality')
        for r in rows:canonical(r)
        settings=db('engagement_settings','airtable_record_id',list(SETTINGS.values()),'airtable_record_id,name:payload->>Setting_Name,source:payload->>source,active:payload->>Active,value:payload->>Setting_Value',8);v=resolve_settings(settings)
        def graph(url,token,params=None):
            p=urlsplit(url);need(p.scheme=='https' and p.hostname=='graph.facebook.com' and not p.username and not p.password,'provider_host')
            COUNTS['graph_gets']+=1;need(COUNTS['graph_gets']<=23,'graph_budget')
            try:
                with s.get(url,headers={'Authorization':'Bearer '+token},params=params,timeout=25,allow_redirects=False) as r:
                    if r.status_code!=200:return None
                    return r.json()
            except (requests.RequestException,ValueError):return None
        results={};coverage=[]
        for profile,kind,prefix in ACCOUNTS:
            ig=kind=='Instagram';owner=v[prefix+('INSTAGRAM_BUSINESS_ACCOUNT_ID' if ig else 'FACEBOOK_PAGE_ID')];token=v[prefix+('META_GRAPH_API_ACCESS_TOKEN' if ig else 'FACEBOOK_PAGE_ACCESS_TOKEN')];vers=v['META_GRAPH_API_VERSION' if ig else 'FACEBOOK_GRAPH_API_VERSION'];need(re.fullmatch(r'v\d{1,2}\.\d',vers) and re.fullmatch(r'\d{6,30}',owner),'provider_identity_config')
            root='https://graph.facebook.com/'+vers+'/'+owner;identity=graph(root,token,{'fields':'id'});scope=[r for r in rows if r['content_profile_id']==profile and r['platform']==kind];hits={r['output_number']:{} for r in scope};status={}
            if not identity or str(identity.get('id'))!=owner:
                coverage.append({'profile':profile,'platform':kind,'account_verified':False,'edges':{}})
                for r in scope:results[r['output_number']]={'status':'owner_get_unavailable','candidates':[]}
                continue
            for edge in (('media',) if ig else ('published_posts','feed')):
                fields='id,caption,media_type,timestamp,permalink' if ig else 'id,message,created_time,permalink_url';params={'fields':fields,'since':str(int(ts(SINCE).timestamp())),'until':str(int(ts(UNTIL).timestamp())),'limit':100};url=root+'/'+edge;pages=0;remote=0;state='bounded_complete'
                while url and pages<4:
                    # Do not follow a pagination cursor outside the current authenticated account path.
                    if urlsplit(url).path!=urlsplit(root+'/'+edge).path:state='pagination_identity_changed';break
                    data=graph(url,token,params);params=None
                    if not isinstance(data,dict) or not isinstance(data.get('data'),list):state='edge_get_unavailable';break
                    pages+=1
                    for post in data['data']:
                        time=post.get('timestamp') or post.get('created_time')
                        try:in_window=ts(SINCE)<=ts(time)<ts(UNTIL)
                        except (ValueError,TypeError,AttributeError):in_window=False
                        if not in_window:continue
                        remote+=1
                        for r in scope:
                            if match(r,post) and re.fullmatch(r'[0-9_]{6,80}',str(post.get('id') or '')):
                                hits[r['output_number']][post['id']]={'id':post['id'],'timestamp':time,'edge':edge,'kind':post.get('media_type')}
                    url=(data.get('paging') or {}).get('next')
                if url and state=='bounded_complete':state='pagination_capped_inconclusive'
                status[edge]={'pages':pages,'window_entries':remote,'status':state}
            coverage.append({'profile':profile,'platform':kind,'account_verified':True,'edges':status})
            for r in scope:
                cand=list(hits[r['output_number']].values());results[r['output_number']]={'status':'candidate_needs_exact_asset_and_receipt' if cand else 'no_candidate_not_nonpublication_proof','candidates':cand}
        # One compact independent readback; no wide JSON or replay.
        check=db('platform_outputs','id',ids,'id,output_number,updated_at,do_not_publish,auto_publish_enabled,published_at,platform_post_url,studio_scheduled_at',7);old={r['id']:r for r in rows};need(len(check)==7 and all(all(r[k]==old[r['id']][k] for k in ('updated_at','do_not_publish','auto_publish_enabled','published_at','platform_post_url','studio_scheduled_at')) for r in check),'canonical_revision_changed')
        print('ISSUE4630_PROVIDER_SEVEN_OUTCOME='+json.dumps({'outputs':sorted(results),'coverage':coverage,'results':results,'db':COUNTS,'provider_writes':0,'output_writes':0,'retry_authorized':False,'nonpublication_proved':False},separators=(',',':')),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();selftest()
    if not a.self_test:main()
