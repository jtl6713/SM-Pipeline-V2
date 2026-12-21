from copy import deepcopy
from datetime import datetime, timezone
from unittest.mock import patch
from unittest import TestCase
from studio_produce.repaired_video_2770 import REQUEST, PARENT, JOB, ROWS, SOURCES, exact_family


class TestRepairedFamily(TestCase):
    def setUp(self):
        clock=patch("studio_produce.repaired_video_2770.datetime",wraps=datetime)
        self.clock=clock.start()
        self.addCleanup(clock.stop)
        self.clock.now.return_value=datetime(2026,12,20,tzinfo=timezone.utc)
        self.masters = [dict(id=k, media_asset_record_id=v, source="idea_photo_wait",
                             authoritative_storage="google_drive", google_drive_file_id="drive"+k,
                             order=i) for i, (k,v) in enumerate(SOURCES,1)]
        self.plan = {(p,t,"9:16") for _,_,p,t,_ in ROWS.values()}
        self.outputs = []
        for oid,(number,dest,p,t,date) in ROWS.items():
            f = dict(Output_ID=number, Production_Request_Output=[dest], Content_Item=[PARENT],
                     Platform=p, Studio_Output_Type=t, Aspect_Ratio="9:16", Output_Status="In Production",
                     Do_Not_Publish=False, Scheduled_Post_Date=date)
            if t=="Story":
                f.update(Render_Status="Ready for Render", Selected_Assets_JSON={
                    "selected_clips":[dict(source_asset_id=SOURCES[0][0],media_asset_record_id=SOURCES[0][1])]})
            self.outputs.append({"id":oid,"fields":f})

    def ok(self, proof=True, job=JOB):
        return exact_family({"id":REQUEST},{"job_id":job},{"id":PARENT},
                            self.outputs,self.plan,self.masters,lambda *_:proof)

    def test_exact_untouched_family(self):
        self.assertTrue(self.ok())
        self.assertFalse(self.ok(False))
        self.assertFalse(self.ok(job="other"))
        self.masters.reverse()
        self.assertFalse(self.ok())

    def test_elapsed_slot_is_refused(self):
        self.clock.now.return_value=datetime(2027,1,16,tzinfo=timezone.utc)
        self.assertFalse(self.ok())

    def test_no_authorization_from_ambiguous_or_modified_rows(self):
        for name,value in (("Scheduled_Post_Date",None),("Production_Request_Output",["wrong"]),
                ("Studio_Scheduled_At","set"),("Do_Not_Publish",True),("Auto_Publish_Enabled",True),
                ("Platform_Post_ID","p"),("Render_Status","Rendering"),("Selected_Assets_JSON","{}"),
                ("Production_Approved_At","now"),("Review_Status","Approved"),("Remotion_Job_ID","job")):
            prior=deepcopy(self.outputs)
            self.outputs[0]["fields"][name]=value
            self.assertFalse(self.ok(),name)
            self.outputs=prior
        self.outputs[-1]=self.outputs[0]
        self.assertFalse(self.ok())
