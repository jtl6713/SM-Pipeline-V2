"""#4630 exact 25 historical Facebook photosets, GET-only account history.
Two exact account scopes; no output/provider mutation. A matching candidate
requires independent image/receipt proof; a negative result is not proof of nonpublication.
"""
from __future__ import annotations
import argparse, datetime as dt, json, os, re
from pathlib import Path
from urllib.parse import urlsplit

PROJECT='https://vkwvscgisqsbuwagdvtb.supabase.co'
CHI='3d0d5221-9e53-4513-972c-67b70963a97d';NYC='63c2e81b-0cd1-423d-a033-11366e69bdee'
TARGETS={"5438":["d52f1fc4-6820-4a78-80f5-947854a1ef48","recHYseZNYeA81aWC","3d0d5221-9e53-4513-972c-67b70963a97d","Facebook","2026-11-15T01:46:52.600Z","2026-12-21 16:24:52.477849+00"],"9272":["12596d77-5077-4bfb-a60b-1ac26e95b8bf","recOg2NHnAmxHd9RI","63c2e81b-0cd1-423d-a033-11366e69bdee","Facebook","2026-11-13T21:31:54.253Z","2026-11-21 23:56:09.792629+00"],"9314":["cf782f22-3ef6-48ea-bd2c-3d3eb96248a8","recZmhAFzWxkb1joh","63c2e81b-0cd1-423d-a033-11366e69bdee","Facebook","2026-11-13T16:33:42.967Z","2026-11-21 23:56:09.79739+00"],"9319":["a2ed4467-4548-4ef0-8f04-658e7e6a01bc","recimNDwPenHpsdAX","63c2e81b-0cd1-423d-a033-11366e69bdee","Facebook","2026-11-13T10:30:56.060Z","2026-11-21 23:56:09.801765+00"],"9401":["90d7b4ec-17cf-440b-9ece-e0ceae88e6ca","recDytuTgIUVlHEiK","63c2e81b-0cd1-423d-a033-11366e69bdee","Facebook","2026-11-14T10:30:49.281Z","2026-11-21 23:56:09.81967+00"],"9789":["8ffd66ba-df6b-4b8b-9f61-038edce94f37","recaccJdPpsw9tBiP","63c2e81b-0cd1-423d-a033-11366e69bdee","Facebook","2026-11-15T21:32:05.498Z","2026-11-21 23:56:09.839724+00"],"9791":["e194c71b-6360-4918-82c5-69f9770f7d88","recgOjS6jjHxYdXCe","63c2e81b-0cd1-423d-a033-11366e69bdee","Facebook","2026-11-14T16:33:29.934Z","2026-11-21 23:56:09.842551+00"],"9803":["f02cd345-5259-404b-92ee-9619615062ff","recrHxDojgfbtcU3X","63c2e81b-0cd1-423d-a033-11366e69bdee","Facebook","2026-11-14T21:33:00.757Z","2026-11-21 23:56:09.844462+00"],"9808":["6d3012b8-340f-4fb3-bc13-977ab7be6004","recqFGXGGDQHUIAvV","63c2e81b-0cd1-423d-a033-11366e69bdee","Facebook","2026-11-15T10:31:34.930Z","2026-11-21 23:56:09.849412+00"],"9812":["fc3ef133-91c7-4803-b443-fa70cc06da80","recvDeY7WhsKsYzp9","63c2e81b-0cd1-423d-a033-11366e69bdee","Facebook","2026-11-15T16:31:44.121Z","2026-11-21 23:56:09.855193+00"],"9822":["42c583de-5765-4aab-91a2-7c461e058f7a","recEHvN54UP6Zf1ZV","63c2e81b-0cd1-423d-a033-11366e69bdee","Facebook","2026-11-16T10:31:27.217Z","2026-11-21 23:56:09.858016+00"],"9856":["9ee64092-5dee-4846-b4f2-74ac708ab43d","recnuU7GicnrQynJt","63c2e81b-0cd1-423d-a033-11366e69bdee","Facebook","2026-11-20T21:32:16.781Z","2026-11-21 23:56:09.860987+00"],"9876":["854d9737-5315-4a12-a7c4-b2c9bf1d98b4","recyGcB4xFz5k93Vg","63c2e81b-0cd1-423d-a033-11366e69bdee","Facebook","2026-11-20T16:33:52.657Z","2026-11-21 23:56:09.863179+00"],"9883":["6c429977-20ee-4f9b-a86b-0014c66900a2","recLieXCv4IHYwWQn","63c2e81b-0cd1-423d-a033-11366e69bdee","Facebook","2026-11-19T21:31:30.152Z","2026-11-21 23:56:09.864713+00"],"9891":["484b97f4-559c-48d0-9e82-d6b054c2704c","recsSnG7KWnCcM5h2","63c2e81b-0cd1-423d-a033-11366e69bdee","Facebook","2026-11-20T10:31:30.668Z","2026-11-21 23:56:09.865319+00"],"9896":["3cf6c231-de1a-4e07-bccd-fa92121ce477","recLUshBb0ZXSSU6b","63c2e81b-0cd1-423d-a033-11366e69bdee","Facebook","2026-11-19T16:31:59.058Z","2026-12-21 16:24:52.380649+00"],"9900":["e0ec5aec-ae03-43ae-9e2b-52afd445f11e","recIkVtEliApTNPyq","63c2e81b-0cd1-423d-a033-11366e69bdee","Facebook","2026-11-18T16:31:46.200Z","2026-12-21 16:24:52.491637+00"],"9906":["83d7e4bd-33b9-4bb8-a505-93ee709ec874","recssMMgdWrcPXv3m","63c2e81b-0cd1-423d-a033-11366e69bdee","Facebook","2026-11-18T21:32:30.301Z","2026-12-21 16:24:52.461007+00"],"9909":["0e327959-6ca3-440a-9399-83a2040c3842","recrVWCYjsDHH4GDt","63c2e81b-0cd1-423d-a033-11366e69bdee","Facebook","2026-11-17T21:35:36.829Z","2026-11-21 23:56:09.876545+00"],"9913":["7d390694-8369-4393-b641-7ecdeca3f199","rec3OKQZUZEiOS5CC","63c2e81b-0cd1-423d-a033-11366e69bdee","Facebook","2026-11-16T21:32:01.448Z","2026-11-21 23:56:09.880595+00"],"9914":["4aba7c35-c7dc-43f8-9406-710c19d1ccc7","recQJXMeeExHU3Hq9","63c2e81b-0cd1-423d-a033-11366e69bdee","Facebook","2026-11-17T16:30:48.753Z","2026-11-21 23:56:09.881407+00"],"9920":["3985e67c-d1f2-44a4-93e5-8a17ee7bf173","recX1MR8NKRLqziWB","63c2e81b-0cd1-423d-a033-11366e69bdee","Facebook","2026-11-18T10:31:20.892Z","2026-11-21 23:56:09.885734+00"],"9935":["ea3f1c0e-8b69-432f-b355-6099d2f434e2","rec1huPaUthe10J2u","63c2e81b-0cd1-423d-a033-11366e69bdee","Facebook","2026-11-16T16:32:37.485Z","2026-11-21 23:56:09.887737+00"],"9944":["5045dfe1-30a8-4d91-8f3d-188a9136bd65","recNv2wy93hwrsldQ","63c2e81b-0cd1-423d-a033-11366e69bdee","Facebook","2026-11-17T10:32:19.737Z","2026-12-21 16:24:52.440594+00"],"9950":["1a645590-7c3d-49d5-a4a9-33a3d8800423","recky4jsco3sTZmlC","3d0d5221-9e53-4513-972c-67b70963a97d","Facebook","2026-11-13T22:31:32.380Z","2026-11-21 23:56:09.891907+00"]}
TARGETS={int(k):v for k,v in TARGETS.items()}
SETTINGS={"FACEBOOK_GRAPH_API_VERSION":"rec9GezMFUC7UMGf9","FACEBOOK_PAGE_ACCESS_TOKEN":"reczqVQCbAOGJmcIV","FACEBOOK_PAGE_ID":"recJymWxAshBboi5r","NYC_FACEBOOK_PAGE_ACCESS_TOKEN":"rec0RcNPp5mCV7kYk","NYC_FACEBOOK_PAGE_ID":"rec6hn6V2xR6k877V"}
ACCOUNTS=((CHI,'Facebook',''),(NYC,'Facebook','NYC_'))
SINCE='2026-11-12T00:00:00+00:00';UNTIL='2026-12-22T00:00:00+00:00'
COUNTS={'db_calls':0,'db_rows':0,'db_bytes':0,'graph_gets':0}

def need(ok,msg):
    if not ok:raise RuntimeError(msg)

def ts(s):return dt.datetime.fromisoformat(s.replace('Z','+00:00'))
def norm(s):return re.sub(r'[^a-z0-9]+',' ',str(s or '').lower().replace('\\n',' ')).strip()
def match(row,remote):
    cap=norm(row.get('output_caption'));body=norm(remote.get('caption') or remote.get('message'))
    if len(cap)<40 or len(body)<40:return False
    return body==cap or (len(cap)>=85 and len(body)>=85 and (body.startswith(cap[:115]) or cap.startswith(body[:115])))

def canonical(row):
    t=TARGETS[row['output_number']];need((row['id'],row['airtable_record_id'],row['content_profile_id'],row['platform'])==tuple(t[:4]),'target_identity')
    need(row['output_status']=='In Production' and row['publish_status']=='Not Ready' and row['do_not_publish'] is True and row['auto_publish_enabled'] is False and not any(row.get(k) for k in ('published_at','platform_post_url','studio_scheduled_at','test_run_id')),'target_state')
    need(ts(row['updated_at'])==ts(t[5]) and row.get('dispatch_at')==t[4],'revision_or_dispatch_changed')
    need(row.get('repair_issue')=='2563' and row.get('repair_reason')=='provider_reconciliation_required' and row.get('no_identity')=='true' and bool(row.get('prior_schedule')),'preflight_provenance')
    need(row.get('dispatch_count')=='2' and row.get('dispatch_note')=='overdue-rescue: skipped: facebook_not_ready_for_assets' and not row.get('attempt') and not row.get('attempt_count'),'fb_preflight_identity')
    # Short captions are explicitly inconclusive, not admission failures.

def resolve_settings(rows):
    names={v:k for k,v in SETTINGS.items()};out={}
    for r in rows:
        name=names.get(r['airtable_record_id']);need(name and name==r['name'] and r.get('source')=='pipeline' and str(r.get('active')).lower()=='true' and name not in out and r.get('value'),'credential_identity')
        out[name]=r['value']
    need(set(out)==set(SETTINGS),'credential_cardinality');return out

def selftest():
    assert len(TARGETS)==25 and len(SETTINGS)==5 and len(ACCOUNTS)==2
    row={'output_caption':'The quick brown fox jumps over the lazy dog. '*4,'platform':'Facebook'}
    assert match(row,{'message':row['output_caption']})
    assert not match(row,{'message':'other'})
    rows=[{'airtable_record_id':rid,'name':k,'source':'pipeline','active':'True','value':'fixture'} for k,rid in SETTINGS.items()];assert set(resolve_settings(rows))==set(SETTINGS)
    try:resolve_settings(rows+[rows[0]])
    except RuntimeError:pass
    else:raise AssertionError('duplicate_setting')
    print('ISSUE4630_FB25_PROVIDER_FIXTURE_PASS')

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
            need(isinstance(rows,list) and len(rows)<=cap,'db_rows');COUNTS['db_rows']+=len(rows);need(COUNTS['db_rows']<=55,'db_rows');return rows
        sel='id,airtable_record_id,output_number,content_profile_id,platform,output_status,publish_status,do_not_publish,auto_publish_enabled,published_at,platform_post_url,studio_scheduled_at,test_run_id,updated_at,output_caption,repair_issue:error_messages->SM_False_Changes_Requested_Recovery_2563->>issue,repair_reason:error_messages->SM_False_Changes_Requested_Recovery_2563->>reason,no_identity:error_messages->Studio_Overdue_Preflight_Repair_20261120->>no_saved_creation_identity_found,prior_schedule:error_messages->Studio_Overdue_Preflight_Repair_20261120->>prior_schedule,attempt:error_messages->>Last_Publish_Attempt_At,attempt_count:error_messages->>Publish_Attempt_Count,dispatch_at:error_messages->>Studio_Publish_Dispatch_At,dispatch_count:error_messages->>Studio_Publish_Dispatch_Count,dispatch_note:error_messages->>Studio_Publish_Dispatch_Note'
        ids=[t[0] for t in TARGETS.values()];rows=db('platform_outputs','id',ids,sel,25);need({r['output_number'] for r in rows}==set(TARGETS) and len(rows)==25,'cardinality')
        for r in rows:canonical(r)
        settings=db('engagement_settings','airtable_record_id',list(SETTINGS.values()),'airtable_record_id,name:payload->>Setting_Name,source:payload->>source,active:payload->>Active,value:payload->>Setting_Value',5);v=resolve_settings(settings)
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
                cand=list(hits[r['output_number']].values());results[r['output_number']]={'status':'candidate_needs_exact_asset_and_receipt' if cand else ('caption_short_inconclusive' if len(norm(r.get('output_caption')))<40 else 'no_candidate_not_nonpublication_proof'),'candidates':cand}
        # One compact independent readback; no wide JSON or replay.
        check=db('platform_outputs','id',ids,'id,output_number,updated_at,do_not_publish,auto_publish_enabled,published_at,platform_post_url,studio_scheduled_at',25);old={r['id']:r for r in rows};need(len(check)==25 and all(all(r[k]==old[r['id']][k] for k in ('updated_at','do_not_publish','auto_publish_enabled','published_at','platform_post_url','studio_scheduled_at')) for r in check),'canonical_revision_changed')
        print('ISSUE4630_FB25_PROVIDER_OUTCOME='+json.dumps({'outputs':sorted(results),'coverage':coverage,'results':results,'db':COUNTS,'provider_writes':0,'output_writes':0,'retry_authorized':False,'nonpublication_proved':False},separators=(',',':')),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();selftest()
    if not a.self_test:main()