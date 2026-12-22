"""Prepare content-addressed, exact original LA media candidates for held video rework.
No output updates, render dispatch, publication, scheduling or approval.
The existing revision admission workflow must bind the verified candidate media.
"""
import argparse,base64,hashlib,importlib.util,io,json,os,sys
from pathlib import Path
TARGETS=json.loads(r'''[{"id":"1lDD-SJIKABPgHG-qYWANggn4H5R-SH6M","name":"Los-Angeles-Venice-Canals-12.jpeg","bytes":2852115,"sha256":"d9d38aa6a150a4db92f75a505dbd7c5a402a6c41bdee9cf8a4fdeb2beda40d7b","record":"recoHsPELqNrUVW4a","family":"Venice","request":"recTdRt2oiZUmL21V","catalog_name":"Los Angeles Venice Canals 12"},{"id":"1YlgkHp-kpRcpZ3bDlRVz-F0p70MTSDU_","name":"Los-Angeles-Venice-Canals-11.jpeg","bytes":5524981,"sha256":"9d85630c7d2b297cb887474a70c4d7f784309447c8cadeb77ffecb0a81b2c75f","record":"recgLdyGGZOFvksom","family":"Venice","request":"recTdRt2oiZUmL21V","catalog_name":"Los Angeles Venice Canals 11"},{"id":"1KMdC3yJwssaHhaeAM5Tzb57Y41Rw34m5","name":"Los-Angeles-Venice-Canals-10.jpeg","bytes":9945862,"sha256":"c6b07d2766e5675fd8c1da06a18b00ff6ce75f1eee6c4e4c434952e6cd3af083","record":"recVWP3x44kUwvO5q","family":"Venice","request":"recTdRt2oiZUmL21V","catalog_name":"Los Angeles Venice Canals 10"},{"id":"1JoOYsk0vGNrYhpXChB0MCFWlZMjrQs-y","name":"Los-Angeles-Venice-Canals-9.jpeg","bytes":2646614,"sha256":"cdd598718dfca5f79d99800bd59b65b48c06d92d5c71185bb3269aa55ecd420f","record":"recniKMqVxjfFK4Pr","family":"Venice","request":"recTdRt2oiZUmL21V","catalog_name":"Los Angeles Venice Canals 9"},{"id":"1kU8xATKwHFDYnnP1u30jXSKs1qilJoUd","name":"Los-Angeles-Venice-Canals-8.jpeg","bytes":15898022,"sha256":"a5e4fd582d7add3747ea8b795f5d1f00705053a99334f599c04721e1bfda3afa","record":"rec9nE4iz4KdZhNdm","family":"Venice","request":"recTdRt2oiZUmL21V","catalog_name":"Los Angeles Venice Canals 8"},{"id":"1qaKeOoJyXln9IOFx6Aij-1Xic_bS_Q5K","name":"Los-Angeles-Venice-Canals-7.jpeg","bytes":7459364,"sha256":"5c64e6c92af49777ec9bb6f4c546464730df12149067c00d942a2d8096157029","record":"recIZvRX6e0z9tSH5","family":"Venice","request":"recTdRt2oiZUmL21V","catalog_name":"Los Angeles Venice Canals 7"},{"id":"1iSnu0kEtJgwDWe3pjwaSzN0sdTF2K2dV","name":"Los-Angeles-Venice-Canals-6.jpeg","bytes":3136608,"sha256":"7e48b3f35185825a4ed8c1716d1fd4a6965c02d05a99fd87a57b4a0c8daf5fd8","record":"recc9vczyy5uMMUwk","family":"Venice","request":"recTdRt2oiZUmL21V","catalog_name":"Los Angeles Venice Canals 6"},{"id":"1k4z8Zb1N8nFzjffvS-cUStGAiLL4jfWO","name":"Los-Angeles-Venice-Canals-5.jpeg","bytes":8905234,"sha256":"73fb56624d4c768513967af163c6c813f47e82cb0b21536f039e9bc35c32dfa1","record":"recS3oCn7gIOJ8kud","family":"Venice","request":"recTdRt2oiZUmL21V","catalog_name":"Los Angeles Venice Canals 5"},{"id":"1HCVaKptLUAKLrUPjU6Pkc3dmRGry6mi4","name":"Los-Angeles-Venice-Canals-4.jpeg","bytes":6256950,"sha256":"8f6208d198ff068fe046462645d6e164f5a4bd6938d479d93d7ff8c9f2e40585","record":"recxxcSYu0fACyHie","family":"Venice","request":"recTdRt2oiZUmL21V","catalog_name":"Los Angeles Venice Canals 4"},{"id":"1emtobdW01d2YvkS2GCiGtd4CYaaUqPrW","name":"Los-Angeles-Venice-Canals-3.jpeg","bytes":2701863,"sha256":"b6e405efa90f0b528fd0f377d345c15dcc369014b17bb054af8dea9079fb2dd4","record":"reckfQETr7rYWzeC4","family":"Venice","request":"recTdRt2oiZUmL21V","catalog_name":"Los Angeles Venice Canals 3"},{"id":"1neyDsw7QrtCifptkwXehNqy3hfu8Fq-_","name":"Echo-Park-20.webp","bytes":697526,"sha256":"369f1d5eb8ba7007cb2428be68eae683985e842d631d842b9e96ed112d5fc9ae","record":"reclgHudgyjh9PSYO","family":"Echo","request":"recDcsvN9hM2YGrF2","catalog_name":"Echo Park 20"},{"id":"15hAA-ggE4QNOGSb9Z2pEt_dr8qt-6rIZ","name":"Echo-Park-19.jpg","bytes":1414328,"sha256":"b32079f4133e829a0ddaed7989670aff522aea4fe4265deffdf63d43ba24fe19","record":"recC3gk2HImc4Ejh0","family":"Echo","request":"recDcsvN9hM2YGrF2","catalog_name":"Echo Park 19"},{"id":"1HdnMZ3PflGoKWd9aMpLVOXLOSXQ-xof3","name":"Echo-Park-14.webp","bytes":204560,"sha256":"1fcb2cafb142171a5d6339cd58c5cb91e42cc8ef7715473aab87c6879fcfc1e0","record":"recxALG4pEa7wO98B","family":"Echo","request":"recDcsvN9hM2YGrF2","catalog_name":"Echo Park 14"},{"id":"1Qqs28UsyDMDRUX8RvtoekchCqsPTEmn2","name":"Echo-Park-6.jpg","bytes":173495,"sha256":"4276b3069fa3ae98a7819ec305ac8de614b821af26c8f82f4fc12df3662337a2","record":"rec9S63alkMVBq1Nn","family":"Echo","request":"recDcsvN9hM2YGrF2","catalog_name":"Echo Park 6"}]''')
OUTPUTS=json.loads(r'''[[10796,"recTVyRzJFB9ZzJzK","26a0acf9-6922-49b9-ad14-55044c9569c0"],[10797,"recvhqYrMfAFBIntZ","26a0acf9-6922-49b9-ad14-55044c9569c0"],[10798,"recXR2YH9OgDc74gO","26a0acf9-6922-49b9-ad14-55044c9569c0"],[10799,"reczqX7ld3D9ahVrT","26a0acf9-6922-49b9-ad14-55044c9569c0"],[10794,"recgUcGLy1Ep3CpGH","6536e130-0b1d-48fd-999e-bc210955853b"],[10806,"recsnaD0cpxlyGMZS","6536e130-0b1d-48fd-999e-bc210955853b"],[10807,"recT4GaFiBYbJHcyT","6536e130-0b1d-48fd-999e-bc210955853b"],[10808,"recijHHakl6aez5b6","6536e130-0b1d-48fd-999e-bc210955853b"]]''')
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
PROFILE="aa4b857d-e588-46aa-97ba-77cdd3c25dff"
CAT_PROFILE="recF7UAn0LkMZZrWZ"
def need(ok,reason):
    if not ok: raise RuntimeError(reason)
def fixture():
    need(len(TARGETS)==14 and len({t['id'] for t in TARGETS})==14 and len({t['record'] for t in TARGETS})==14,'source_scope')
    need(sum(t['family']=='Venice' for t in TARGETS)==10 and sum(t['family']=='Echo' for t in TARGETS)==4,'source_family_scope')
    need(len(OUTPUTS)==8 and len({x[0] for x in OUTPUTS})==8,'output_scope')
    need(all(0<t['bytes']<=20_000_000 and len(t['sha256'])==64 for t in TARGETS),'source_budget')
    print('LA_STAGE_FIXTURE_PASS')
def main(qualifier):
    import requests
    from PIL import Image,ImageOps,ImageFilter,ImageDraw
    from dotenv import load_dotenv
    base=Path.cwd()/'Services'/'pipeline-runner'/'service'
    load_dotenv(base/'.env',override=False);sys.path.insert(0,str(base))
    if not os.environ.get('PORT','').strip():os.environ['PORT']='3350'
    from studio_produce import workload_governor as g
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    spec=importlib.util.spec_from_file_location('qualification',qualifier);q=importlib.util.module_from_spec(spec);spec.loader.exec_module(q)
    need(os.environ['SUPABASE_URL'].rstrip('/')==PROJECT,'canonical_project')
    key=os.environ['SUPABASE_SERVICE_ROLE_KEY'];headers={'apikey':key,'Authorization':'Bearer '+key}
    m={'db_calls':0,'db_rows':0,'db_bytes':0,'drive_bytes':0,'cdn_gets':0,'candidate_uploads':0}
    def safe():need(g.enabled() and not g.recovery_read_only_active() and not g.circuit_open(),'governor_unavailable')
    def lookup(table,field,ids,projection):
        safe();m['db_calls']+=1;need(m['db_calls']<=2,'db_call_budget')
        with requests.get(PROJECT+'/rest/v1/'+table,headers=headers,params={field:'in.('+','.join(map(str,ids))+')','select':projection,'limit':len(ids)+1},timeout=25,allow_redirects=False) as r:
            need(r.status_code==200 and len(r.content)<=32768,'bounded_read_failed')
            rows=r.json();need(len(rows)==len(ids),'exact_lookup_cardinality');m['db_rows']+=len(rows);m['db_bytes']+=len(r.content)
        return {x[field]:x for x in rows}
    health=requests.get('http://127.0.0.1:3350/health',timeout=15).json()
    need(health.get('ok') is True and health.get('studio_write_source')==health.get('studio_runner_output_read_source')=='supabase','canonical_runner')
    with g.resource_slot('recovery_media_stage',key='issue4874-la-corrected-video-candidates',limit=1,wait_seconds=0):
        rows=lookup('platform_outputs','output_number',[o[0] for o in OUTPUTS],'output_number,airtable_record_id,content_item_id,content_profile_id,do_not_publish,auto_publish_enabled,published_at,platform_post_url,scheduled_post_date,studio_scheduled_at,output_status,repair:error_messages->Studio_LA_Media_Mismatch_Repair')
        for n,rec,parent in OUTPUTS:
            row=rows[n]
            need(row['airtable_record_id']==rec and row['content_item_id']==parent and row['content_profile_id']==PROFILE and row['do_not_publish'] is True and row['auto_publish_enabled'] is False and not any(row[x] for x in ('published_at','platform_post_url','scheduled_post_date','studio_scheduled_at')) and row['output_status'] in ('Ready for Review','Changes Requested') and isinstance(row['repair'],dict),'incident_scope_changed')
        assets=lookup('media_assets','airtable_record_id',[t['record'] for t in TARGETS],'airtable_record_id,asset_name,google_drive_file_id,active,do_not_use,asset_status,asset_role,rights:metadata->>rights_status,profile:metadata->>content_profile_airtable_id')
        for t in TARGETS:
            a=assets[t['record']]
            need(a['asset_name']==t['catalog_name'] and a['google_drive_file_id']==t['id'] and a['active'] is True and a['do_not_use'] is False and a['asset_status']=='Available' and a['asset_role']=='Raw Photo' and a['rights']=='Owned' and a['profile']==CAT_PROFILE,'source_catalog_changed')
        drive=GoogleDriveClient();up=R2UploadClient();proof=[]
        sheet=Image.new('RGB',(750,825),'white');draw=ImageDraw.Draw(sheet)
        for i,t in enumerate(TARGETS):
            safe();q.owner(drive,t['id']);b,_=drive.download_file(t['id'],timeout=90);m['drive_bytes']+=len(b)
            need(len(b)==t['bytes'] and hashlib.sha256(b).hexdigest()==t['sha256'] and m['drive_bytes']<=100_000_000,'original_bytes_changed')
            with Image.open(io.BytesIO(b)) as im:
                need(im.format in ('JPEG','WEBP') and min(im.size)>=720 and im.width*im.height<=100_000_000,'source_geometry')
                orig=list(im.size);im=ImageOps.exif_transpose(im).convert('RGB')
                # Maintain the whole image rather than amputating canals or swans.
                back=ImageOps.fit(im,(1080,1920),method=Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(30))
                front=ImageOps.contain(im,(1080,1920),method=Image.Resampling.LANCZOS)
                back.paste(front,((1080-front.width)//2,(1920-front.height)//2))
                thumb=back.copy();thumb.thumbnail((140,245));sheet.paste(thumb,((i%5)*150+5,(i//5)*275+25))
                draw.text(((i%5)*150+5,(i//5)*275+5),t['family']+' '+t['name'].split('-')[-1].split('.')[0],fill='black')
                buf=io.BytesIO();back.save(buf,format='JPEG',quality=92,optimize=True);data=buf.getvalue()
            sha=hashlib.sha256(data).hexdigest();need(0<len(data)<=4_000_000,'candidate_size')
            key=up.preview_key(t['request'],'RECOVERY-4874-'+sha,'.jpg')
            need(key==f"studio/previews/item4/{t['request']}/RECOVERY-4874-{sha}.jpg",'preview_namespace')
            url=up.preview_url(key);need(url=='https://media.chicagoshining.com/'+key,'preview_authority')
            up.put_object(key,data,'image/jpeg');m['candidate_uploads']+=1
            with requests.get(url,stream=True,timeout=(5,25),allow_redirects=False) as res:
                need(res.status_code==200 and res.headers.get('Content-Type','').split(';')[0].lower()=='image/jpeg','candidate_readback_http')
                buf=bytearray()
                for chunk in res.iter_content(65536):
                    buf.extend(chunk);need(len(buf)<=4_000_000,'candidate_readback_size')
            m['cdn_gets']+=1;need(hashlib.sha256(buf).hexdigest()==sha,'candidate_readback_hash')
            proof.append({'family':t['family'],'record':t['record'],'raw_drive_id':t['id'],'original_sha256':t['sha256'],'original_dimensions':orig,'url':url,'sha256':sha,'bytes':len(data),'dimensions':[1080,1920]})
        sheet.thumbnail((600,660));out=io.BytesIO();sheet.save(out,format='JPEG',quality=33)
        need(out.tell()<=48000,'contact_sheet_budget')
        print('LA_STAGE_CONTACT='+base64.b64encode(out.getvalue()).decode(),flush=True)
        print('LA_STAGE_PROOF='+json.dumps({'images':proof,'metrics':m,'output_writes':0,'provider_writes':0,'render_dispatches':0,'approval_actions':0,'schedule_actions':0,'publishing_authorized':False},separators=(',',':')),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--qualifier');p.add_argument('--self-test',action='store_true');a=p.parse_args();fixture()
    if not a.self_test:main(a.qualifier)
