"""No live database, Drive, provider or audio converter is contacted."""
import copy
import unittest
from render.isolated_narration_audio_4891 import AudioOps, POLICY, sha, run_audio_cohort

CONTENT="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
PROFILE="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
CLAIM="dddddddd-dddd-4ddd-8ddd-dddddddddddd"
VOICE="canonical_voice_01"
TEXT="Explore Koreatown after dark."
REVS=["00000000-0000-4000-8000-00000000000"+str(n) for n in range(1,6)]
PROOFS=[{"revision_id":v,"source_sha256":"a"*64,"review_receipt_id":"independent_review_"+str(i),
         "market":"Los Angeles","location_verified":True,"branding_verified":True,"rights_verified":True} for i,v in enumerate(REVS)]
RAW=b"fake-mpeg-provider-response"*4
NORM=b"fake-mpeg-normalized-audio"*5
PROVIDER={"provider":"elevenlabs","requested_voice_id":VOICE,"request_id":"request_id_1",
          "history_item_id":"history_id_1","audio_sha256":sha(RAW)}
FILE="reserved_drive_file_001"

class Fake:
    def __init__(self):
        self.row=None
        self.calls=[]
        self.paid=0
        self.history_gets=0
        self.uploads=0
        self.file=None
        self.fail=""
    def rpc(self,name,p):
        self.calls.append(name)
        if name=="studio_4891_reserve_audio":
            new=self.row is None
            if new:
                self.row={"claim_id":CLAIM,"state":"provider_reserved","verified":True,
                          "profile_id":PROFILE,"content_item_id":CONTENT,"voice_id":VOICE,
                          "script_sha256":sha(TEXT.encode()),"policy":POLICY}
                if self.fail=="reserve_ack": raise RuntimeError("lost ack")
            return {"accepted":True,"claim_id":CLAIM,"new_paid_reservation":new}
        if name=="studio_4891_audio_receipt":
            value=copy.deepcopy(self.row)
            if self.fail=="identity": value["voice_id"]="wrong_voice"
            return value
        if name=="studio_4891_advance_audio":
            phase=p["p_phase"]
            field={"provider_received":"provider_receipt","upload_reserved":"upload_receipt","committed":"committed_receipt"}[phase]
            self.row.update({"state":phase,field:copy.deepcopy(p["p_payload"])})
            if self.fail==phase+"_ack": raise RuntimeError("lost transition ack")
            return {"accepted":True}
        raise AssertionError(name)
    def owned(self):
        if self.fail=="lock": raise RuntimeError("lease lost")
    def synthesize(self,text,*,voice_id,speed,on_provider_receipt):
        self.paid+=1
        assert (text,voice_id,speed)==(TEXT,VOICE,1.0)
        if self.fail=="provider_timeout": raise RuntimeError("provider response lost")
        on_provider_receipt(PROVIDER)
        return RAW
    def history(self,provider,text,voice):
        self.history_gets+=1
        assert (provider,text,voice)==(PROVIDER,TEXT,VOICE)
        return RAW
    def normalize(self,raw,filename):
        assert raw==RAW
        return NORM
    def inspect(self,file,filename):
        assert file==FILE
        return copy.deepcopy(self.file)
    def ensure(self,file,filename,audio):
        self.uploads+=1
        self.file={"file_id":file,"filename":filename,"audio":audio,"permission_verified":True}
        if self.fail=="upload_ack": raise RuntimeError("lost upload ack")
        return self.inspect(file,filename)
    def run(self):
        return run_audio_cohort(claim_id=CLAIM,revisions=REVS,profile_id=PROFILE,content_item_id=CONTENT,
                               voice_id=VOICE,narration=TEXT,source_proofs=PROOFS,
                               ops=AudioOps(self.rpc,self.owned,self.synthesize,self.history,self.normalize,
                                            lambda _:12.,lambda:FILE,self.inspect,self.ensure))

class SharedNarrationTests(unittest.TestCase):
    def assert_committed(self,result):
        self.assertEqual(result["status"],"audio_committed",result)
        self.assertEqual(result["member_count"],5)
        for key in ("creative_corrected","render_queued","publishing_authorized"): self.assertIs(result[key],False)
    def test_five_outputs_one_paid_call_and_replay(self):
        f=Fake()
        self.assert_committed(f.run())
        self.assertEqual((f.paid,f.uploads,len(f.calls)),(1,1,8))
        self.assert_committed(f.run())
        self.assertEqual((f.paid,f.uploads,len(f.calls)),(1,1,10))
    def test_reservation_ack_lost_no_paid_retry(self):
        f=Fake();f.fail="reserve_ack"
        self.assertEqual(f.run()["status"],"deferred")
        f.fail=""
        self.assertEqual(f.run()["reason"],"provider_attempt_unresolved_no_retry")
        self.assertEqual(f.paid,0)
    def test_ambiguous_provider_timeout_never_rearms(self):
        f=Fake();f.fail="provider_timeout";self.assertEqual(f.run()["status"],"deferred")
        f.fail="";self.assertEqual(f.run()["reason"],"provider_attempt_unresolved_no_retry")
        self.assertEqual(f.paid,1)
    def test_provider_receipt_ack_lost_recovers_through_history(self):
        f=Fake();f.fail="provider_received_ack";self.assertEqual(f.run()["status"],"deferred")
        f.fail="";self.assert_committed(f.run())
        self.assertEqual((f.paid,f.history_gets,f.uploads),(1,1,1))
    def test_upload_receipt_ack_lost_preserves_reserved_id(self):
        f=Fake();f.fail="upload_reserved_ack";self.assertEqual(f.run()["status"],"deferred")
        f.fail="";self.assert_committed(f.run())
        self.assertEqual((f.paid,f.history_gets,f.uploads),(1,2,1))
    def test_drive_ack_lost_inspects_exact_id_before_commit(self):
        f=Fake();f.fail="upload_ack";self.assertEqual(f.run()["status"],"deferred")
        f.fail="";self.assert_committed(f.run())
        self.assertEqual((f.paid,f.history_gets,f.uploads),(1,1,1))
    def test_commit_ack_lost_reuses_drive_no_new_tts(self):
        f=Fake();f.fail="committed_ack";self.assertEqual(f.run()["status"],"deferred")
        f.fail="";self.assert_committed(f.run())
        self.assertEqual((f.paid,f.uploads),(1,1))
    def test_conflicting_drive_bytes_not_overwritten(self):
        f=Fake();f.fail="upload_ack";f.run()
        f.file["audio"]=b"wrong"*100
        f.fail=""
        self.assertEqual(f.run()["reason"],"reserved_drive_identity_conflict_no_retry")
        self.assertEqual((f.paid,f.uploads),(1,1))
    def test_lease_or_identity_change_never_pays(self):
        for failure in ["identity","lock"]:
            f=Fake();f.fail=failure
            self.assertEqual(f.run()["status"],"deferred")
            self.assertEqual(f.paid,0)
    def test_committed_file_does_not_pass_if_permission_or_bytes_change(self):
        f=Fake();self.assert_committed(f.run())
        f.file["permission_verified"]=False
        self.assertEqual(f.run()["reason"],"committed_audio_readback_unverified")
        self.assertEqual((f.paid,f.uploads),(1,1))

class MemoryDrive:
    def __init__(self):
        self.meta=None
        self.body=None
        self.permissions=[]
        self.writes=0
    def get_file(self,file_id,*,fields):
        if self.meta is None: raise FileNotFoundError(file_id)
        return self.meta
    def download_file(self,file_id,timeout): return self.body,"audio/mpeg"
    def list_file_permissions(self,file_id): return self.permissions
    def upload_file(self,folder,filename,audio,mime,*,reserved_id):
        self.writes+=1
        self.body=audio
        self.meta={"id":reserved_id,"name":filename,"parents":[folder],"trashed":False,"size":str(len(audio)),"mimeType":mime}
        return {"id":reserved_id}
    def share_anyone_reader(self,file_id):
        self.permissions=[{"type":"anyone","role":"reader"}]
        return {"id":file_id}

class RuntimeDriveTests(unittest.TestCase):
    def ensure(self,d):
        from render.isolated_narration_runtime_4891 import ensure_reserved_file
        return ensure_reserved_file(d,"folder",FILE,"exact.mp3",NORM,lambda:None,not_found=lambda e:isinstance(e,FileNotFoundError))
    def test_exact_reserved_id_and_verified_permissions(self):
        d=MemoryDrive()
        self.assertTrue(self.ensure(d)["permission_verified"])
        self.assertEqual(self.ensure(d)["audio"],NORM)
        self.assertEqual(d.writes,1)
    def test_conflict_never_overwritten_or_shared(self):
        d=MemoryDrive()
        d.upload_file("folder","exact.mp3",RAW,"audio/mpeg",reserved_id=FILE)
        with self.assertRaises(RuntimeError): self.ensure(d)
        self.assertEqual(d.writes,1)
        self.assertEqual(d.permissions,[])
    def test_invalid_parent_and_excess_access_fail(self):
        d=MemoryDrive()
        self.ensure(d)
        d.meta["parents"]=["other_folder"]
        with self.assertRaises(RuntimeError): self.ensure(d)
        d.meta["parents"]=["folder"]
        d.permissions=[{"type":"anyone","role":"writer"}]
        with self.assertRaises(RuntimeError): self.ensure(d)

if __name__=="__main__": unittest.main()
