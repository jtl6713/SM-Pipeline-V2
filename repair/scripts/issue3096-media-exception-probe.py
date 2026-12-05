"""Measure exact #3096 exceptions; only four immutable original-master CDN copies.
No canonical writes, approval, schedule, holds or provider operations.
"""
import argparse,hashlib,importlib.util,io,json,os,re,subprocess,sys,tempfile
from pathlib import Path

COPY={3462,4667,10969,11162}
VIDEO={1767,3462,4667,4669,4671,4672,4800,4899,4911,4923,4929,4935,5142,5197,5798,5846,5919,6083,6095,6096,6164,6176,10969,11162}
GALLERY={8221,10074,10103,10124,10394,10397,10398,10425,10477,10573,10574,10579,10588,10590,10597,10599,10617,10935}

def measure(path):
    v=json.loads(subprocess.run(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(path)],capture_output=True,check=True,timeout=30).stdout)
    streams=[s for s in v['streams'] if s['codec_type']=='video']
    assert len(streams)==1,'single_video_required'
    s=streams[0]
    cmd=['ffmpeg','-v','info','-xerror','-nostdin','-i',str(path),'-map','0:v:0','-map','0:a?','-af','volumedetect','-f','null','-']
    decoded=subprocess.run(cmd,capture_output=True,check=True,timeout=120)
    volume=re.search(rb'mean_volume:\s*(-?[0-9.]+) dB',decoded.stderr)
    return {'seconds':float(v['format']['duration']),'width':s['width'],'height':s['height'],'frames':s.get('nb_frames'),'fps':s.get('avg_frame_rate'),'audio_streams':sum(x['codec_type']=='audio' for x in v['streams']),'mean_db':float(volume[1]) if volume else None,'full_decode':True}

def selftest():
    assert len(VIDEO)==24 and len(GALLERY)==18 and not VIDEO&GALLERY and COPY<=VIDEO
    for n in COPY:
        key=f'publish/issue3096-original-master/{n}/'+('a'*64)+'.mp4'
        assert re.fullmatch(r'publish/issue3096-original-master/[0-9]+/[a-f0-9]{64}\.mp4',key)
    print('ISSUE3096_MEDIA_PROBE_SELFTEST=PASS')

def main(a):
    from dotenv import load_dotenv
    base=Path.cwd()/'Services'/'pipeline-runner'/'service'
    load_dotenv(base/'.env',override=False)
    if not os.getenv('PORT','').strip():os.environ['PORT']='3350'
    sys.path.insert(0,str(base))
    spec=importlib.util.spec_from_file_location('qualification',a.qualifier)
    q=importlib.util.module_from_spec(spec);spec.loader.exec_module(q)
    q.require(os.environ['SUPABASE_URL'].rstrip('/')==q.PROJECT,'wrong_project')
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    from PIL import Image
    q.require(enabled() and not recovery_read_only_active() and not circuit_open(),'governor_unavailable')
    import requests
    h=requests.get('http://127.0.0.1:3350/health',timeout=15).json()
    q.require(h.get('ok') is True and h.get('studio_write_source')=='supabase','canonical_runner_unverified')
    targets=json.loads(Path(a.manifest).read_text())['targets']
    targets=[t for t in targets if t['output'] in VIDEO|GALLERY]
    q.require(len(targets)==42,'fixed_scope_changed')
    outcomes=[];g=GoogleDriveClient()
    with resource_slot('recovery_media_stage',key='issue3096-media-exceptions',limit=1,wait_seconds=0):
        for t in targets:
            result={'output':t['output'],'record_id':t['record_id'],'verified':False}
            try:
                q.require(not recovery_read_only_active() and not circuit_open(),'governor_unavailable')
                r=q.one('platform_outputs',{'airtable_record_id':'eq.'+t['record_id']})
                p=q.one('content_profiles',{'id':'eq.'+r['content_profile_id']},'id,airtable_record_id')
                approved=q.preflight(r,t,p['airtable_record_id'],q.stamp(q.qualification_clock()))
                parent=q.one('content_items',{'id':'eq.'+r['content_item_id']},'id,airtable_record_id,extras')
                result.update(updated_at=r['updated_at'],approval=approved,ratio=r.get('aspect_ratio'),manifest_ratio=(r.get('selected_assets') or {}).get('aspect_ratio'),parent_seconds=parent.get('extras',{}).get('Content_Duration'))
                if t['output'] in VIDEO:
                    fid=q.drive_id(r['final_file_url']);q.owner(g,fid,approved)
                    data,mime=g.download_file(fid,timeout=90)
                    q.require(str(mime).startswith('video/') and 128<len(data)<=128*1024*1024,'original_video_invalid')
                    digest=q.sha(data)
                    with tempfile.TemporaryDirectory() as td:
                        path=Path(td)/'original.mp4';path.write_bytes(data)
                        result.update(measure(path),sha256=digest,drive_id=fid,bytes=len(data))
                    public=r.get('publish_asset_url') or r.get('studio_preview_url')
                    if public:result['public_matches_original']=q.sha(q.cdn(public))==digest
                    if t['output'] in COPY:
                        q.require(result['width']*16==result['height']*9,'copy_original_geometry_invalid')
                        if t['output'] in {10969,11162}:
                            q.require((r.get('selected_assets') or {}).get('aspect_ratio')=='9:16','original_ratio_not_planned')
                        latest=q.one('platform_outputs',{'airtable_record_id':'eq.'+t['record_id']})
                        q.require(all(latest.get(k)==r.get(k) for k in q.CAS),'canonical_revision_changed')
                        key=f'publish/issue3096-original-master/{t["output"]}/{digest}.mp4'
                        R2UploadClient().put_object(key,data,'video/mp4')
                        url='https://media.chicagoshining.com/'+key
                        q.require(q.sha(q.cdn(url))==digest,'staged_copy_hash_mismatch')
                        result['staged_identical_url']=url
                else:
                    from urllib.parse import urlencode
                    slides=q.request('carousel_slides?'+urlencode({'deleted_from_carousel':'eq.false','fields->PO_Output_ID':'cs.'+json.dumps([r['output_number']]),'select':'airtable_record_id,current_order,fields','order':'current_order.asc,airtable_record_id.asc','limit':'24'}))
                    clips=(r.get('selected_assets') or {}).get('selected_clips') or []
                    result.update(selected_count=r.get('selected_clip_count'),image_count=r.get('image_count'),clips=len(clips),linked_slides=len(slides))
                    sources=[]
                    for index,c in enumerate(clips,1):
                        family=c.get('mediaAssetRecordId') or c.get('media_asset_record_id');fid=c.get('googleDriveFileId') or c.get('google_drive_file_id')
                        asset=q.one('media_assets',{'airtable_record_id':'eq.'+str(family)},'airtable_record_id,active,do_not_use,google_drive_file_id,metadata')
                        m=asset.get('metadata') or {}
                        q.require(asset.get('active') is True and asset.get('do_not_use') is False and m.get('rights_status')=='Owned' and m.get('content_profile_airtable_id')==p['airtable_record_id'],'source_rights_unverified')
                        # Prepared platform-variant Drive identity may differ from the original master.
                        q.owner(g,fid,approved)
                        url=c.get('url') or c.get('src');data=q.cdn(url)
                        with Image.open(io.BytesIO(data)) as im:im.verify()
                        with Image.open(io.BytesIO(data)) as im:
                            im.load();q.require(im.size==(1080,1350),'gallery_geometry_invalid')
                        slide=slides[index-1] if index<=len(slides) else None
                        sf=slide['fields'] if slide else {}
                        sources.append({'order':index,'family':family,'drive_id':fid,'sha256':q.sha(data),'url':url,'asset_master_matches_variant':asset.get('google_drive_file_id')==fid,'slide_id':slide['airtable_record_id'] if slide else None,'slide_drive_matches':q.drive_id(sf['Asset_4x5_File_URL'])==fid if sf.get('Asset_4x5_File_URL') else False,'slide_url_matches':sf.get('Final Image URL')==url,'final_approved':sf.get('Review Status')=='Final Approved'})
                    result['sources']=sources
                latest=q.one('platform_outputs',{'airtable_record_id':'eq.'+t['record_id']})
                q.require(all(latest.get(k)==r.get(k) for k in q.CAS),'canonical_revision_changed')
                result['verified']=True
            except Exception as e:
                result['reason']=str(e) if isinstance(e,(ValueError,AssertionError)) and re.fullmatch('[a-z_]+',str(e)) else type(e).__name__
            outcomes.append(result)
            print('ISSUE3096_MEDIA_OUTCOME='+json.dumps(result,separators=(',',':')),flush=True)
    print('ISSUE3096_MEDIA_EXCEPTIONS='+json.dumps({'outcomes':outcomes,'canonical_writes':0,'provider_writes':0,'schedule_writes':0},separators=(',',':')),flush=True)

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');p.add_argument('--manifest');p.add_argument('--qualifier');a=p.parse_args()
    selftest()
    if not a.self_test:main(a)
