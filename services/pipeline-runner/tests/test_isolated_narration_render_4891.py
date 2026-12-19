import hashlib
import unittest
from render.isolated_narration_render_4891 import RenderOps,advance_exact
REV="cccccccc-cccc-4ccc-8ccc-cccccccccccc"
CLAIM="dddddddd-dddd-4ddd-8ddd-dddddddddddd"
REC="recnRiEibzoPjGorD"
JOB="job-20261219000000-aabbccdd-1234567890abcdef1234567890abcdef"
FILE="managed-v1-"+JOB+"-"+"a"*32+".mp4"
FOLDER="folder_example_123"
BODY=b"x"*12345
SHA=hashlib.sha256(BODY).hexdigest()

class Fake:
    def __init__(self):
        self.state="bound";self.binding=None;self.reservation=None;self.artifact=None
        self.launches=[];self.allocations=0;self.uploads=0;self.payload={"filename":"studio-exact.mp4","durationInFrames":300,"fps":30};self.contract={"frames":300}
        self.lose=False
    def rpc(self,name,body):
        if name=="studio_4891_bind_render":
            return {"accepted":True,"revision_id":REV,"state":self.state,"payload":self.payload if self.state=="bound" else None}
        if name=="studio_4891_render_receipt":
            return {"verified":True,"revision_id":REV,"output_record_id":REC,"audio_claim_id":CLAIM,"state":self.state,
                "binding":self.binding,"reservation":self.reservation,"artifact":self.artifact,"filename":self.payload["filename"],"frames":300,"fps":30,"media_contract":self.contract}
        phase=body["p_phase"];self.state=phase
        setattr(self,{"attached":"binding","artifact_reserved":"reservation","awaiting_qa":"artifact"}[phase],body["p_evidence"])
        if self.lose and phase=="artifact_reserved":
            self.lose=False;raise TimeoutError()
        return {"accepted":True}
    def launch(self,payload,rev):
        self.launches.append((payload,rev))
        return {"jobId":JOB,"statusUrl":"http://127.0.0.1:3333/status/"+JOB,"renderUrl":"http://127.0.0.1:3333/out/"+FILE}
    def allocate(self):
        self.allocations+=1;return "drive_example_123"
    def ensure(self,folder,filename,content,*,reserved_id):
        self.uploads+=1;return {"id":reserved_id}
    def ops(self):
        return RenderOps(self.rpc,lambda:None,lambda:True,self.launch,lambda b:{"status":"completed"},
            lambda b,s:{"artifact":{"size_bytes":len(BODY),"sha256":SHA}},lambda b,t:BODY,
            lambda c,b,j:{"contract":c,"sha256":SHA,"size_bytes":len(b),"job_id":j},
            self.allocate,self.ensure,lambda k,b:{"schema":"studio.r2-render-preview.1","key":k,"sha256":SHA,"size_bytes":len(b)})
    def run(self,phase,record=REC):
        return advance_exact(revision=REV,record_id=record,claim_id=CLAIM,phase=phase,folder_id=FOLDER,ops=self.ops())

class ExactRenderTest(unittest.TestCase):
    def test_governed_launch_and_harvest_resumes_reserved_id(self):
        f=Fake()
        self.assertEqual(f.run("launch")["status"],"attached")
        self.assertEqual(f.run("launch")["status"],"attached")
        self.assertEqual(len(f.launches),1)
        f.lose=True
        self.assertEqual(f.run("harvest")["status"],"deferred")
        self.assertEqual(f.allocations,1);self.assertEqual(f.uploads,0)
        self.assertEqual(f.run("harvest")["status"],"awaiting_qa")
        self.assertEqual(f.allocations,1);self.assertEqual(f.uploads,1)
        self.assertEqual(f.run("harvest")["status"],"awaiting_qa")
        self.assertEqual(f.uploads,1)
    def test_non_scope_has_no_calls(self):
        f=Fake()
        self.assertEqual(f.run("launch","rec00000000000000")["status"],"deferred")
        self.assertEqual(f.launches,[])

if __name__=="__main__": unittest.main()
