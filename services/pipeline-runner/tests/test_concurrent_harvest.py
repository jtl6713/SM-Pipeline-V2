import hashlib
import json
import unittest
from unittest.mock import Mock
from render.concurrent_harvest import _harvest_complete, _reservation, _checked_preview
from render.concurrent_claim import MARKER

JOB="job-20261209200000-12345678-1234567890abcdef1234567890abcdef"
TOKEN="30000000-0000-4000-8000-000000000001"
OUTPUT="rec00000000000001"
UUID="10000000-0000-4000-8000-000000000001"
STATUS="http://127.0.0.1:3333/status/"+JOB
FILENAME="managed-v1-"+JOB+"-1234567890abcdef1234567890abcdef.mp4"
RENDER="http://127.0.0.1:3333/out/"+FILENAME
DATA=b"fixture"*1000
ARTIFACT={"sha256":hashlib.sha256(DATA).hexdigest(),"size_bytes":len(DATA)}
BINDING={"claim_id":TOKEN,"job_id":JOB,"status_url":STATUS,"render_url":RENDER,"filename":FILENAME}
TERMINAL={"ok":True,"schema":"studio.selected-photo-terminal.1","claim_id":TOKEN,"job_id":JOB,
          "filename":FILENAME,"status":"completed","artifact":ARTIFACT}
RES={"drive_id":"driveid123456","folder_id":"folderid123456","filename":"out.mp4",**ARTIFACT}
KEY="studio/previews/"+OUTPUT+"/jobs/"+JOB+".mp4"
URL="https://media.example/"+KEY

def row(settled=False):
    marker={"claim_id":TOKEN,"job_id":JOB,"status_url":STATUS,"state":"settled" if settled else "attached"}
    bag={MARKER:marker,"Remotion_Status_URL":STATUS,"Render_Server_URL":RENDER,"Studio_Preview_R2_Key":KEY}
    return {"id":OUTPUT,"fields":{**bag,"Output_Filename":"out.mp4"},"_render_claim_output_snapshot":{
        "id":UUID,"airtable_record_id":OUTPUT,"error_messages":bag,"remotion_job_id":JOB,
        "render_status":"Rendered" if settled else "Rendering","output_status":"Ready for Review" if settled else "In Production",
        "final_file_url":"https://drive.google.com/file/d/"+RES["drive_id"]+"/view" if settled else None,
        "studio_preview_url":URL if settled else None}}

class HarvestTest(unittest.TestCase):
    def test_reservation_reuse(self):
        allocate=Mock()
        self.assertEqual(_reservation({"artifact_reservation":RES},ARTIFACT,RES["folder_id"],RES["filename"],allocate),RES)
        allocate.assert_not_called()
        with self.assertRaises(RuntimeError):
            _reservation({"artifact_reservation":RES},{**ARTIFACT,"size_bytes":123},RES["folder_id"],RES["filename"],allocate)

    def test_preview_proof_must_match(self):
        with self.assertRaises(RuntimeError):
            _checked_preview({"key":KEY},KEY,ARTIFACT)

    def run_harvest(self, rpc, drive, claim=None):
        fresh=Mock(side_effect=[row(),row(),row(),row(),row(True)])
        media=Mock(return_value={"Studio_Media_Contract_Receipt_JSON":json.dumps({"version":1,"job_id":JOB,**ARTIFACT,"contract":{},"encoded":{}})})
        preview=Mock(return_value=(KEY,URL,{"schema":"studio.r2-render-preview.1","key":KEY,**ARTIFACT}))
        return _harvest_complete(Mock(),row(),BINDING,claim or {},TERMINAL,fresh=fresh,rpc=rpc,
                                  download=Mock(return_value=DATA),verify_media=media,drive=drive,
                                  folder=RES["folder_id"],ensure_preview=preview)

    def test_no_upload_before_verified_reservation(self):
        drive=Mock()
        drive.generate_file_id.return_value=RES["drive_id"]
        rpc=Mock(side_effect=[{},{"artifact_reservation":None}])
        with self.assertRaises(RuntimeError):
            self.run_harvest(rpc,drive)
        drive.ensure_reserved_video.assert_not_called()

    def test_exact_recovery_and_finalization(self):
        drive=Mock()
        drive.ensure_reserved_video.return_value={"id":RES["drive_id"]}
        rpc=Mock(side_effect=[{},{"artifact_reservation":RES},{"artifact_reservation":RES},{}])
        result=self.run_harvest(rpc,drive,{"artifact_reservation":RES})
        self.assertTrue(result["processed"])
        drive.generate_file_id.assert_not_called()
        drive.ensure_reserved_video.assert_called_once_with(RES["folder_id"],RES["filename"],DATA,reserved_id=RES["drive_id"])
        self.assertEqual([x.args[3] for x in rpc.call_args_list],["reserve","verify","verify","finalize"])

if __name__=="__main__":
    unittest.main()
