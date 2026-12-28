"""Source plans only. Preserve original slides and all provider holds. No dispatch or approval."""
import argparse,datetime as dt,hashlib,importlib.util,io,json,os,sys
from pathlib import Path
from urllib.parse import urlencode
LIMITS={'calls':8,'rows':19,'bytes':131072}
METRICS={'calls':0,'rows':0,'bytes':0}
def need(x,m):
    if not x:raise RuntimeError(m)
def compact(x):return json.dumps(x,ensure_ascii=False,separators=(',',':'))
def instant(s):return dt.datetime.fromisoformat(s.replace('Z','+00:00'))
def md5(s):return hashlib.md5((s or '').encode()).hexdigest()
def load(name,p):
    s=importlib.util.spec_from_file_location(name,p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
PLANS=json.loads(r'''[
  {
    "n": 9037,
    "title": "Hudson River waterfront views",
    "caption": "Sailboats, glass towers and a skyline reflected in the Hudson. Which view would make you stop along the waterfront?",
    "tags": "#HudsonRiver #NYCWaterfront #Manhattan #NYShining",
    "images": [
      {
        "name": "Hudson-River-7",
        "rid": "reckvharVk2tNoqhK",
        "fid": "1DIQTqWms9suI1Bw1uEhGm-6J3CGzn-pf",
        "subjects": "Hudson River, Manhattan skyline, piers, boats, waterfront buildings",
        "sha": "4690a68ad002a8407078c1e3d5b69d75b796ddc1eaa45516832530417d5df710",
        "bytes": 358778
      },
      {
        "name": "Hudson-River-10",
        "rid": "recefAiFFYre581vY",
        "fid": "1gpVcr7S52EaPB3FBUXOzEYKA5P6oPjUD",
        "subjects": "skyscrapers, waterfront, river, sailboats, boats, cranes, modern glass buildings, skyline",
        "sha": "be0c583d28990437ba2e6bfbea3779239e95b0bb329d8fba3355acbefff5d311",
        "bytes": 545467
      },
      {
        "name": "Hudson-River-8",
        "rid": "recaakTmEQpm1U72H",
        "fid": "1hxf_cKDxRawW6R2kHLOqd45Q1m0QcOy3",
        "subjects": "skyline, skyscrapers, waterfront, river, building reflections",
        "sha": "c3c06a2c73285f1883a7e0403bff2b2d03b527e9dacba83885cf53b0772aef9a",
        "bytes": 322033
      },
      {
        "name": "Hudson-River-9",
        "rid": "recekqYlCDBd5kgOf",
        "fid": "1faREh_bfunuvyxJ0gDpk4BThTpTvrJLn",
        "subjects": "skyline, skyscrapers, One World Trade Center, river, waterfront, city lights",
        "sha": "cbaf8be3a7d15a1ef99df9bbc744ff820a74216f3a8157552576cb0e72890af8",
        "bytes": 340831
      }
    ]
  },
  {
    "n": 9051,
    "title": "Along the High Line",
    "caption": "Follow the old rails through grasses and flowers, past benches and rooftops, to a view of the Hudson. Which stretch of the High Line is your favorite?",
    "tags": "#HighLine #NYCParks #Manhattan #NYShining",
    "images": [
      {
        "name": "NYC-Highline-6",
        "rid": "rec9MdgGviNt4XQ15",
        "fid": "1YpuC4YRSAuijSPxCw8xkV5I3hj8kYtpe",
        "subjects": "railway tracks, people, buildings, plants, walkway, benches",
        "sha": "be71aa29eda42dfa3c856ef6212c30bf26a51974e2204fc8462ad7b98b564832",
        "bytes": 355053
      },
      {
        "name": "NYC-Highline-1",
        "rid": "recAt688oKcrtDX5f",
        "fid": "1yTfHSdZ-VMuDmhg2mNrw9kVDNvcoFyhT",
        "subjects": "High Line, flowers, urban buildings, street, railing, sky",
        "sha": "1d1f265dba371aa811ea68ee939ec014a3a602eb4f328b4a3331a86d96c4bdd0",
        "bytes": 392318
      },
      {
        "name": "NYC-Highline-7",
        "rid": "rec146XaoicJSyx3N",
        "fid": "1dSlAieeDpC7yvX2etqhSd_YwRGHAKSer",
        "subjects": "elevated park walkway, buildings, railings, people (unidentifiable), ornamental grasses",
        "sha": "23565564ccc5b605843f92ca7a696f0297475b19a1e5841d40f9dd673490e7ee",
        "bytes": 548579
      },
      {
        "name": "NYC-Highline-10",
        "rid": "rec3QvYBI68qbQB6x",
        "fid": "1n_TQ6NuHDP2jbx8cdqsVBqJ69KRbGJcr",
        "subjects": "elevated park, walkway, benches, plants, modern buildings, glass facade",
        "sha": "6821aa8806d8b907f779c129743a62c4d5369ad9782b6daddfdd924a970174df",
        "bytes": 360029
      },
      {
        "name": "NYC-Highline-5",
        "rid": "rec3lzTlHzzvO4N9H",
        "fid": "1izjWBwBaijNXCptami0dO36fMfc_kSwn",
        "subjects": "park, elevated walkway, plants, buildings, people",
        "sha": "60d9cd396fa3a2b674a3993d4947c6806dab09161584919e6dbf8dbb41a549f4",
        "bytes": 541005
      },
      {
        "name": "NYC-Highline-9",
        "rid": "rec0eAZXvaxLIO3rx",
        "fid": "1XoFjVmpql89Xu-GELdORORt-bx2dZQ6V",
        "subjects": "elevated park walkway, old rail tracks, skyscrapers, benches, pedestrians",
        "sha": "d4193141482a853b0093fa94e2d0369f466dc83274a53d1c674f999dc10f1cce",
        "bytes": 490510
      },
      {
        "name": "NYC-Highline-8",
        "rid": "rec5b7wvjeXs0lBpY",
        "fid": "1P1_dDWkkupETekT5hPXk5HGC12YMRh1Z",
        "subjects": "High Line, city buildings, pedestrians, streets, rooftops",
        "sha": "fa451aaacb5e636b88eea5d8b3c81602815ca8fa22907f16715974a382f306a4",
        "bytes": 402652
      },
      {
        "name": "NYC-Highline-3",
        "rid": "rec1FjO82dE1F2Ll0",
        "fid": "1933S3AWFUiRNh0USoz0tok2tpgZP4g_w",
        "subjects": "cityscape, High Line, Hudson River, buildings, streets, skyline, waterfront, sunset sky",
        "sha": "beb0b6fb92d9c4106e3e79f5f60013af980a9d605ee7eb6e50b53012124dd5a9",
        "bytes": 415366
      }
    ]
  },
  {
    "n": 9875,
    "title": "Brooklyn Bridge from four angles",
    "caption": "Start with the full span, then look closer at the stone towers and the lines of the cables. Swipe through to see the arches lit up.",
    "tags": "#BrooklynBridge #EastRiver #NYCArchitecture #NYShining",
    "images": [
      {
        "name": "Brooklyn-Bridge-6",
        "rid": "recAsF9yu8S5A1Ezq",
        "fid": "12t8H_8Z2brmWOMAmm72rJ5cpV0TbVELv",
        "subjects": "Brooklyn Bridge, stone bridge tower, suspension cables, East River, Manhattan skyscrapers, wate",
        "sha": "84ed70221a61eb2618989d810dd5f48397198c382ae05689f5fc9a52fea7dbd6",
        "bytes": 494537
      },
      {
        "name": "Brooklyn-Bridge-4",
        "rid": "recAEzYkErmqln40x",
        "fid": "1MPcgvivpc5c_cZz3Sf8i4Ag5lFT28nwc",
        "subjects": "Brooklyn Bridge tower, stone bridge architecture, suspension cables, American flag, blue sky, f",
        "sha": "9b2b26bc2652391dab21cb704a5f6d9c7d956e04e82d8dae9922b3da582b8754",
        "bytes": 703681
      },
      {
        "name": "Brooklyn-Bridge-11",
        "rid": "recYc2ARswYSn4ojX",
        "fid": "1mI425AXufWCuVecDkGwiIpzCVLT140rP",
        "subjects": "Brooklyn Bridge, Lower Manhattan skyline, One World Trade Center, East River, ice on water, cit",
        "sha": "a973fe26122bcda565899bb3c6709fa5fa8f8ef7786e73c383453ec841b8ef1d",
        "bytes": 288774
      },
      {
        "name": "Brooklyn-Bridge-8",
        "rid": "recFkVUdMurWRWMP0",
        "fid": "1PCqFBuUbLGo9g60RrtuXEyEX0A_Ok8te",
        "subjects": "Brooklyn Bridge stone tower, bridge suspension cables, illuminated arches, pedestrian walkway, ",
        "sha": "f02f8d369b002b44f1652243331f483880eabbe8066469646d0dc26cd6916f9a",
        "bytes": 259019
      }
    ]
  }
]''')
def selftest():
    need({p['n']:len(p['images']) for p in PLANS}=={9037:4,9051:8,9875:4},'scope')
    need(len({a['sha'] for p in PLANS for a in p['images'] if len(a['sha'])==64})==16,'duplicates')
    need(all(len(p['tags'].split())<=5 for p in PLANS),'tags')
def main(q):
    import requests
    from dotenv import load_dotenv
    from PIL import Image
    base=Path.cwd()/'Services'/'pipeline-runner'/'service';load_dotenv(base/'.env',override=False);q.bootstrap_port();sys.path.insert(0,str(base))
    need(os.environ['SUPABASE_URL'].rstrip('/')==q.PROJECT,'canonical_project')
    from integrations.google_drive import GoogleDriveClient
    from studio_produce import workload_governor as governor
    def allowed():need(governor.enabled() and not governor.recovery_read_only_active() and not governor.circuit_open(),'governor_unavailable')
    def tally(res,cap):
        need(res.ok,'read_failed')
        METRICS['bytes']+=len(res.content);v=res.json();need(isinstance(v,list) and len(v)<=cap,'response_budget')
        METRICS['rows']+=len(v);need(all(METRICS[k]<=LIMITS[k] for k in LIMITS),'db_budget');return v
    key=os.environ['SUPABASE_SERVICE_ROLE_KEY'];headers={'apikey':key,'Authorization':'Bearer '+key}
    def read(table,params,cap):
        allowed();METRICS['calls']+=1
        with requests.get(q.PROJECT+'/rest/v1/'+table,params={**params,'limit':cap+1},headers=headers,timeout=25,allow_redirects=False) as res:return tally(res,cap)
    with governor.resource_slot('recovery_media_stage',key='issue4630-three-held-plans',limit=1,wait_seconds=0):
        rows=read('platform_outputs',{'output_number':'in.(9037,9051,9875)','select':'output_number,airtable_record_id,selected_clip_count,updated_at','platform_output_type':'eq.Instagram Carousel','do_not_publish':'eq.true','auto_publish_enabled':'eq.false','published_at':'is.null','output_status':'eq.In Production'},3)
        need({r['airtable_record_id'] for r in rows}=={'recRBQgb6cTewTJvv','rectaRkYWdWj1DJou','recDqAoP8BCeQfKKu'},'scope')
        allimages=[a for p in PLANS for a in p['images']]
        assets=read('media_assets',{'airtable_record_id':'in.('+','.join(a['rid'] for a in allimages)+')','active':'eq.true','asset_status':'eq.Available','do_not_use':'eq.false','select':'airtable_record_id,google_drive_file_id,rights:metadata->>rights_status,profile:metadata->>content_profile_airtable_id'},16)
        need({(r['airtable_record_id'],r['google_drive_file_id']) for r in assets if r['rights']=='Owned' and r['profile']=='recgtK8Z7eNADNtVy'}=={(a['rid'],a['fid']) for a in allimages},'assets')
        g=GoogleDriveClient();verified={};pixels=set()
        for p in PLANS:
            target=next(r for r in rows if r['output_number']==p['n'])
            need(target['selected_clip_count']==len(p['images']),'count')
            for a in p['images']:
                allowed();q.owner(g,a['fid']);data,mime=g.download_file(a['fid'],timeout=60)
                need(len(data)==a['bytes'] and q.sha(data)==a['sha'] and mime=='image/jpeg','changed')
                with Image.open(io.BytesIO(data)) as im:
                    im.load();need(im.width*5==im.height*4,'ratio');pixels.add(q.sha(im.convert('RGB').tobytes()))
            verified[p['n']]=len(p['images'])
        need(len(pixels)==16,'duplicate_pixels')
        print('ISSUE4630_NYC_PLANS_OUTCOME='+compact(dict(verified=verified,writes=0,db=METRICS,status='held_pending_provider_and_editorial_review',targets=rows)),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--qualifier');p.add_argument('--self-test',action='store_true');a=p.parse_args();selftest()
    if not a.self_test:main(load('qualification',a.qualifier))
