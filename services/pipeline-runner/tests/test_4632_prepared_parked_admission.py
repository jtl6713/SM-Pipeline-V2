"""Isolated prepared-family proof and admission regression; no network or providers."""
from copy import deepcopy
from unittest.mock import Mock
import pytest
from studio_produce import prepared_parked_recovery as p
from studio_produce import processor, steps, workload_governor as g

RID="recHhSHLkOSAR09e4"
JOB,PARENT,TARGETS,HELD=p.SCOPE[RID]
OID=next(iter(TARGETS))
UUID="d99ade86-a297-4121-b365-210605340dc3"

def family():
    request={"id":RID,"fields":{"Promoted_Content_Item":[PARENT],"Request_Status":"Promoted",
        "Studio_Master_Asset_Status":"Ready","Studio_Variant_Status":"Ready","Studio_Output_Plan_Status":"Ready"}}
    job={"job_id":JOB,"step":"stamp","route":"uploaded:photo_sequence","detail":p.WAIT_DETAIL,
         "updated_at":"2000-01-01T00:00:00Z"}
    parent={"id":PARENT,"fields":{"Voiceover_URL":"https://example.invalid/original.mp3"}}
    target={"id":OID,"_render_claim_output_snapshot":{"id":UUID,"airtable_record_id":OID},
       "fields":{"Content_Item":[PARENT],"Output_ID":12942,"Platform":"Facebook","Studio_Output_Type":"Reel",
        "Output_Status":"In Production","Render_Status":"Ready for Render","Do_Not_Publish":False,
        "Publish_Status":"Ready to Publish","Scheduled_Post_Date":"2099-01-01T00:00:00Z",
        "Asset_Selection_Status":"Selected","Selected_Assets_JSON":{"selection_status":"Selected","validation_status":"Valid"},
        "Render_Clip_List_JSON":[{"url":"https://example.invalid/a.jpg","durationFrames":900}],
        "Voiceover_URL":"https://example.invalid/original.mp3","Composition_ID":"ChicagoShiningPhotoSequence",
        "Output_Caption":"Original caption"}}
    held=[{"id":i,"fields":{"Content_Item":[PARENT],"Do_Not_Publish":True,"Auto_Publish_Enabled":False,
         "Publish_Hold_Reason":p.HOLD,"Output_Status":"In Production","Review_Status":"Pending Review","Publish_Status":"Not Ready"}}
          for i in sorted(HELD)]
    return request,job,parent,[target,*held]

def prove(args,claims=(),parity=True):
    return p.prove_family(Mock(),*args,admission=True,parity=lambda *_:parity,rest=lambda _:list(claims))

def test_prepared_original_family_is_admissible_without_requiring_blank_audio():
    assert prove(family())=={OID:"ready"}

@pytest.mark.parametrize("change",["hold","held_identity","hold_reason","audio","caption","approval","render_job",
    "invalid_source","prior_claim","fanout","job","parent","test","paused","duplicate"])
def test_refuses_unproven_families(change):
    args=family()
    request,job,parent,rows=args
    fields=rows[0]["fields"]
    claims=[]
    parity=True
    if change=="hold": fields["Do_Not_Publish"]=True
    elif change=="held_identity": rows[1]["id"]="wrong"
    elif change=="hold_reason": rows[1]["fields"]["Publish_Hold_Reason"]=""
    elif change=="audio": fields["Voiceover_URL"]="https://example.invalid/changed.mp3"
    elif change=="caption": fields["Output_Caption"]=""
    elif change=="approval": fields["Production_Approved_At"]="2026-12-15"
    elif change=="render_job": fields["Remotion_Job_ID"]="existing"
    elif change=="invalid_source": fields["Selected_Assets_JSON"]={}
    elif change=="prior_claim": claims=[{"claim_id":"existing","state":"claimed"}]
    elif change=="fanout": parity=False
    elif change=="job": job["job_id"]="changed"
    elif change=="parent": parent["id"]="changed"
    elif change=="test": request["fields"]["Test_Run_ID"]="test"
    elif change=="paused": job["paused"]=True
    elif change=="duplicate": rows.append(deepcopy(rows[0]))
    assert prove(args,claims,parity) is None

def test_stamp_skips_all_creative_mutations_and_requires_lease(monkeypatch):
    request,job,parent,rows=family()
    ctx={"request":request,"job":job,"parent":parent,"outputs":rows,"producer_lease_valid":lambda:True}
    monkeypatch.setattr(p,"fresh_proof",lambda *_:{OID:"ready"})
    client=Mock()
    assert steps.step_stamp(client,ctx)=="render"
    client.update_record.assert_not_called()
    ctx["producer_lease_valid"]=lambda:False
    with pytest.raises(steps.PreparedRecoveryWait):steps.step_stamp(client,ctx)

def test_render_only_exact_original_target_and_no_legacy_launch(monkeypatch):
    from r4 import processor as r4
    from t1 import processor as t1
    request,job,parent,rows=family()
    job["step"]="render"
    row=rows[0];row["fields"]["Timing_Status"]="Ready"
    ctx={"request":request,"job":job,"parent":parent,"outputs":rows,"producer_lease_valid":lambda:True}
    client=Mock();client.get_record.return_value=row
    monkeypatch.setattr(p,"fresh_proof",lambda *_:{OID:"ready"})
    monkeypatch.setattr(p,"trial_enabled",lambda:True)
    render=Mock(return_value={"processed":True})
    timing=Mock(side_effect=AssertionError("timing already ready"))
    monkeypatch.setattr(r4,"process_one",render);monkeypatch.setattr(t1,"process_one",timing)
    with pytest.raises(steps.DurableRenderWait):steps.step_render(client,ctx)
    render.assert_called_once_with(output_record_id=OID)
    client.update_record.assert_not_called()
    render.reset_mock()
    monkeypatch.setattr(p,"trial_enabled",lambda:False)
    with pytest.raises(steps.PreparedRecoveryWait):steps.step_render(client,ctx)
    render.assert_not_called()

def test_changed_proof_after_timing_refuses_render(monkeypatch):
    from r4 import processor as r4
    from t1 import processor as t1
    request,job,parent,rows=family();job["step"]="render"
    ctx={"request":request,"job":job,"parent":parent,"outputs":rows,"producer_lease_valid":lambda:True}
    client=Mock();client.get_record.return_value=rows[0]
    proof=Mock(side_effect=[{OID:"ready"},None])
    monkeypatch.setattr(p,"fresh_proof",proof);monkeypatch.setattr(p,"trial_enabled",lambda:True)
    render=Mock();timing=Mock()
    monkeypatch.setattr(r4,"process_one",render);monkeypatch.setattr(t1,"process_one",timing)
    with pytest.raises(steps.PreparedRecoveryWait):steps.step_render(client,ctx)
    timing.assert_called_once_with(output_record_id=OID)
    render.assert_not_called()

def test_completed_cohort_never_claims_held_family_done(monkeypatch):
    request,job,parent,rows=family();job["step"]="render"
    ctx={"request":request,"job":job,"parent":parent,"outputs":rows,"producer_lease_valid":lambda:True}
    monkeypatch.setattr(p,"fresh_proof",lambda *_:{OID:"done"})
    monkeypatch.setattr(p,"trial_enabled",lambda:True)
    with pytest.raises(steps.PreparedRecoveryWait,match="held siblings preserved"):
        steps.step_render(Mock(),ctx)

def test_family_without_holds_finishes_on_the_ordinary_route(monkeypatch):
    request,job,parent,rows=family();job["step"]="render"
    client=Mock();client.get_record.side_effect=lambda _,oid:next(r for r in rows if r["id"]==oid)
    ctx={"request":request,"job":job,"parent":parent,"outputs":rows,"producer_lease_valid":lambda:True}
    special=Mock(side_effect=steps.PreparedRecoveryWait("special"));monkeypatch.setattr(p,"advance_render",special)
    ordinary=Mock(side_effect=steps.StepWait("ordinary"));monkeypatch.setattr(steps,"_require_committed_destinations",ordinary)
    for row in rows[1:-1]:row["fields"].update(Do_Not_Publish=False,Publish_Hold_Reason="")
    with pytest.raises(steps.PreparedRecoveryWait,match="special"):steps.step_render(client,ctx)
    ordinary.assert_not_called()
    rows[-1]["fields"].update(Do_Not_Publish=False,Publish_Hold_Reason="")
    with pytest.raises(steps.StepWait,match="ordinary"):steps.step_render(client,ctx)
    stale=deepcopy(rows);rows[-1]["fields"]["Do_Not_Publish"]=True;ctx["outputs"]=stale
    with pytest.raises(steps.PreparedRecoveryWait,match="special"):steps.step_render(client,ctx)

def test_scanner_rearms_original_job_once_and_rechecks_family(tmp_path,monkeypatch):
    import supabase_pipeline
    monkeypatch.setenv("STUDIO_WORKLOAD_GOVERNOR_ENABLED","true")
    monkeypatch.setenv("STUDIO_GOVERNOR_DB_PATH",str(tmp_path/"governor.sqlite3"))
    monkeypatch.delenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY",raising=False)
    monkeypatch.delenv("PIPELINE_RUNNER_RECOVERY_PRODUCER_ONLY",raising=False)
    request,job,parent,rows=family()
    client=Mock();client.get_record.side_effect=lambda _,oid:next(r for r in rows if r["id"]==oid)
    monkeypatch.setattr(processor,"AirtableClient",lambda:client)
    monkeypatch.setattr(supabase_pipeline,"studio_write_source",lambda *_:"supabase")
    monkeypatch.setattr(processor,"load_request",lambda *_:request)
    monkeypatch.setattr(processor,"read_job",lambda *_:job)
    monkeypatch.setattr(processor,"load_parent",lambda *_:parent)
    monkeypatch.setattr(processor,"load_outputs",lambda *_:rows)
    proof=Mock(side_effect=[{OID:"ready"},None])
    monkeypatch.setattr(p,"prove_family",proof)
    g.enqueue(RID)
    def park():
        with g._connect() as db:
            db.execute("UPDATE producer_jobs SET state='paused',consecutive_yields=? WHERE request_id=?",(g.MAX_CONSECUTIVE_YIELDS,RID))
    park()
    assert processor.reconcile_idle_parked_family(RID)=="family_changed"
    assert g.producer_queue_state(RID)=="paused"
    proof.side_effect=None;proof.return_value={OID:"ready"}
    assert processor.reconcile_idle_parked_family(RID)=="rearmed"
    assert g.producer_queue_state(RID)=="queued"
    park()
    assert processor.reconcile_idle_parked_family(RID)=="story_recovery_budget_exhausted"
    client.update_record.assert_not_called()

def test_hollywood_prepared_original_family_and_all_five_holds_are_fenced():
    rid="recXedpTCnqPb2tMv"
    logical,parent_key,targets,held=p.SCOPE[rid]
    assert logical=="spj-6d3c40da7e9f"
    assert parent_key=="rec2OlTufD60stpRE"
    assert targets=={"recdByGFn23l145Cv":(12911,"Facebook","Reel")}
    assert held=={"recJVaSJOGZcChcWZ","recgddxFxwagtJIB8","recZ7h6cHPXGrVQ2Z","reczYAqby0YHR0t6n","recpusiGAcfWCl2Pv"}
    req,job,parent,rows=family()
    req["id"]=rid
    req["fields"]["Promoted_Content_Item"]=[parent_key]
    job["job_id"]=logical
    parent["id"]=parent_key
    target=rows[0]
    target["id"]="recdByGFn23l145Cv"
    target["_render_claim_output_snapshot"]={"id":"f7cec60d-d04f-4b3b-8bbb-51a451647388","airtable_record_id":target["id"]}
    target["fields"].update({"Content_Item":[parent_key],"Output_ID":12911})
    for row,oid in zip(rows[1:],sorted(held)):
        row["id"]=oid
        row["fields"]["Content_Item"]=[parent_key]
    args=(req,job,parent,rows)
    assert prove(args)=={target["id"]:"ready"}
    for row in rows[1:]:
        row["fields"]["Do_Not_Publish"]=False
        assert prove(args) is None
        row["fields"]["Do_Not_Publish"]=True
    target["fields"]["Scheduled_Post_Date"]="2000-01-01T00:00:00Z"
    assert prove(args) is None

def test_claremont_cached_story_original_scope_and_receipt():
    assert p.claremont_scoped({"id":p.CLAREMONT_REQUEST},{"job_id":p.CLAREMONT_JOB})
    assert not p.claremont_scoped({"id":p.CLAREMONT_REQUEST},{"job_id":"replacement"})
    assert p.scoped_job({"id":p.CLAREMONT_REQUEST},{"job_id":p.CLAREMONT_JOB})
    receipt={"state":"verified","fingerprint":p.CLAREMONT_FINGERPRINT,"sha256":p.CLAREMONT_SHA,
        "url":p.CLAREMONT_URL,"seconds":6.223,"timeline_frames":300,"provenance_version":1,
        "claim_token":"3ce19099-df06-4ab1-93da-31f4dae2afcb"}
    row={"fields":{"Studio_Story_Voiceover_Receipt_JSON":receipt}}
    assert p._claremont_receipt(row)
    for key in receipt:
        assert not p._claremont_receipt({"fields":{"Studio_Story_Voiceover_Receipt_JSON":{**receipt,key:None}}})

def test_claremont_binding_is_cached_only_and_does_not_render_inline(monkeypatch):
    from studio_produce import story_voiceover
    ctx={"request":{"id":p.CLAREMONT_REQUEST},"job":{"job_id":p.CLAREMONT_JOB,"step":"render"},
         "producer_lease_valid":lambda:True}
    parent={"id":p.CLAREMONT_PARENT};row={"id":p.CLAREMONT_TARGET}
    monkeypatch.setattr(p,"fresh_proof",Mock(side_effect=[{p.CLAREMONT_TARGET:"bind"},{p.CLAREMONT_TARGET:"bind"},{p.CLAREMONT_TARGET:"ready"}]))
    monkeypatch.setattr(p,"trial_enabled",lambda:True)
    monkeypatch.setattr(p,"load_request",lambda *_:ctx["request"])
    monkeypatch.setattr(p,"load_parent",lambda *_:parent)
    cache=Mock();monkeypatch.setattr(story_voiceover,"ensure_story_voiceover",cache)
    client=Mock();client.get_record.return_value=row
    with pytest.raises(steps.DurableRenderWait,match="cached Story narration bound"):p.advance_render(client,ctx)
    cache.assert_called_once_with(client,row,parent,allow_generate=False)
    client.update_record.assert_not_called()

def test_claremont_real_versioned_acceptance_requires_exact_original_receipt():
    import json
    identity={"production_request_id":p.CLAREMONT_REQUEST,"selection_revision":p.CLAREMONT_SELECTION_REVISION,
              "selected_ids":p.CLAREMONT_SELECTED_IDS}
    job={"job_id":p.CLAREMONT_JOB,"step":"render","selected_photo_identity":identity}
    receipt={"schema":"studio.selected-vo.1","request_id":p.CLAREMONT_REQUEST,
             "selection_revision":p.CLAREMONT_SELECTION_REVISION,"selected_ids":p.CLAREMONT_SELECTED_IDS,
             "accepted_at":"2026-12-14T05:33:46.595489+00:00","actor_id":"recaKAksAFrEv21RO"}
    request={"id":p.CLAREMONT_REQUEST,"fields":{"Production_Notes":"[selected-vo-revision.1] "+p.CLAREMONT_SELECTION_REVISION+
        "\n[selected-vo-intake.1] "+",".join(p.CLAREMONT_SELECTED_IDS),
        "Studio_Production_Job_JSON":json.dumps(job),"Request_Status":"Promoted"},
        "_selected_photo_acceptance":{"idea":{"content_profile_id":p.CLAREMONT_PROFILE,"status":"Promoted","photo_wait_status":"Not Needed","receipt":receipt}}}
    assert p.claremont_selected_identity(request,job)=={**identity,"production_job_id":p.CLAREMONT_JOB,"content_profile_id":p.CLAREMONT_PROFILE}
    for changed in ("receipt","hold_at","content_profile_id","status","photo_wait_status"):
        bad=deepcopy(request);bad["_selected_photo_acceptance"]["idea"][changed]="invalid"
        assert p.claremont_selected_identity(bad,job) is None
    assert p.claremont_selected_identity(request,{**job,"job_id":"replacement"}) is None


def little_tokyo_family():
    req,job,parent,rows=family()
    rid=p.LITTLE_TOKYO_REQUEST
    logical,pid,targets,held=p.SCOPE[rid]
    req["id"]=rid;req["fields"]["Promoted_Content_Item"]=[pid]
    job["job_id"]=logical;parent["id"]=pid
    target=rows[0];target["id"]=p.LITTLE_TOKYO_TARGET
    target["_render_claim_output_snapshot"]={"id":"c46ad5f0-82ae-48a4-902e-c4b2a79ac172","airtable_record_id":target["id"]}
    f=target["fields"]
    f.update({"Content_Item":[pid],"Output_ID":12892,"Platform":"Instagram","Render_Status":"Waiting in Render Queue",
              "Render_Clip_List_JSON":[{"url":"https://example.invalid/a.jpg","durationFrames":450},{"url":"https://example.invalid/b.jpg","durationFrames":450}]})
    f["Selected_Assets_JSON"].update({"production_request_record_id":rid,"production_request_output_record_id":"recMvhGY4v0YcLIyY","authority":"studio_owner_uploaded_exact_source"})
    spare=deepcopy(target);spare["id"]=p.LITTLE_TOKYO_DEFERRED
    spare["_render_claim_output_snapshot"]={"id":"20dc7cb5-ee2c-454b-b161-3676a74686fe","airtable_record_id":spare["id"]}
    spare["fields"].update({"Output_ID":12893,"Platform":"TikTok","Studio_Output_Type":"Video Draft","Render_Status":"","Scheduled_Post_Date":"2026-12-15T06:01:00Z"})
    spare["fields"]["Selected_Assets_JSON"]["production_request_output_record_id"]="rec4h9FOMKDnGtErk"
    held_rows=rows[1:5]
    for row,oid in zip(held_rows,sorted(held)):
        row["id"]=oid;row["fields"]["Content_Item"]=[pid]
    return req,job,parent,[target,spare,*held_rows]


def test_little_tokyo_partial_family_preserves_expired_unheld_sibling():
    args=little_tokyo_family();before=deepcopy(args)
    assert prove(args)=={p.LITTLE_TOKYO_TARGET:"ready"}
    assert args==before
    assert not prove(args,parity=False)
    assert not prove(args,claims=[{"claim_id":"unexpected"}])
    for patch in ({"Do_Not_Publish":True},{"Render_Status":"Rendering"},{"Scheduled_Post_Date":"2027-01-04T06:06:00Z"},{"Production_Approved_At":"date"},{"Remotion_Job_ID":"existing"},{"Publish_Attempt_Count":1}):
        bad=deepcopy(args);bad[3][1]["fields"].update(patch)
        assert not prove(bad)
    bad=deepcopy(args);bad[3][0]["fields"]["Render_Clip_List_JSON"][0]["durationFrames"]=449
    assert not prove(bad)


def test_little_tokyo_queue_advances_only_prepared_target(monkeypatch):
    from r4 import processor as r4
    from t1 import processor as t1
    req,job,parent,rows=little_tokyo_family();job["step"]="render"
    target=rows[0];target["fields"]["Timing_Status"]="Pending"
    before=deepcopy(rows[1:]);ctx={"request":req,"job":job,"parent":parent,"outputs":rows,"producer_lease_valid":lambda:True}
    client=Mock();client.get_record.return_value=target
    def advance(*args,**kwargs):target["fields"]["Render_Status"]="Ready for Render"
    client.update_record.side_effect=advance
    monkeypatch.setattr(p,"fresh_proof",lambda *_:{target["id"]:"ready"})
    monkeypatch.setattr(p,"trial_enabled",lambda:True)
    def timing(**kwargs):target["fields"]["Timing_Status"]="Ready"
    t=Mock(side_effect=timing);render=Mock(return_value={"processed":True})
    monkeypatch.setattr(t1,"process_one",t);monkeypatch.setattr(r4,"process_one",render)
    with pytest.raises(steps.DurableRenderWait):steps.step_render(client,ctx)
    client.update_record.assert_called_once_with(p.PLATFORM_OUTPUTS_TABLE,target["id"],{"Render_Status":"Ready for Render"},typecast=True)
    t.assert_called_once_with(output_record_id=target["id"]);render.assert_called_once_with(output_record_id=target["id"])
    assert rows[1:]==before
    monkeypatch.setattr(p,"fresh_proof",lambda *_:{target["id"]:"done"})
    with pytest.raises(steps.PreparedRecoveryWait,match="independent expired reservation"):steps.step_render(client,ctx)
