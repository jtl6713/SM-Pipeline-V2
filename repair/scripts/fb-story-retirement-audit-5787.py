"""One-time exact audit of the 84 no-media-ID Facebook Story diagnostics.

Only GETs via installed canonical Supabase client. Fixed numbers/profile pairs
from the 2026-12-30 13:27:18Z protected scan. Two requests (84 output rows,
<=168 exact hold events in the four-second retirement transaction window),
<=192 KiB decoded bytes. No broad census, Graph requests, output mutation,
reschedule, approval, held-state release, rendering or publication. An owner
hold event is lifecycle evidence, never provider-publication proof.
"""
from __future__ import annotations
from collections import Counter, defaultdict
from datetime import datetime, timezone
import json, os, re, sys
from pathlib import Path
from urllib.parse import quote

SCOPE={
 '65e9071a-d2fd-4898-88a4-111bf8a3bfb5': [1929,2074,2146,5287,5323,5453,5525,5574,5987,6654,7194,7386,7416,7487,7489,7495,7507,7529,7530,8009,8087,8106,8119,8133,8160,8196,8228,8247,8365,8589,8662,8694],
 'aa4b857d-e588-46aa-97ba-77cdd3c25dff': [4794,4813,5889,7016,7097,7103,7109,7121,7127,7133,7145,7164,7170,7182,7465,7471,7912],
 '3d0d5221-9e53-4513-972c-67b70963a97d': [4832,5149,8983,8996,9008,9075,9136,9156,9191,9195,9297,9317,9338,9361,9600,9635,10136],
 '63c2e81b-0cd1-423d-a033-11366e69bdee': [5780,8837,8845,9018,9034,9046,9057,9063,9117,9121,9146,9213,9219,9225,9328,9462,9690,10563]}
NUMBERS={n:p for p,nums in SCOPE.items() for n in nums}
REASON='Retired by owner: this Story was already posted; Facebook link was never saved.'
MARK='past-due-arm: counted FB Story with no media id stays unpublished (no replay)'
STAGE='FACEBOOK_STORY_REMOTE_VERIFICATION_PENDING'
WINDOW_START='2026-12-27T16:53:58Z'; WINDOW_END='2026-12-27T16:54:02Z'
RUNNER=Path(r'D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service')
REC=re.compile(r'rec[A-Za-z0-9]{14}')
FIELDS='output_number,airtable_record_id,content_profile_id,platform,platform_output_type,output_status,publish_status,review_status,do_not_publish,auto_publish_enabled,publish_retry_eligible,publish_hold_reason,publish_hold_source,publish_hold_actor,publish_hold_set_at,publish_hold_released_at,published_at,platform_post_url,test_run_id,updated_at,media_id:error_messages->>Platform_Media_ID,post_id:error_messages->>Platform_Post_ID,manual_url:error_messages->>Manual_Published_URL,stage:error_messages->>Publish_Error_Stage,note:error_messages->>Studio_Publish_Dispatch_Note,dispatch_count:error_messages->>Studio_Publish_Dispatch_Count,dispatch_at:error_messages->>Studio_Publish_Dispatch_At,lock:error_messages->>Publish_Locked_By,lock_at:error_messages->>Publish_Locked_At,started:error_messages->>Publish_Started_At'

def stamp(v):
    try:
        d=datetime.fromisoformat(v.replace('Z','+00:00'));return d if d.tzinfo else None
    except (ValueError,AttributeError,TypeError):return None

def absent(v):return v in (None,'',False)
def labels(v):
    # Only compact category values, never raw free-text actors or reasons.
    return v if isinstance(v,str) and re.fullmatch(r'[a-zA-Z_][a-zA-Z_0-9-]{0,49}',v) and not REC.fullmatch(v) else ('record_actor' if isinstance(v,str) and REC.fullmatch(v) else 'absent_or_other')

def terminal(r):
    at=stamp(r.get('publish_hold_set_at'));rev=stamp(r.get('updated_at'));dispatch=stamp(r.get('dispatch_at'))
    return (r.get('output_status')=='Skipped' and r.get('review_status')=='Approved' and r.get('publish_status')=='Not Ready'
       and r.get('do_not_publish') is True and r.get('auto_publish_enabled') is False and r.get('publish_retry_eligible') is False
       and r.get('publish_hold_reason')==REASON and r.get('stage')==STAGE and r.get('note')==MARK
       and r.get('dispatch_count') in ('1','2',1,2) and at and rev and dispatch and dispatch<at<=rev
       and stamp(WINDOW_START)<=at<stamp(WINDOW_END)
       and all(absent(r.get(k)) for k in ('publish_hold_released_at','published_at','platform_post_url','test_run_id','media_id','post_id','manual_url','lock','lock_at','started')))

def audit(rows,events):
    assert len(NUMBERS)==84 and len(rows)==84 and len({r['output_number'] for r in rows})==84
    assert set(r['output_number'] for r in rows)==set(NUMBERS)
    assert len(set(r['airtable_record_id'] for r in rows))==84
    by=defaultdict(list)
    for e in events:by[e['output_record_id']].append(e)
    assert set(by)<=set(r['airtable_record_id'] for r in rows)
    groups=Counter(); details=[]
    for r in rows:
        n=r['output_number'];rid=r['airtable_record_id']
        assert REC.fullmatch(rid) and r['content_profile_id']==NUMBERS[n] and r['platform']=='Facebook' and r['platform_output_type']=='Facebook Story'
        if not terminal(r):kind='not_exact_terminal'
        else:
            matching=[e for e in by[rid] if e.get('reason')==REASON and stamp(e.get('occurred_at'))==stamp(r.get('publish_hold_set_at')) and e.get('source')==r.get('publish_hold_source') and e.get('actor')==r.get('publish_hold_actor')]
            kind='exact_matching_hold_event' if len(matching)==1 else 'terminal_without_unique_matching_hold_event'
        key=(kind,labels(r.get('publish_hold_source')),labels(r.get('publish_hold_actor')))
        groups[key]+=1
        details.append({'n':n,'kind':kind,'source':key[1],'actor':key[2],'operations':sorted(set(labels(e.get('operation')) for e in by[rid]))})
    return {'counted_unique':len(rows),'matched_events':sum(d['kind']=='exact_matching_hold_event' for d in details),
       'groups':[{'kind':k[0],'source':k[1],'actor':k[2],'count':v} for k,v in sorted(groups.items())],
       'operations':dict(Counter(labels(e.get('operation')) for e in events)),
       'output_ids_by_kind':{k:sorted(d['n'] for d in details if d['kind']==k) for k in sorted(set(d['kind'] for d in details))},'provider_publication_verified':0,'database_writes':0,'provider_calls':0,'renderer_calls':0}

def run(read):
    stat={'calls':0,'decoded_bytes':0,'rows':0}
    def get(path,limit):
        stat['calls']+=1; assert stat['calls']<=2
        r=read(path);assert isinstance(r,list) and len(r)<=limit
        stat['decoded_bytes']+=len(json.dumps(r,separators=(',',':')).encode());assert stat['decoded_bytes']<=192*1024
        stat['rows']+=len(r);return r
    rows=get('platform_outputs?output_number=in.('+','.join(map(str,sorted(NUMBERS)))+')&platform=eq.Facebook&platform_output_type=eq.Facebook%20Story&select='+FIELDS+'&limit=85',84)
    assert len(rows)==84 and len({r['airtable_record_id'] for r in rows})==84 and all(REC.fullmatch(r['airtable_record_id']) for r in rows)
    events=get('platform_output_hold_events?output_record_id=in.('+','.join(r['airtable_record_id'] for r in rows)+')&occurred_at=gte.'+quote(WINDOW_START,safe='')+'&occurred_at=lt.'+quote(WINDOW_END,safe='')+'&select=output_record_id,operation,reason,source,actor,occurred_at&limit=169',168)
    return {'observed_at':datetime.now(timezone.utc).isoformat(),**audit(rows,events),'db':stat}

def selftest():
    rows=[];events=[]
    for i,(n,p) in enumerate(NUMBERS.items()):
        rid='rec'+str(i).zfill(14);at='2026-12-27T16:54:00.123456Z'
        rows.append(dict(output_number=n,airtable_record_id=rid,content_profile_id=p,platform='Facebook',platform_output_type='Facebook Story',output_status='Skipped',review_status='Approved',publish_status='Not Ready',do_not_publish=True,auto_publish_enabled=False,publish_retry_eligible=False,publish_hold_reason=REASON,publish_hold_source='owner_retirement',publish_hold_actor='owner',publish_hold_set_at=at,updated_at=at,note=MARK,stage=STAGE,dispatch_count='1',dispatch_at='2026-11-20T00:00:00Z'))
        events.append(dict(output_record_id=rid,operation='held',reason=REASON,source='owner_retirement',actor='owner',occurred_at=at))
    assert audit(rows,events)['matched_events']==84
    assert audit(rows,events[:-1])['matched_events']==83
    assert audit(rows,events+[events[0]])['matched_events']==83
    rows[0]['auto_publish_enabled']=True;assert audit(rows,events)['matched_events']==83
    rows[0]['auto_publish_enabled']=False;events[0]['occurred_at']='2026-12-27T16:54:00.123457Z';assert audit(rows,events)['matched_events']==83
    data=iter([rows,events]);r=run(lambda p:next(data));assert r['db']['calls']==2 and r['counted_unique']==84
    print('FB_STORY_RETIREMENT_SELFTEST=PASS')

def main():
    from dotenv import load_dotenv
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/'.env',override=False)
    if os.getenv('SUPABASE_URL','').rstrip('/')!='https://vkwvscgisqsbuwagdvtb.supabase.co':raise RuntimeError('wrong_project')
    from airtable.client import AirtableClient
    from supabase_pipeline import _rest,studio_write_source
    s=AirtableClient()._settings
    if studio_write_source(s)!='supabase':raise RuntimeError('wrong_authority')
    try:result=run(lambda path:_rest(s,path,'GET'))
    except Exception as e:raise RuntimeError('bounded_audit_failed_'+type(e).__name__) from None
    print('FB_STORY_RETIREMENT_AUDIT='+json.dumps(result,separators=(',',':')),flush=True)

if __name__=='__main__':
    if sys.argv[1:]==['--self-test']:selftest()
    elif not sys.argv[1:]:main()
    else:raise SystemExit('invalid_scope')
