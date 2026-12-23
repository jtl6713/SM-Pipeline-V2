"""Six exact public preview GETs; no DB/provider writes or approvals.
Compare two same-platform Story pairs and one cross-platform QA-only pair before treating separate rendered files as distinct.
Perceptual metrics are preliminary evidence, not permission to publish.
"""
import argparse,hashlib,io,json,subprocess,tempfile
from pathlib import Path
from urllib.request import Request,build_opener,HTTPRedirectHandler
from PIL import Image,ImageDraw,ImageChops,ImageStat
P=json.loads(r'''[{"target":10200,"source":10198,"target_url":"https://media.chicagoshining.com/studio/previews/recOZjvNXlZgf9koT/jobs/job-20261110044326-f06c9c96.mp4","source_url":"https://media.chicagoshining.com/studio/previews/recpH5eEds9CHcLSN/jobs/job-20261110044524-174dcbfa.mp4","target_title":"Coney Island Color Burst","scope":"same_platform_duplicate_candidate"},{"target":10532,"source":10529,"target_url":"https://media.chicagoshining.com/studio/previews/reczLwKN0EE2qIy2o/jobs/job-20261112045918-fc50dc7d.mp4","source_url":"https://media.chicagoshining.com/studio/previews/recErPLY7hdOeXgyq/jobs/job-20261112050001-59ac5c24.mp4","target_title":"Chinatown Snack Crawl","scope":"same_platform_duplicate_candidate"},{"target":7946,"source":7947,"target_url":"https://media.chicagoshining.com/studio/previews/recBTVt1pIjmxUERU/jobs/job-20261021141308-6b891a47.mp4","source_url":"https://media.chicagoshining.com/studio/previews/recfHK3Wns2sr6x8y/jobs/job-20261021141529-b35e82be.mp4","target_title":"Surprise Late October Fireworks Display","scope":"cross_platform_media_qa_only"}]''')
CAP=32*1024*1024
class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None
def dhash(im):
    g=im.convert('L').resize((9,8)); pixels=list(g.getdata())
    return sum((pixels[y*9+x]>pixels[y*9+x+1])<<(y*8+x) for y in range(8) for x in range(8))
def frame(f,t):
    b=subprocess.check_output(['ffmpeg','-v','error','-ss',str(t),'-i',str(f),'-frames:v','1','-vf','scale=216:384:force_original_aspect_ratio=decrease,pad=216:384:(ow-iw)/2:(oh-ih)/2','-f','image2pipe','-vcodec','png','-'],timeout=25)
    im=Image.open(io.BytesIO(b)).convert('RGB');im.load();return im
def test():
    assert {p['target'] for p in P}=={10200,10532,7946}
    assert len({p[k] for p in P for k in ('target_url','source_url')})==6
    assert all(p[k].startswith('https://media.chicagoshining.com/studio/previews/') and p[k].endswith('.mp4') for p in P for k in ('target_url','source_url'))
    assert dhash(Image.new('RGB',(216,384),'white'))==0
    print('ISSUE4630_STORY_WAVE2_FIXTURE_PASS')
def main():
    out=Path('/tmp/issue4630-story-wave2-evidence');out.mkdir(exist_ok=True);opener=build_opener(NoRedirect())
    evidence=[];bytes_total=0;gets=0
    with tempfile.TemporaryDirectory() as d:
        for p in P:
            report={'target':p['target'],'source':p['source'],'target_title':p['target_title'],'scope':p['scope']};frames=[];canvas=Image.new('RGB',(648,808),'white');draw=ImageDraw.Draw(canvas)
            for row,k in enumerate(('target','source')):
                n=p[k];u=p[k+'_url'];file=Path(d)/f'{n}.mp4'
                try:
                    gets+=1
                    with opener.open(Request(u,method='GET',headers={'Accept':'video/mp4','User-Agent':'Studio-exact-story-audit'}),timeout=30) as res:
                        assert res.status==200,'http'
                        b=res.read(CAP+1)
                    assert 0<len(b)<=CAP,'byte_cap';bytes_total+=len(b);file.write_bytes(b)
                    probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(file)],timeout=20))
                    dur=float(probe['format']['duration']);v=next(x for x in probe['streams'] if x['codec_type']=='video')
                    assert 1<=dur<=120,'unexpected_duration'
                    imgs=[frame(file,dur*f) for f in (.1,.5,.9)];frames.append(imgs)
                    report[k+'_media']={'sha256':hashlib.sha256(b).hexdigest(),'duration':dur,'width':v['width'],'height':v['height'],'bytes':len(b),'audio':any(x['codec_type']=='audio' for x in probe['streams'])}
                    draw.text((5,row*404+4),f'{k} #{n}',fill='black')
                    for i,im in enumerate(imgs):canvas.paste(im,(i*216,row*404+20))
                except Exception as e:
                    report[k+'_error']=type(e).__name__+':'+str(e)[:100]
                finally:file.unlink(missing_ok=True)
            if len(frames)==2:
                report['same_video_sha']=report['target_media']['sha256']==report['source_media']['sha256']
                report['paired_frame_dhash_distance']=[(dhash(x)^dhash(y)).bit_count() for x,y in zip(*frames)]
                report['paired_frame_rgb_mean_abs_difference']=[round(sum(ImageStat.Stat(ImageChops.difference(x,y)).mean)/3,2) for x,y in zip(*frames)]
                canvas.save(out/f"story-{p['target']}.jpg",quality=84)
            evidence.append(report)
    result={'pairs':evidence,'database_calls':0,'provider_calls':0,'approval_actions':0,'schedule_actions':0,'cdn_gets':gets,'cdn_bytes':bytes_total}
    (out/'evidence.json').write_text(json.dumps(result,indent=2))
    print('ISSUE4630_STORY_WAVE2_READONLY='+json.dumps(result,separators=(',',':')))
if __name__=='__main__':
    a=argparse.ArgumentParser();a.add_argument('--live',action='store_true');x=a.parse_args();test()
    if x.live:main()
