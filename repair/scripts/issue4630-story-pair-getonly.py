"""Eight exact public preview GETs; no DB/provider writes or approvals.
Compare four same-platform Story pairs before treating separate rendered files as distinct.
Perceptual metrics are preliminary evidence, not permission to publish.
"""
import argparse,hashlib,io,json,subprocess,tempfile
from pathlib import Path
from urllib.request import Request,build_opener,HTTPRedirectHandler
from PIL import Image,ImageDraw,ImageChops,ImageStat
P=json.loads(r'''[{"target":5100,"source":5099,"target_url":"https://media.chicagoshining.com/studio/previews/recZywOgScbk0lQbD/current.mp4","source_url":"https://media.chicagoshining.com/studio/previews/rec6jocqPN7GhpBxT/current.mp4","target_title":"Echo Park Swan Timing"},{"target":5501,"source":5500,"target_url":"https://media.chicagoshining.com/studio/previews/recwo0CCLXFZJi08G/jobs/job-20261018004216-57a2bb97.mp4","source_url":"https://media.chicagoshining.com/studio/previews/recMZCehbKLsZR95z/jobs/job-20261018004319-e0762a48.mp4","target_title":"Vizcaya Museum and Gardens, Miami"},{"target":6034,"source":6033,"target_url":"https://media.chicagoshining.com/studio/previews/rec7XAHpEIRr9E8jq/jobs/job-20261018144423-b2f4f7fb.mp4","source_url":"https://media.chicagoshining.com/studio/previews/recFepmWTRbgb8a4j/jobs/job-20261103073545-da2541ac.mp4","target_title":"High Line, Rail To Park"},{"target":6661,"source":6660,"target_url":"https://media.chicagoshining.com/studio/previews/recZ3wYZJzPPYHe1J/jobs/job-20261019203155-3ddb52c3.mp4","source_url":"https://media.chicagoshining.com/studio/previews/reckqfJaxB3JEIRuC/jobs/job-20261019203455-a4cca804.mp4","target_title":"Little Havana, Miami 2"}]''')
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
    assert {p['target'] for p in P}=={5100,5501,6034,6661}
    assert len({p[k] for p in P for k in ('target_url','source_url')})==8
    assert all(p[k].startswith('https://media.chicagoshining.com/studio/previews/') and p[k].endswith('.mp4') for p in P for k in ('target_url','source_url'))
    assert dhash(Image.new('RGB',(216,384),'white'))==0
    print('ISSUE4630_STORY_PAIR_FIXTURE_PASS')
def main():
    out=Path('/tmp/issue4630-story-pair-evidence');out.mkdir(exist_ok=True);opener=build_opener(NoRedirect())
    evidence=[];bytes_total=0;gets=0
    with tempfile.TemporaryDirectory() as d:
        for p in P:
            report={'target':p['target'],'source':p['source'],'target_title':p['target_title']};frames=[];canvas=Image.new('RGB',(648,808),'white');draw=ImageDraw.Draw(canvas)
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
    print('ISSUE4630_STORY_PAIR_READONLY='+json.dumps(result,separators=(',',':')))
if __name__=='__main__':
    a=argparse.ArgumentParser();a.add_argument('--live',action='store_true');x=a.parse_args();test()
    if x.live:main()
