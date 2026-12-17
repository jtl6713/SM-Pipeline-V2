import copy, unittest
import issue4909_delete_preflight as m

class PreflightTest(unittest.TestCase):
    def setUp(self):
        self.rows = [[dict(id=m.REQUEST,airtable_record_id='rec2Gnk1EiGSfrcQY',request_status='Cancelled',idea_candidate_id=m.IDEA,promoted_content_item_id=None,master_assets=[dict(r2_key=m.KEY,size_bytes=44255186)])], [dict(platform_output_id=None) for _ in range(6)], [dict(id=m.CONTENT)], [], [dict(id=m.REQUEST)]]
    def test_exact_identity(self): m.validate(*self.rows)
    def test_reject_changed_request(self):
        self.rows[0][0]['request_status']='Submitted'
        with self.assertRaises(ValueError): m.validate(*self.rows)
    def test_reject_linked_output(self):
        self.rows[1][0]['platform_output_id']='other'
        with self.assertRaises(ValueError): m.validate(*self.rows)
    def test_reject_shared_idea_or_content_output(self):
        for index in (3,4):
            rows=copy.deepcopy(self.rows); rows[index].append(dict(id='other'))
            with self.assertRaises(ValueError): m.validate(*rows)
    def test_reject_different_master(self):
        self.rows[0][0]['master_assets'][0]['size_bytes']=1
        with self.assertRaises(ValueError): m.validate(*self.rows)
if __name__ == '__main__': unittest.main()
