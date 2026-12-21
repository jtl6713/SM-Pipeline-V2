"""#4630 read-only remote media matching for exact 25 held FB galleries.
Uses existing exact account settings, source public URLs and Page-owned published
posts. No database output reads/writes, no Graph mutation. A negative match is
not proof of historic nonpublication or retry authority.
"""
import argparse,datetime as dt,hashlib,io,json,os,re,threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlsplit
TARGETS=json.loads(r'''[{"n":5438,"profile":"3d0d5221-9e53-4513-972c-67b70963a97d","urls":["https://media.chicagoshining.com/studio/previews/lettered/recHYseZNYeA81aWC/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recHYseZNYeA81aWC/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recHYseZNYeA81aWC/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recHYseZNYeA81aWC/3.jpg"]},{"n":9272,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","urls":["https://media.chicagoshining.com/studio/previews/watermarked/recOg2NHnAmxHd9RI/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recOg2NHnAmxHd9RI/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recOg2NHnAmxHd9RI/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recOg2NHnAmxHd9RI/3.jpg"]},{"n":9314,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","urls":["https://media.chicagoshining.com/studio/previews/lettered/recZmhAFzWxkb1joh/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recZmhAFzWxkb1joh/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recZmhAFzWxkb1joh/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recZmhAFzWxkb1joh/3.jpg"]},{"n":9319,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","urls":["https://media.chicagoshining.com/studio/previews/lettered/recimNDwPenHpsdAX/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recimNDwPenHpsdAX/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recimNDwPenHpsdAX/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recimNDwPenHpsdAX/3.jpg"]},{"n":9401,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","urls":["https://media.chicagoshining.com/studio/previews/lettered/recDytuTgIUVlHEiK/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recDytuTgIUVlHEiK/1.jpg"]},{"n":9789,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","urls":["https://media.chicagoshining.com/studio/previews/lettered/recaccJdPpsw9tBiP/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recaccJdPpsw9tBiP/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recaccJdPpsw9tBiP/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recaccJdPpsw9tBiP/3.jpg"]},{"n":9791,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","urls":["https://media.chicagoshining.com/studio/previews/lettered/recgOjS6jjHxYdXCe/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recgOjS6jjHxYdXCe/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recgOjS6jjHxYdXCe/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recgOjS6jjHxYdXCe/3.jpg","https://media.chicagoshining.com/studio/previews/lettered/recgOjS6jjHxYdXCe/4.jpg","https://media.chicagoshining.com/studio/previews/lettered/recgOjS6jjHxYdXCe/5.jpg","https://media.chicagoshining.com/studio/previews/lettered/recgOjS6jjHxYdXCe/6.jpg","https://media.chicagoshining.com/studio/previews/lettered/recgOjS6jjHxYdXCe/7.jpg"]},{"n":9803,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","urls":["https://media.chicagoshining.com/studio/previews/lettered/recrHxDojgfbtcU3X/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recrHxDojgfbtcU3X/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recrHxDojgfbtcU3X/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recrHxDojgfbtcU3X/3.jpg"]},{"n":9808,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","urls":["https://media.chicagoshining.com/studio/previews/lettered/recqFGXGGDQHUIAvV/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recqFGXGGDQHUIAvV/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recqFGXGGDQHUIAvV/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recqFGXGGDQHUIAvV/3.jpg"]},{"n":9812,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","urls":["https://media.chicagoshining.com/studio/previews/lettered/recvDeY7WhsKsYzp9/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recvDeY7WhsKsYzp9/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recvDeY7WhsKsYzp9/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recvDeY7WhsKsYzp9/3.jpg"]},{"n":9822,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","urls":["https://media.chicagoshining.com/studio/previews/lettered/recEHvN54UP6Zf1ZV/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recEHvN54UP6Zf1ZV/3.jpg","https://media.chicagoshining.com/studio/previews/lettered/recEHvN54UP6Zf1ZV/4.jpg","https://media.chicagoshining.com/studio/previews/lettered/recEHvN54UP6Zf1ZV/7.jpg","https://media.chicagoshining.com/studio/previews/lettered/recEHvN54UP6Zf1ZV/6.jpg","https://media.chicagoshining.com/studio/previews/lettered/recEHvN54UP6Zf1ZV/5.jpg"]},{"n":9856,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","urls":["https://media.chicagoshining.com/studio/previews/lettered/recnuU7GicnrQynJt/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recnuU7GicnrQynJt/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recnuU7GicnrQynJt/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recnuU7GicnrQynJt/3.jpg"]},{"n":9876,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","urls":["https://media.chicagoshining.com/studio/previews/lettered/recyGcB4xFz5k93Vg/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recyGcB4xFz5k93Vg/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recyGcB4xFz5k93Vg/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recyGcB4xFz5k93Vg/3.jpg"]},{"n":9883,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","urls":["https://media.chicagoshining.com/studio/previews/lettered/recLieXCv4IHYwWQn/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recLieXCv4IHYwWQn/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recLieXCv4IHYwWQn/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recLieXCv4IHYwWQn/3.jpg"]},{"n":9891,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","urls":["https://media.chicagoshining.com/studio/previews/lettered/recsSnG7KWnCcM5h2/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recsSnG7KWnCcM5h2/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recsSnG7KWnCcM5h2/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recsSnG7KWnCcM5h2/3.jpg","https://media.chicagoshining.com/studio/previews/lettered/recsSnG7KWnCcM5h2/4.jpg","https://media.chicagoshining.com/studio/previews/lettered/recsSnG7KWnCcM5h2/5.jpg","https://media.chicagoshining.com/studio/previews/lettered/recsSnG7KWnCcM5h2/6.jpg","https://media.chicagoshining.com/studio/previews/lettered/recsSnG7KWnCcM5h2/7.jpg"]},{"n":9896,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","urls":["https://media.chicagoshining.com/studio/previews/lettered/recLUshBb0ZXSSU6b/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recLUshBb0ZXSSU6b/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recLUshBb0ZXSSU6b/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recLUshBb0ZXSSU6b/3.jpg"]},{"n":9900,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","urls":["https://media.chicagoshining.com/studio/previews/lettered/recIkVtEliApTNPyq/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recIkVtEliApTNPyq/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recIkVtEliApTNPyq/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recIkVtEliApTNPyq/3.jpg"]},{"n":9906,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","urls":["https://media.chicagoshining.com/studio/previews/lettered/recssMMgdWrcPXv3m/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recssMMgdWrcPXv3m/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recssMMgdWrcPXv3m/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recssMMgdWrcPXv3m/3.jpg"]},{"n":9909,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","urls":["https://media.chicagoshining.com/studio/previews/lettered/recrVWCYjsDHH4GDt/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recrVWCYjsDHH4GDt/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recrVWCYjsDHH4GDt/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recrVWCYjsDHH4GDt/3.jpg","https://media.chicagoshining.com/studio/previews/lettered/recrVWCYjsDHH4GDt/4.jpg","https://media.chicagoshining.com/studio/previews/lettered/recrVWCYjsDHH4GDt/5.jpg","https://media.chicagoshining.com/studio/previews/lettered/recrVWCYjsDHH4GDt/6.jpg","https://media.chicagoshining.com/studio/previews/lettered/recrVWCYjsDHH4GDt/7.jpg"]},{"n":9913,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","urls":["https://media.chicagoshining.com/studio/previews/lettered/rec3OKQZUZEiOS5CC/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/rec3OKQZUZEiOS5CC/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/rec3OKQZUZEiOS5CC/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/rec3OKQZUZEiOS5CC/3.jpg"]},{"n":9914,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","urls":["https://media.chicagoshining.com/studio/previews/lettered/recQJXMeeExHU3Hq9/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recQJXMeeExHU3Hq9/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recQJXMeeExHU3Hq9/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recQJXMeeExHU3Hq9/3.jpg"]},{"n":9920,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","urls":["https://media.chicagoshining.com/studio/previews/lettered/recX1MR8NKRLqziWB/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recX1MR8NKRLqziWB/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recX1MR8NKRLqziWB/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recX1MR8NKRLqziWB/4.jpg","https://media.chicagoshining.com/studio/previews/lettered/recX1MR8NKRLqziWB/5.jpg","https://media.chicagoshining.com/studio/previews/lettered/recX1MR8NKRLqziWB/6.jpg","https://media.chicagoshining.com/studio/previews/lettered/recX1MR8NKRLqziWB/7.jpg"]},{"n":9935,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","urls":["https://media.chicagoshining.com/studio/previews/lettered/rec1huPaUthe10J2u/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/rec1huPaUthe10J2u/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/rec1huPaUthe10J2u/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/rec1huPaUthe10J2u/3.jpg"]},{"n":9944,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","urls":["https://media.chicagoshining.com/studio/previews/lettered/recNv2wy93hwrsldQ/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recNv2wy93hwrsldQ/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recNv2wy93hwrsldQ/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recNv2wy93hwrsldQ/3.jpg"]},{"n":9950,"profile":"3d0d5221-9e53-4513-972c-67b70963a97d","urls":["https://media.chicagoshining.com/studio/previews/lettered/recky4jsco3sTZmlC/0.jpg","https://media.chicagoshining.com/studio/previews/lettered/recky4jsco3sTZmlC/1.jpg","https://media.chicagoshining.com/studio/previews/lettered/recky4jsco3sTZmlC/2.jpg","https://media.chicagoshining.com/studio/previews/lettered/recky4jsco3sTZmlC/3.jpg"]}]''')
SETTINGS={"FACEBOOK_GRAPH_API_VERSION":"rec9GezMFUC7UMGf9","FACEBOOK_PAGE_ACCESS_TOKEN":"reczqVQCbAOGJmcIV","FACEBOOK_PAGE_ID":"recJymWxAshBboi5r","NYC_FACEBOOK_PAGE_ACCESS_TOKEN":"rec0RcNPp5mCV7kYk","NYC_FACEBOOK_PAGE_ID":"rec6hn6V2xR6k877V"}
ACCOUNTS=(('3d0d5221-9e53-4513-972c-67b70963a97d',''),('63c2e81b-0cd1-423d-a033-11366e69bdee','NYC_'))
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
    if source:return p.hostname=='media.chicagoshining.com' and bool(re.fullmatch(r'/studio/previews/(?:lettered|watermarked)/rec[A-Za-z0-9]{14}/[0-9]+\.jpg',p.path))
    return p.hostname=='fbcdn.net' or p.hostname.endswith('.fbcdn.net') or p.hostname.endswith('.fbsbx.com')
def fetch_img(url,source):
    import requests
    if not allowed_url(url,source):return None
    k='source_image_gets' if source else 'provider_image_gets'
    with LOCK:
        COUNTS[k]+=1;need(COUNTS[k]<=(100 if source else 150),'image_request_budget')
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
    assert len(TARGETS)==25 and len(SETTINGS)==5 and len(ACCOUNTS)==2
    assert all(allowed_url(u,True) for t in TARGETS for u in t['urls'])
    assert not allowed_url('https://evil.test/x',False)
    assert candidate((0,0,0)) and not candidate((40,40,80))
    u='https://scontent.test.fbcdn.net/a'
    assert attachments({'attachments':{'data':[{'media_type':'photo','media':{'image':{'src':u}}}]}})==({u},False,True)
    assert attachments({'attachments':{'data':[{'media_type':'album'}]}})[1]
    print('ISSUE4630_FB25_IMAGE_FIXTURE_PASS')

CANDIDATES=json.loads(r'''{"5438":{"title":"Windy City Name Myth","ids":["831080826745798_122152169805022170","831080826745798_122151780369022170","831080826745798_122152073013022170"]},"9272":{"title":"Ferry Sunset Loop","ids":["1344485802076021_122131613571474000"]},"9314":{"title":"Central Park Foliage Watch","ids":["1344485802076021_122128327599474000"]},"9789":{"title":"Flatiron Texture Closeups","ids":["1344485802076021_122134379043474000"]},"9791":{"title":"DUMBO to Promenade Hour","ids":["1344485802076021_122131400619474000"]},"9803":{"title":"Times Square Neon Pop","ids":["1344485802076021_122128327599474000","1344485802076021_122136463515474000","1344485802076021_122137346937474000"]},"9808":{"title":"NYC First-Timer Mistakes","ids":["1344485802076021_122130381171474000","1344485802076021_122134379043474000"]},"9812":{"title":"Free Ferry View Plan","ids":["1344485802076021_122131400619474000"]},"9876":{"title":"Brooklyn Bridge Sunrise Frame","ids":["1344485802076021_122134857537474000","1344485802076021_122137217085474000","1344485802076021_122136779019474000"]},"9891":{"title":"Roosevelt Tram Mini Plan","ids":["1344485802076021_122131400619474000"]},"9896":{"title":"Express vs Local Plays","ids":["1344485802076021_122136463515474000","1344485802076021_122137346937474000"]},"9900":{"title":"Flatiron Details","ids":["1344485802076021_122134379043474000","1344485802076021_122130381171474000"]},"9906":{"title":"Ferry Window Hack","ids":["1344485802076021_122131400619474000"]},"9913":{"title":"Central Park Fall Title","ids":["1344485802076021_122134857537474000","1344485802076021_122136779019474000","1344485802076021_122137217085474000"]},"9914":{"title":"Rainy Midtown Plan","ids":["1344485802076021_122134857537474000","1344485802076021_122136779019474000","1344485802076021_122137217085474000"]},"9935":{"title":"Times Square Blue Hour","ids":["1344485802076021_122128327599474000","1344485802076021_122136463515474000","1344485802076021_122137346937474000","1344485802076021_122130381171474000","1344485802076021_122134379043474000"]},"9944":{"title":"Ferry Sunset Playbook","ids":["1344485802076021_122131400619474000"]},"9950":{"title":"Wrigleyville Game Day Eats","ids":["831080826745798_122151780369022170","831080826745798_122152169805022170"]}}''')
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
    assert len(CANDIDATES)==18 and len({i for v in CANDIDATES.values() for i in v['ids']})==13
    assert matching([[0,1],[0]],0,set())==2
    assert matching([[0],[0]],0,set())==1
    x={'attachments':{'data':[{'media_type':'photo','media':{'image':{'src':'x'}}}]}}
    assert ordered_media(x)==(['photo'],['x'],False)
    assert title_overlap('Ferry sunset plan','Ferry Sunset')==(2,3)
    print('ISSUE4630_ALBUM13_FIXTURE_PASS')
def main():
    import requests
    from dotenv import dotenv_values
    env=dotenv_values(Path.cwd()/'Services'/'pipeline-runner'/'service'/'.env');need(str(env.get('SUPABASE_URL') or '').rstrip('/')==PROJECT and env.get('SUPABASE_SERVICE_ROLE_KEY'),'canonical_source');key=env['SUPABASE_SERVICE_ROLE_KEY']
    with requests.Session() as s:
        h=s.get('http://127.0.0.1:3350/health',timeout=15).json();need(h.get('ok') is True and h.get('studio_write_source')==h.get('studio_runner_output_read_source')=='supabase','health')
        COUNTS['db_calls']=1
        with s.get(PROJECT+'/rest/v1/engagement_settings',headers={'apikey':key,'Authorization':'Bearer '+key},params={'select':'airtable_record_id,name:payload->>Setting_Name,source:payload->>source,active:payload->>Active,value:payload->>Setting_Value','airtable_record_id':'in.('+','.join(SETTINGS.values())+')','limit':6},timeout=20,allow_redirects=False) as r:
            need(r.status_code==200 and len(r.content)<=32*1024,'settings_read');COUNTS['db_bytes']=len(r.content);rows=r.json();COUNTS['db_rows']=len(rows)
        v={};names={rid:n for n,rid in SETTINGS.items()}
        for row in rows:
            n=names.get(row['airtable_record_id']);need(n and row['name']==n and row['source']=='pipeline' and str(row['active']).lower()=='true' and n not in v and row['value'],'credential_identity');v[n]=row['value']
        need(set(v)==set(SETTINGS),'credential_cardinality')
        def graph(url,token,params=None):
            p=urlsplit(url);need(p.scheme=='https' and p.hostname=='graph.facebook.com' and not p.username and not p.password,'provider_host')
            COUNTS['graph_gets']+=1;need(COUNTS['graph_gets']<=4,'graph_budget')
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
        print('ISSUE4630_ALBUM13_OUTCOME='+json.dumps({'outputs':sorted(map(int,all_results)),'results':all_results,'coverage':account_summaries,'db':COUNTS,'provider_writes':0,'output_writes':0,'retry_authorized':False,'nonpublication_proved':False},separators=(',',':')),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();selftest()
    if not a.self_test:main()
