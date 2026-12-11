import unittest
from render.selected_photo_harvest import validate_terminal_proof

class RecoveryEvidenceTest(unittest.TestCase):
    def test_only_classified_failed_receipt_is_retry_evidence(self):
        claim="30000000-0000-4000-8000-000000000001"
        job="job-20261209200000-12345678-1234567890abcdef1234567890abcdef"
        filename="managed-v1-"+job+"-1234567890abcdef1234567890abcdef.mp4"
        binding={"claim_id":claim,"job_id":job,"filename":filename,
            "status_url":"http://127.0.0.1:3333/status/"+job,
            "render_url":"http://127.0.0.1:3333/out/"+filename}
        proof={"ok":True,"schema":"studio.selected-photo-terminal.1","claim_id":claim,
            "job_id":job,"filename":filename,"status":"failed","artifact":None}
        self.assertEqual(validate_terminal_proof(binding,proof,"failed"),proof)
        qualified={**proof,"recovery_class":"transient_child_exit_retry_exhausted"}
        self.assertEqual(validate_terminal_proof(binding,qualified,"failed"),qualified)
        memory={**proof,"recovery_class":"memory_exhausted"}
        self.assertEqual(validate_terminal_proof(binding,memory,"failed"),memory)
        for value in (None,"unknown","invalid_input","resource_exhausted",True):
            with self.assertRaises(RuntimeError):
                validate_terminal_proof(binding,{**proof,"recovery_class":value},"failed")
        with self.assertRaises(RuntimeError):
            validate_terminal_proof(binding,{**qualified,"status":"completed","artifact":{"sha256":"a"*64,"size_bytes":5000}},"completed")
