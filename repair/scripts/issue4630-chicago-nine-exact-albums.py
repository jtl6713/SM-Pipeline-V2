"""#4630 read-only remote media matching for exact nine held Chicago FB galleries and 12 candidate posts.
Uses existing exact account settings, source public URLs and Page-owned published
posts. No database output reads/writes, no Graph mutation. A negative match is
not proof of historic nonpublication or retry authority.
"""
import argparse,datetime as dt,hashlib,io,json,os,re,threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlsplit
TARGETS=json.loads(r'''[{"n":9952,"profile":"3d0d5221-9e53-4513-972c-67b70963a97d","urls":["https://media.chicagoshining.com/studio/previews/lettered/rec2R0JgkvOeosyS1/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/rec2R0JgkvOeosyS1/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/rec2R0JgkvOeosyS1/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/rec2R0JgkvOeosyS1/3.jpg"],"id":"b86b627f-6190-4878-ada4-7f709a5fa79b","rid":"rec2R0JgkvOeosyS1","revision":"2026-11-21 23:56:09.893892+00","dispatch_at":"2026-11-13T11:30:35.159Z"},{"n":9965,"profile":"3d0d5221-9e53-4513-972c-67b70963a97d","urls":["https://media.chicagoshining.com/studio/previews/lettered/rec9Qr5BB2fFapPr7/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/rec9Qr5BB2fFapPr7/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/rec9Qr5BB2fFapPr7/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/rec9Qr5BB2fFapPr7/3.jpg"],"id":"3d698dc3-6c84-4772-9dd7-c7e07868850c","rid":"rec9Qr5BB2fFapPr7","revision":"2026-11-21 23:56:09.901065+00","dispatch_at":"2026-11-14T11:32:07.365Z"},{"n":9967,"profile":"3d0d5221-9e53-4513-972c-67b70963a97d","urls":["https://media.chicagoshining.com/studio/previews/lettered/rece3b0mN5VyiY1Gf/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/rece3b0mN5VyiY1Gf/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/rece3b0mN5VyiY1Gf/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/rece3b0mN5VyiY1Gf/3.jpg"],"id":"c01c347c-79b2-42c3-a94c-e66275742800","rid":"rece3b0mN5VyiY1Gf","revision":"2026-11-21 23:56:09.903399+00","dispatch_at":"2026-11-13T17:31:27.495Z"},{"n":10018,"profile":"3d0d5221-9e53-4513-972c-67b70963a97d","urls":["https://media.chicagoshining.com/studio/previews/lettered/rechbbQVjTsIvITgX/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/rechbbQVjTsIvITgX/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/rechbbQVjTsIvITgX/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/rechbbQVjTsIvITgX/3.jpg","https://media.chicagoshining.com/studio/previews/lettered/rechbbQVjTsIvITgX/4.jpg","https://media.chicagoshining.com/studio/previews/lettered/rechbbQVjTsIvITgX/5.jpg","https://media.chicagoshining.com/studio/previews/lettered/rechbbQVjTsIvITgX/6.jpg","https://media.chicagoshining.com/studio/previews/lettered/rechbbQVjTsIvITgX/7.jpg"],"id":"074510a5-8d85-47a3-9f6b-b8ee05965ce0","rid":"rechbbQVjTsIvITgX","revision":"2026-11-21 23:56:09.905459+00","dispatch_at":"2026-11-15T11:30:19.737Z"},{"n":10020,"profile":"3d0d5221-9e53-4513-972c-67b70963a97d","urls":["https://media.chicagoshining.com/studio/previews/lettered/recTZGCsfaKBNSFkm/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recTZGCsfaKBNSFkm/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recTZGCsfaKBNSFkm/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recTZGCsfaKBNSFkm/3.jpg"],"id":"3de3a130-1b39-4bed-8ac7-9e7e63984b50","rid":"recTZGCsfaKBNSFkm","revision":"2026-11-21 23:56:09.910228+00","dispatch_at":"2026-11-15T17:32:10.379Z"},{"n":10022,"profile":"3d0d5221-9e53-4513-972c-67b70963a97d","urls":["https://media.chicagoshining.com/studio/previews/lettered/recQUB6vkOhmEXzMC/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recQUB6vkOhmEXzMC/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recQUB6vkOhmEXzMC/3.jpg","https://media.chicagoshining.com/studio/previews/lettered/recQUB6vkOhmEXzMC/2.jpg","https://media.chicagoshining.com/studio/previews/item4/recdG1L0Q2FDfJheX/ITEM4-VARIANT-fill-crop-v2-recdG1L0Q2FDfJheX-fb4fd210eed24c7aad-4x5-1TNQC8aTtSwpYKERFcWSZ16eoiHv-myOQ.jpg","https://media.chicagoshining.com/studio/previews/item4/recdG1L0Q2FDfJheX/ITEM4-VARIANT-fill-crop-v2-recdG1L0Q2FDfJheX-f431441cbbe54d3eb3-4x5-1ZMkw_UE3Td7zxLhQNwF6_zqI5BqMMycZ.jpg"],"id":"d053550d-c87e-4366-a02a-f5e6888f1fb1","rid":"recQUB6vkOhmEXzMC","revision":"2026-11-21 23:56:09.911091+00","dispatch_at":"2026-11-16T11:30:45.818Z"},{"n":10034,"profile":"3d0d5221-9e53-4513-972c-67b70963a97d","urls":["https://media.chicagoshining.com/studio/previews/lettered/recK5hoD7jfyd7lcu/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recK5hoD7jfyd7lcu/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recK5hoD7jfyd7lcu/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recK5hoD7jfyd7lcu/3.jpg"],"id":"f4794f41-2109-4640-9421-34bbe0fb730c","rid":"recK5hoD7jfyd7lcu","revision":"2026-11-21 23:56:09.914449+00","dispatch_at":"2026-11-18T17:30:38.339Z"},{"n":10044,"profile":"3d0d5221-9e53-4513-972c-67b70963a97d","urls":["https://media.chicagoshining.com/studio/previews/lettered/recgUvIKjx4yw9Gjw/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recgUvIKjx4yw9Gjw/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recgUvIKjx4yw9Gjw/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recgUvIKjx4yw9Gjw/3.jpg"],"id":"c5329e0f-623e-44b7-be5b-0aff441a8e70","rid":"recgUvIKjx4yw9Gjw","revision":"2026-11-21 23:56:09.916455+00","dispatch_at":"2026-11-14T22:31:08.478Z"},{"n":10095,"profile":"3d0d5221-9e53-4513-972c-67b70963a97d","urls":["https://media.chicagoshining.com/studio/previews/lettered/recwpMRXCIEdCnd2u/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recwpMRXCIEdCnd2u/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recwpMRXCIEdCnd2u/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recwpMRXCIEdCnd2u/3.jpg"],"id":"886557a0-512d-4b0e-bfba-ab560370b00d","rid":"recwpMRXCIEdCnd2u","revision":"2026-11-21 23:56:09.917218+00","dispatch_at":"2026-11-15T22:30:58.894Z"}]''')
SETTINGS={"FACEBOOK_GRAPH_API_VERSION":"rec9GezMFUC7UMGf9","FACEBOOK_PAGE_ACCESS_TOKEN":"reczqVQCbAOGJmcIV","FACEBOOK_PAGE_ID":"recJymWxAshBboi5r"}
ACCOUNTS=(('3d0d5221-9e53-4513-972c-67b70963a97d',''),)
PROJECT='https://vkwvscgisqsbuwagdvtb.supabase.co'
SINCE='2026-11-12T00:00:00+00:00';UNTIL='2026-12-22T00:00:00+00:00'
COUNTS={'db_calls':0,'db_rows':0,'db_bytes':0,'graph_gets':0,'source_image_gets':0,'provider_image_gets':0,'image_bytes':0}
LOCK=threading.Lock()
def need(x,m):
    if not x:raise RuntimeError(m)
def ts(v):return dt.datetime.fromisoformat(v.replace('Z','+00:00'))
def fingerprints(b):
    from PIL import Image,ImageOps
    with Image.open(io.BytesIO(b)) as im:
        need(im.width*im.height<=24000000,'image_pixel_budget');im=ImageOps.exif_transpose(im).convert('RGB')
        # Both fixed stretch (resizing) and center crop (provider crop) variants.
        out=[]
        for x in (im,ImageOps.fit(im,(min(im.size),min(im.size)))):
            g=list(x.convert('L').resize((9,8)).getdata());h=sum((g[y*9+i]>g[y*9+i+1])<< (y*8+i) for y in range(8) for i in range(8))
            a=list(x.convert('L').resize((8,8)).getdata());mean=sum(a)/64;ah=sum((v>mean)<<i for i,v in enumerate(a))
            rgb=tuple(v for p in x.resize((8,8)).getdata() for v in p)
            out.append((h,ah,rgb))
        return out
def scores(a,b):
    result=[]
    for x in a:
        for y in b:
            dh=(x[0]^y[0]).bit_count();ah=(x[1]^y[1]).bit_count();mae=round(sum(abs(i-j) for i,j in zip(x[2],y[2]))/len(x[2]),2)
            result.append((dh,ah,mae))
    return min(result,key=lambda z:(z[0]+z[1]+z[2]/3,z[0],z[1]))
def candidate(score):
    d,a,m=score
    return (d<=12 and a<=14) or (d<=8 and m<=40) or m<=16
def allowed_url(url,source):
    p=urlsplit(url)
    if p.scheme!='https' or p.username or p.password or p.port or not p.hostname:return False
    if source:return p.hostname=='media.chicagoshining.com' and not p.query and not p.fragment and url in {u for t in TARGETS for u in t['urls']} and bool(re.fullmatch(r'/studio/previews/(?:lettered|watermarked|item4)/rec[A-Za-z0-9]{14}/[A-Za-z0-9_.-]+\.jpg',p.path))
    return p.hostname=='fbcdn.net' or p.hostname.endswith('.fbcdn.net') or p.hostname.endswith('.fbsbx.com')
def fetch_img(url,source):
    import requests
    if not allowed_url(url,source):return None
    k='source_image_gets' if source else 'provider_image_gets'
    with LOCK:
        COUNTS[k]+=1;need(COUNTS[k]<=(42 if source else 100),'image_request_budget')
    try:
        with requests.get(url,stream=True,timeout=(10,18),allow_redirects=False) as r:
            if r.status_code!=200:return None
            data=bytearray()
            for x in r.iter_content(65536):
                data.extend(x)
                with LOCK:
                    COUNTS['image_bytes']+=len(x);need(COUNTS['image_bytes']<=128*1024*1024,'image_total_byte_budget')
                if len(data)>3*1024*1024:return None
        return fingerprints(data)
    except (requests.RequestException,ValueError,OSError):return None
def attachments(p):
    urls=set();uncertain=False;photo=False
    def walk(a):
        nonlocal uncertain,photo
        kind=str(a.get('media_type') or '').lower()
        if kind in ('photo','album','image','multi_share') or 'photo' in kind or 'album' in kind:photo=True
        sub=a.get('subattachments') or {};children=sub.get('data') or []
        if sub.get('paging',{}).get('next'):uncertain=True
        media=a.get('media') or {};image=media.get('image') or {};u=image.get('src')
        if isinstance(u,str):urls.add(u)
        if (kind in ('album','multi_share') or 'album' in kind) and not children:uncertain=True
        if (kind in ('photo','image') or 'photo' in kind) and not u and not children:uncertain=True
        for x in children:walk(x)
    a=p.get('attachments') or {};children=a.get('data') or []
    if a.get('paging',{}).get('next'):uncertain=True
    for x in children:walk(x)
    if isinstance(p.get('full_picture'),str):urls.add(p['full_picture'])
    if (photo and not urls) or ('attachments' not in p and 'full_picture' not in p):uncertain=True
    return urls,uncertain,photo
def original_selftest():
    assert len(TARGETS)==9 and len(SETTINGS)==3 and len(ACCOUNTS)==1
    assert all(allowed_url(u,True) for t in TARGETS for u in t['urls'])
    assert not allowed_url('https://evil.test/x',False)
    assert candidate((0,0,0)) and not candidate((40,40,80))
    u='https://scontent.test.fbcdn.net/a'
    assert attachments({'attachments':{'data':[{'media_type':'photo','media':{'image':{'src':u}}}]}})==({u},False,True)
    assert attachments({'attachments':{'data':[{'media_type':'album'}]}})[1]
    print('ISSUE4630_CHICAGO_FB9_FIXTURE_PASS')

CANDIDATES=json.loads(r'''{"9952":{"title":"Buckingham Fountain Mistake","ids":["831080826745798_122155161723022170","831080826745798_122151362499022170","831080826745798_122152200591022170"]},"9965":{"title":"Pilsen Color Walk","ids":["831080826745798_122151820659022170"]},"9967":{"title":"CTA River View Seats","ids":["831080826745798_122151735939022170"]},"10018":{"title":"Riverwalk Art Finds","ids":["831080826745798_122152169805022170","831080826745798_122151780369022170","831080826745798_122152073013022170"]},"10020":{"title":"Buckingham Details","ids":["831080826745798_122151362499022170","831080826745798_122155161723022170","831080826745798_122152200591022170"]},"10022":{"title":"Cozy Andersonville Stops","ids":["831080826745798_122155364451022170"]},"10034":{"title":"Lakefront Transit Tip","ids":["831080826745798_122155543527022170","831080826745798_122152198287022170"]},"10044":{"title":"Rainy Museum Plan","ids":["831080826745798_122151735939022170"]},"10095":{"title":"Fulton Lunch Timing","ids":["831080826745798_122151996531022170"]}}''')
def strict(a,b):
    d,h,c=scores(a,b);return d<=3 and h<=3 and c<=7
def matching(rows,k,used):
    if k==len(rows):return len(used)
    best=matching(rows,k+1,used)
    for j in rows[k]:
        if j not in used:best=max(best,matching(rows,k+1,used|{j}))
    return best
def ordered_media(post):
    edge=post.get('attachments')
    if not isinstance(edge,dict):return [],[],True
    incomplete=bool(edge.get('paging',{}).get('next'));types=[];urls=[]
    def walk(a):
        nonlocal incomplete
        kind=str(a.get('media_type') or '').lower();types.append(kind);sub=a.get('subattachments') or {};children=sub.get('data') or []
        if sub.get('paging',{}).get('next'):incomplete=True
        if children:
            for child in children:walk(child)
        else:
            u=((a.get('media') or {}).get('image') or {}).get('src')
            if kind in ('photo','image') or 'photo' in kind:
                if isinstance(u,str):urls.append(u)
                else:incomplete=True
            elif kind in ('album','multi_share') or 'album' in kind:incomplete=True
    for a in edge.get('data',[]):walk(a)
    return types,urls,incomplete
def title_overlap(title,message):
    stop={'the','and','with','from','your','for','to','of','in','a','an','at'}
    t=set(re.findall(r'[a-z0-9]+',title.lower()))-stop;m=set(re.findall(r'[a-z0-9]+',message.lower()))-stop
    return len(t&m),len(t)
def selftest():
    original_selftest()
    assert len(CANDIDATES)==9 and len({i for v in CANDIDATES.values() for i in v['ids']})==12
    assert matching([[0,1],[0]],0,set())==2
    assert matching([[0],[0]],0,set())==1
    x={'attachments':{'data':[{'media_type':'photo','media':{'image':{'src':'x'}}}]}}
    assert ordered_media(x)==(['photo'],['x'],False)
    assert title_overlap('Ferry sunset plan','Ferry Sunset')==(2,3)
    print('ISSUE4630_CHICAGO_ALBUM12_FIXTURE_PASS')
def main():
    import requests
    from dotenv import dotenv_values
    env=dotenv_values(Path.cwd()/'Services'/'pipeline-runner'/'service'/'.env');need(str(env.get('SUPABASE_URL') or '').rstrip('/')==PROJECT and env.get('SUPABASE_SERVICE_ROLE_KEY'),'canonical_source');key=env['SUPABASE_SERVICE_ROLE_KEY']
    with requests.Session() as s:
        h=s.get('http://127.0.0.1:3350/health',timeout=15).json();need(h.get('ok') is True and h.get('studio_write_source')==h.get('studio_runner_output_read_source')=='supabase','health')
        COUNTS['db_calls']=1
        with s.get(PROJECT+'/rest/v1/engagement_settings',headers={'apikey':key,'Authorization':'Bearer '+key},params={'select':'airtable_record_id,name:payload->>Setting_Name,source:payload->>source,active:payload->>Active,value:payload->>Setting_Value','airtable_record_id':'in.('+','.join(SETTINGS.values())+')','limit':4},timeout=20,allow_redirects=False) as r:
            need(r.status_code==200 and len(r.content)<=32*1024,'settings_read');COUNTS['db_bytes']=len(r.content);rows=r.json();COUNTS['db_rows']=len(rows)
        v={};names={rid:n for n,rid in SETTINGS.items()}
        for row in rows:
            n=names.get(row['airtable_record_id']);need(n and row['name']==n and row['source']=='pipeline' and str(row['active']).lower()=='true' and n not in v and row['value'],'credential_identity');v[n]=row['value']
        need(set(v)==set(SETTINGS),'credential_cardinality')
        def graph(url,token,params=None):
            p=urlsplit(url);need(p.scheme=='https' and p.hostname=='graph.facebook.com' and not p.username and not p.password,'provider_host')
            COUNTS['graph_gets']+=1;need(COUNTS['graph_gets']<=2,'graph_budget')
            try:
                with s.get(url,headers={'Authorization':'Bearer '+token},params=params,timeout=30,allow_redirects=False) as resp:
                    if resp.status_code!=200:return None
                    return resp.json()
            except (requests.RequestException,ValueError):return None
        declared=[t for t in TARGETS if str(t['n']) in CANDIDATES];source_urls=sorted({u for t in declared for u in t['urls']})
        with ThreadPoolExecutor(max_workers=4) as pool:source_hash=dict(zip(source_urls,pool.map(lambda u:fetch_img(u,True),source_urls)))
        all_results={};account_summaries=[]
        for profile,prefix in ACCOUNTS:
            owner=v[prefix+'FACEBOOK_PAGE_ID'];token=v[prefix+'FACEBOOK_PAGE_ACCESS_TOKEN'];vers=v['FACEBOOK_GRAPH_API_VERSION'];need(re.fullmatch(r'v\d{1,2}\.\d',vers) and re.fullmatch(r'\d{6,30}',owner),'provider_identity_config')
            root='https://graph.facebook.com/'+vers;identity=graph(root+'/'+owner,token,{'fields':'id'});scope=[t for t in declared if t['profile']==profile];ids=sorted({i for t in scope for i in CANDIDATES[str(t['n'])]['ids']});need(all(i.startswith(owner+'_') for i in ids),'owner_scope')
            data=graph(root+'/',token,{'ids':','.join(ids),'fields':'id,created_time,message,attachments{media_type,media,subattachments{media_type,media}}'}) if identity and str(identity.get('id'))==owner else None
            postdata={};remote_urls=set()
            for i in ids:
                p=data.get(i) if isinstance(data,dict) else None
                if not isinstance(p,dict) or p.get('id')!=i:continue
                typ,urls,inc=ordered_media(p);postdata[i]=(p,typ,urls,inc);remote_urls.update(urls)
            rurls=sorted(remote_urls)
            with ThreadPoolExecutor(max_workers=4) as pool:remote_hash=dict(zip(rurls,pool.map(lambda u:fetch_img(u,False),rurls)))
            account_summaries.append({'profile':profile,'owner_verified':bool(identity and str(identity.get('id'))==owner),'expected_posts':len(ids),'verified_posts':len(postdata),'remote_photos':len(rurls),'remote_unavailable':sum(v is None for v in remote_hash.values())})
            for t in scope:
                n=str(t['n']);src=[source_hash[u] for u in t['urls']];out=[]
                for i in CANDIDATES[n]['ids']:
                    if i not in postdata:out.append({'id':i,'status':'unavailable'});continue
                    p,typ,urls,inc=postdata[i];rh=[remote_hash[u] for u in urls]
                    missing=any(x is None for x in src+rh)
                    edges=[[j for j,h in enumerate(rh) if f is not None and h is not None and strict(f,h)] for f in src]
                    count=matching(edges,0,set());complete=not missing and not inc and len(src)==len(rh) and count==len(src) and len(set(urls))==len(urls)
                    ordered=complete and all(j in edges[j] for j in range(len(src)))
                    hit,total=title_overlap(CANDIDATES[n]['title'],str(p.get('message') or ''))
                    out.append({'id':i,'date':p.get('created_time'),'types':typ,'target_photos':len(src),'remote_photos':len(rh),'strict_distinct_matches':count,'full_set_match':complete,'ordered_full_match':ordered,'title_token_matches':hit,'title_tokens':total,'incomplete':inc or missing,'status':'full_set_requires_identity_receipt' if complete else ('incomplete' if inc or missing else ('shared_photo_only' if count else 'no_strict_photo_match'))})
                all_results[n]=out
        print('ISSUE4630_CHICAGO_ALBUM12_OUTCOME='+json.dumps({'outputs':sorted(map(int,all_results)),'results':all_results,'coverage':account_summaries,'db':COUNTS,'provider_writes':0,'output_writes':0,'retry_authorized':False,'nonpublication_proved':False},separators=(',',':')),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();selftest()
    if not a.self_test:main()
