"""Issue 4630: read-only specific existing Story media proof. No output mutation."""
import argparse,datetime as dt,importlib.util,io,json,os,sys
from pathlib import Path
T=json.loads(r'''[{"id":"df6649e3-a985-4026-a021-ba818bc9b5b9","n":7946,"revision":"2026-11-21 23:56:09.729015+00","profile":"3d0d5221-9e53-4513-972c-67b70963a97d","parent":"30792a28-e748-4689-b00f-3489be7d995b","rid":"recBTVt1pIjmxUERU","type":"Instagram Story","final":"https://drive.google.com/file/d/1NiI2lRUsEhsJWRdcAp3CU2StE8AjbHPr/view","preview":"https://media.chicagoshining.com/studio/previews/recBTVt1pIjmxUERU/jobs/job-20261021141308-6b891a47.mp4","thumb":"https://media.chicagoshining.com/studio/previews/thumbnails/recBIET6mYFlv6GS6/cover-9x16.png","approved":null,"sha":"40be1474b6ec208d6c9fad1c6681864a457a34be843d7252be03fd79e645e767"},{"id":"533f5740-bf63-4a01-b405-4657e9cdd44d","n":7947,"revision":"2026-11-21 23:56:09.734041+00","profile":"3d0d5221-9e53-4513-972c-67b70963a97d","parent":"30792a28-e748-4689-b00f-3489be7d995b","rid":"recfHK3Wns2sr6x8y","type":"Facebook Story","final":"https://drive.google.com/file/d/1m6-tbAMj9jrjVyUgHYomL9yGsdWybSwS/view","preview":"https://media.chicagoshining.com/studio/previews/recfHK3Wns2sr6x8y/jobs/job-20261021141529-b35e82be.mp4","thumb":"https://media.chicagoshining.com/studio/previews/thumbnails/recBIET6mYFlv6GS6/cover-9x16.png","approved":null,"sha":"c5b94bcb8af301499ba5ae8cb347e3224a02202b57819878e026530ad8de9a5c"},{"id":"178b1a48-24c6-423c-961e-be8e1d4cbd26","n":10198,"revision":"2026-11-10 04:43:13.62776+00","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","parent":"ecbf758a-ab71-4ee2-9a09-3cf06171f7e2","rid":"recpH5eEds9CHcLSN","type":"Facebook Story","final":"https://drive.google.com/file/d/1H3RfdZrMClUvbAx0WQWbjaXRDJjLGvf_/view","preview":"https://media.chicagoshining.com/studio/previews/recpH5eEds9CHcLSN/jobs/job-20261110044524-174dcbfa.mp4","thumb":"https://media.chicagoshining.com/studio/previews/thumbnails/recaessDtkGFZUddy/cover-9x16.png","approved":"2026-11-10T14:03:24.248Z","sha":"06f9b482e24372383aded9ac9bb33cae0df0fe17f4aef42c1f1ef972bc762f80"},{"id":"c5fb1495-01c7-47d8-80af-e99eb4066524","n":10529,"revision":"2026-11-17 03:20:17.749+00","profile":"3d0d5221-9e53-4513-972c-67b70963a97d","parent":"39e02504-a0d6-4929-9968-b5b24e02ac02","rid":"recErPLY7hdOeXgyq","type":"Facebook Story","final":"https://drive.google.com/file/d/1rMcWuKEEuYXH1zCHTl7IMqbHtDOc-bcB/view","preview":"https://media.chicagoshining.com/studio/previews/recErPLY7hdOeXgyq/jobs/job-20261112050001-59ac5c24.mp4","thumb":"https://media.chicagoshining.com/studio/previews/thumbnails/recVrdwYlSdMnl4Z8/cover-9x16.png","approved":"2026-11-17T03:20:16.555Z","sha":"6757476d04552c3ffa16a1db8e8ae57d4422944e9891fbe10ce27ab61722d863"}]''')
B={'calls':0,'rows':0,'bytes':0}
def need(x,m):
    if not x:raise RuntimeError(m)
def instant(s):return dt.datetime.fromisoformat(s.replace('Z','+00:00'))
def selftest():
    need({t['n'] for t in T}=={7946,7947,10198,10529} and len({t['id'] for t in T})==4,'exact_scope')
    need(all(len(t['sha'])==64 for t in T),'sha_scope')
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
            B['rows']+=len(v);need(B['rows']<=7 and B['bytes']<=65536,'egress_budget')
            need({r['id'] for r in v}==set(ids),'scope_drift')
            return {r['id']:r for r in v}
    allowed();h=requests.get('http://127.0.0.1:3350/health',timeout=15).json();need(h.get('ok') is True and h.get('studio_write_source')==h.get('studio_runner_output_read_source')=='supabase','canonical_runner_unverified')
    proj='id,output_number,airtable_record_id,content_item_id,content_profile_id,platform_output_type,aspect_ratio,final_file_url,studio_preview_url,thumbnail_url,publish_asset_url,updated_at,studio_effective_voiceover_mode,studio_effective_background_music_mode,output_status,review_status,do_not_publish,auto_publish_enabled,render_status,notes:error_messages->>Output_Notes,legacy_frames:error_messages->>Render_Total_Frames,review_date:error_messages->>Review_Decision_At'
    results={};thumbs=set()
    with governor.resource_slot('recovery_media_stage',key='issue4630-four-story-readonly',limit=1,wait_seconds=0):
        rows=batch('platform_outputs',[t['id'] for t in T],proj)
        parents=batch('content_items',[t['parent'] for t in T],'id,content_profile_id,voice:extras->>Include_Voiceover,music:extras->>Include_Background_Music,duration:extras->>Content_Duration')
        g=GoogleDriveClient()
        for t in T:
            r=rows[t['id']];p=parents[t['parent']]
            try:
                need(r['output_number']==t['n'] and r['airtable_record_id']==t['rid'] and r['content_item_id']==t['parent'] and r['content_profile_id']==p['content_profile_id']==t['profile'] and r['platform_output_type']==t['type'] and r['final_file_url']==t['final'] and r['studio_preview_url']==t['preview'] and r['thumbnail_url']==t['thumb'] and instant(r['updated_at'])==instant(t['revision']) and r['render_status']=='Rendered' and r['review_date']==t['approved'],'identity_or_revision_changed')
                if t['approved']:
                    need(r['review_status']=='Approved' and not r['do_not_publish'] and r['auto_publish_enabled'] and int(r['legacy_frames'])==300,'approved_survivor_changed')
                else:
                    need(r['output_status']=='In Production' and r['review_status'] is None and r['do_not_publish'] and not r['auto_publish_enabled'],'held_story_changed')
                allowed()
                r['error_messages']={'Output_Notes':r.pop('notes')}
                if t['approved']:r['render_total_frames']=int(r['legacy_frames'])
                hashes=q.video(r,{'extras':{'Include_Voiceover':p['voice'],'Include_Background_Music':p['music'],'Content_Duration':p['duration']}},g,t['approved'])
                need(hashes==[t['sha']],'expected_preview_sha_changed')
                if t['thumb'] not in thumbs:
                    allowed();b=q.cdn(t['thumb'])
                    with Image.open(io.BytesIO(b)) as im:im.verify()
                    with Image.open(io.BytesIO(b)) as im:need(im.width*16==im.height*9,'thumbnail_geometry')
                    thumbs.add(t['thumb'])
                results[t['n']]={'verified':True,'sha256':hashes[0]}
            except Exception as exc:
                message=str(exc)
                results[t['n']]={'verified':False,'reason':message if isinstance(exc,(RuntimeError,ValueError)) and len(message)<90 and all(c.isalnum() or c=='_' for c in message) else type(exc).__name__}
    print('ISSUE4630_FOUR_STORY_QA_OUTCOME='+json.dumps({'outputs':[t['n'] for t in T],'results':results,'db':B,'provider_writes':0,'output_writes':0,'approval_actions':0,'schedule_actions':0,'video_renders':0},separators=(',',':')),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--qualifier');p.add_argument('--self-test',action='store_true');a=p.parse_args();selftest()
    if not a.self_test:
        s=importlib.util.spec_from_file_location('qualification',a.qualifier);q=importlib.util.module_from_spec(s);s.loader.exec_module(q);main(q)
