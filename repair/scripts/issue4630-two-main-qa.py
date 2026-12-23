"""Issue 4630: read-only specific existing main Reel media proof. No output mutation."""
import argparse,datetime as dt,importlib.util,io,json,os,sys
from pathlib import Path
T=json.loads(r'''[{"id":"32cc1e7e-cbe2-4c23-9506-e15f5a1f48c7","n":10191,"revision":"2026-11-10 04:43:06.976787+00","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","parent":"ecbf758a-ab71-4ee2-9a09-3cf06171f7e2","rid":"recRsWn4GMKve3lLi","type":"Facebook Reel","final":"https://drive.google.com/file/d/1wr33JIcUmQvO2mF_FE63odh4A7lnFMJH/view","preview":"https://media.chicagoshining.com/studio/previews/rec3qEwdhG6Inhnf0/jobs/job-20261110044609-49bcdf24.mp4","thumb":"https://media.chicagoshining.com/studio/previews/thumbnails/recaessDtkGFZUddy/cover-9x16.png","approved":"2026-11-10T13:57:20.329Z","frames":900},{"id":"89416cd0-5daa-4e98-8321-cbaa0abdef0e","n":10523,"revision":"2026-11-17 03:20:14.402+00","profile":"3d0d5221-9e53-4513-972c-67b70963a97d","parent":"39e02504-a0d6-4929-9968-b5b24e02ac02","rid":"recpuOQT0YVS6AkBe","type":"Facebook Reel","final":"https://drive.google.com/file/d/1UxZuhCIWhxHUHRk6mkvlNfTJqhaaeuon/view","preview":"https://media.chicagoshining.com/studio/previews/recIshV5HatmbqNox/jobs/job-20261112050232-3150caee.mp4","thumb":"https://media.chicagoshining.com/studio/previews/thumbnails/recVrdwYlSdMnl4Z8/cover-9x16.png","approved":"2026-11-17T03:20:13.344Z","frames":1259}]''')
B={'calls':0,'rows':0,'bytes':0}
def need(x,m):
    if not x:raise RuntimeError(m)
def instant(s):return dt.datetime.fromisoformat(s.replace('Z','+00:00'))
def selftest():
    need({t['n'] for t in T}=={10191,10523} and len({t['id'] for t in T})==2,'exact_scope')
    need(all(t['frames']>0 for t in T),'sha_scope')
    print('exact_qa_fixture_pass')
def main(q):
    import requests
    from dotenv import load_dotenv
    from PIL import Image
    base=Path.cwd()/'Services'/'pipeline-runner'/'service';load_dotenv(base/'.env',override=False);q.bootstrap_port();sys.path.insert(0,str(base))
    need(os.environ['SUPABASE_URL'].rstrip('/')==q.PROJECT,'canonical_project')
    from integrations.google_drive import GoogleDriveClient
    from studio_produce import workload_governor as governor
    def allowed():need(governor.enabled() and not governor.recovery_read_only_active() and not governor.circuit_open(),'governor_unavailable')
    key=os.environ['SUPABASE_SERVICE_ROLE_KEY'];headers={'apikey':key,'Authorization':'Bearer '+key}
    def batch(table,ids,projection):
        allowed();B['calls']+=1;need(B['calls']<=2,'call_budget')
        ids=sorted(set(ids))
        with requests.get(q.PROJECT+'/rest/v1/'+table,params={'id':'in.('+','.join(ids)+')','select':projection,'limit':len(ids)+1},headers=headers,timeout=25,allow_redirects=False) as res:
            need(res.ok,'read_unverified');B['bytes']+=len(res.content);v=res.json();need(isinstance(v,list) and len(v)==len(ids),'row_budget')
            B['rows']+=len(v);need(B['rows']<=4 and B['bytes']<=65536,'egress_budget')
            need({r['id'] for r in v}==set(ids),'scope_drift')
            return {r['id']:r for r in v}
    allowed();h=requests.get('http://127.0.0.1:3350/health',timeout=15).json();need(h.get('ok') is True and h.get('studio_write_source')==h.get('studio_runner_output_read_source')=='supabase','canonical_runner_unverified')
    proj='id,output_number,airtable_record_id,content_item_id,content_profile_id,platform_output_type,aspect_ratio,final_file_url,studio_preview_url,thumbnail_url,publish_asset_url,updated_at,studio_effective_voiceover_mode,studio_effective_background_music_mode,output_status,review_status,do_not_publish,auto_publish_enabled,render_status,notes:error_messages->>Output_Notes,legacy_frames:error_messages->>Render_Total_Frames,review_date:error_messages->>Review_Decision_At'
    results={};thumbs=set()
    with governor.resource_slot('recovery_media_stage',key='issue4630-two-main-readonly',limit=1,wait_seconds=0):
        rows=batch('platform_outputs',[t['id'] for t in T],proj)
        parents=batch('content_items',[t['parent'] for t in T],'id,content_profile_id,voice:extras->>Include_Voiceover,music:extras->>Include_Background_Music,duration:extras->>Content_Duration')
        g=GoogleDriveClient()
        for t in T:
            r=rows[t['id']];p=parents[t['parent']]
            try:
                need(r['output_number']==t['n'] and r['airtable_record_id']==t['rid'] and r['content_item_id']==t['parent'] and r['content_profile_id']==p['content_profile_id']==t['profile'] and r['platform_output_type']==t['type'] and r['final_file_url']==t['final'] and r['studio_preview_url']==t['preview'] and r['thumbnail_url']==t['thumb'] and instant(r['updated_at'])==instant(t['revision']) and r['render_status']=='Rendered' and r['review_date']==t['approved'],'identity_or_revision_changed')
                if t['approved']:
                    need(r['review_status']=='Approved' and not r['do_not_publish'] and r['auto_publish_enabled'] and int(r['legacy_frames'])==t['frames'],'approved_survivor_changed')
                else:
                    need(r['output_status']=='In Production' and r['review_status'] is None and r['do_not_publish'] and not r['auto_publish_enabled'],'held_story_changed')
                allowed()
                r['error_messages']={'Output_Notes':r.pop('notes')}
                if t['approved']:r['render_total_frames']=int(r['legacy_frames'])
                hashes=q.video(r,{'extras':{'Include_Voiceover':p['voice'],'Include_Background_Music':p['music'],'Content_Duration':p['duration']}},g,t['approved'])
                need(len(hashes)==1 and len(hashes[0])==64,'original_media_hash_unverified')
                if t['thumb'] not in thumbs:
                    allowed();b=q.cdn(t['thumb'])
                    with Image.open(io.BytesIO(b)) as im:im.verify()
                    with Image.open(io.BytesIO(b)) as im:need(im.width*16==im.height*9,'thumbnail_geometry')
                    thumbs.add(t['thumb'])
                results[t['n']]={'verified':True,'sha256':hashes[0]}
            except Exception as exc:
                message=str(exc)
                results[t['n']]={'verified':False,'reason':message if isinstance(exc,(RuntimeError,ValueError)) and len(message)<90 and all(c.isalnum() or c=='_' for c in message) else type(exc).__name__}
    print('ISSUE4630_TWO_MAIN_QA_OUTCOME='+json.dumps({'outputs':[t['n'] for t in T],'results':results,'db':B,'provider_writes':0,'output_writes':0,'approval_actions':0,'schedule_actions':0,'video_renders':0},separators=(',',':')),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--qualifier');p.add_argument('--self-test',action='store_true');a=p.parse_args();selftest()
    if not a.self_test:
        s=importlib.util.spec_from_file_location('qualification',a.qualifier);q=importlib.util.module_from_spec(s);s.loader.exec_module(q);main(q)
