from copy import deepcopy
from ttd.eligibility import tiktok_inbox_is_due, _CATCHUP_SCOPE, _CATCHUP_START, _CATCHUP_END

def test_exact_catchup_timing_only():
    rid, (number, profile, slot) = next(iter(_CATCHUP_SCOPE.items()))
    run = "46456972397"
    commit = "6210e046b036d96887ef5e7c23003ec6e2c58a44"
    proof = {"version":"3096-historical-qualification-v1","workflow_run":run,
             "source_commit":commit,"scope_source":"rolling_canonical_overdue",
             "output_record_id":rid,"profile_record_id":profile,
             "original_scheduled_at":"2026-11-30T10:30:00Z","checked_at":"2026-11-30T16:01:55Z",
             "technical":{"full_decode":True,"geometry_duration_audio":True,"source_ownership":True}}
    receipt = {"version":"3096-historical-mae-v1","state":"committed",
               "output_record_id":rid,"profile_record_id":profile,"platform":"TikTok",
               "output_type":"TikTok Video","qualification_run":run,"qualification_commit":commit,
               "reservation_id":rid+"::op","owner_operation_id":"op","fencing_generation":1,
               "scheduled_for":slot}
    record = {"id":rid,"fields":{"Output_ID":number,"Content_Profile":[profile],"Platform":"TikTok",
               "Platform_Output_Type":"TikTok Video","Review_Status":"Approved",
               "Output_Status":"Approved for Publishing","Auto_Publish_Enabled":True,
               "TikTok_Draft_Status":"Ready for Assets","Publish_Status":"Ready to Publish",
               "Do_Not_Publish":False,"Scheduled_Post_Date":slot,"Studio_Scheduled_At":slot,
               "Studio_3096_Historical_Qualification":proof,"Studio_3096_Historical_MAE_Receipt":receipt}}
    now = _CATCHUP_START + 600000
    assert tiktok_inbox_is_due(record,now_ms=now)
    assert not tiktok_inbox_is_due(record,now_ms=_CATCHUP_START-1)
    assert not tiktok_inbox_is_due(record,now_ms=_CATCHUP_END)
    for field,value in [("Platform","Facebook"),("Platform_Output_Type","TikTok Slideshow"),
                        ("Content_Profile",["recwrong"]),("Review_Status","Pending"),
                        ("TikTok_Draft_Status","Waiting for Schedule"),("Publish_Status","Ready to Schedule"),
                        ("Do_Not_Publish",True),("Auto_Publish_Enabled",False),
                        ("Publish_Hold_Reason","hold"),("Published_At","2026-11-30"),
                        ("TikTok_Draft_Delivered_At","2026-11-30"),
                        ("Studio_Scheduled_At","2027-01-01T00:00:00Z")]:
        bad=deepcopy(record);bad["fields"][field]=value
        assert not tiktok_inbox_is_due(bad,now_ms=now),field
    bad=deepcopy(record);bad["id"]="recZZZZZZZZZZZZZZ"
    assert not tiktok_inbox_is_due(bad,now_ms=now)
    for key in ("Studio_3096_Historical_Qualification","Studio_3096_Historical_MAE_Receipt"):
        bad=deepcopy(record);del bad["fields"][key]
        assert not tiktok_inbox_is_due(bad,now_ms=now)
