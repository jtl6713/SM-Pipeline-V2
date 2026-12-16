"""No network or provider calls; exercise the real shared SQLite admission."""
from unittest.mock import Mock
import pytest
from studio_produce import queued_gallery_recovery as q, prepared_parked_recovery as p
from studio_produce import processor,steps,workload_governor as g

def test_original_gallery_job_uses_prepared_route_and_never_external_slot(monkeypatch):
    request={"id":q.REQUEST};job={"job_id":q.JOB,"step":"stamp"}
    ctx={"request":request,"job":job,"producer_lease_valid":lambda:True}
    client=Mock()
    monkeypatch.setattr(p,"fresh_proof",lambda *_:{q.TARGETS[12883][1]:"ready"})
    assert p.scoped_job(request,job)
    assert steps.step_stamp(client,ctx)=="render"
    client.update_record.assert_not_called()
    monkeypatch.setattr(g,"exact_preparation_slot",Mock(side_effect=AssertionError("external admission")))
    ctx["producer_lease_valid"]=lambda:False
    with pytest.raises(steps.PreparedRecoveryWait):
        steps.step_render(client,ctx)
    client.update_record.assert_not_called()
    g.exact_preparation_slot.assert_not_called()

def test_gallery_queues_under_sustained_other_producer_then_claims_normally(tmp_path,monkeypatch):
    monkeypatch.setenv("STUDIO_WORKLOAD_GOVERNOR_ENABLED","true")
    monkeypatch.setenv("STUDIO_GOVERNOR_DB_PATH",str(tmp_path/"governor.sqlite3"))
    monkeypatch.setenv("STUDIO_MAX_PRODUCER_JOBS","2")
    monkeypatch.delenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY",raising=False)
    monkeypatch.delenv("PIPELINE_RUNNER_RECOVERY_PRODUCER_ONLY",raising=False)
    monkeypatch.setattr(g,"max_jobs",lambda:2)
    other="rec00000000000001"
    g.enqueue(other)
    assert g.claim_next()[0]==other
    g.enqueue(q.REQUEST)
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET state='paused',consecutive_yields=? WHERE request_id=?",(g.MAX_CONSECUTIVE_YIELDS,q.REQUEST))
    with pytest.raises(g.AdmissionDeferred):
        with g.exact_preparation_slot(wait_seconds=0): pass
    assert g.rearm_parked_story_job(q.REQUEST,q.JOB,committed_stamp=True)=="rearmed"
    claim=g.claim_next()
    assert claim and claim[0]==q.REQUEST and g.job_valid(*claim)
    assert g.claim_next() is None
    with g._connect() as db:
        assert db.execute("SELECT count(*) FROM producer_jobs WHERE state='running'").fetchone()[0]==2
        assert db.execute("SELECT count(*) FROM producer_story_recovery_admissions WHERE request_id=?",(q.REQUEST,)).fetchone()[0]==1

def test_existing_gallery_marker_blocks_new_attempt(tmp_path,monkeypatch):
    monkeypatch.setattr(q,"RUNNER",tmp_path)
    assert not q.marker_path(12883).exists()
    q.marker_path(12883).write_text("original attempt")
    request={"id":q.REQUEST,"fields":{}}
    job={"job_id":q.JOB,"step":"stamp","route":"uploaded:photo_sequence","detail":q.WAIT_DETAIL,"updated_at":"2000-01-01T00:00:00Z"}
    parent={"id":q.PARENT}
    outputs=[{"id":v[1]} for v in q.TARGETS.values()]+[{"id":q.HELD}]
    monkeypatch.setattr(q,"canonical_family",lambda *_:({},{"production_job":job},{}))
    monkeypatch.setattr(q,"target_state",lambda *_:({}, {}, [], []))
    validate=Mock()
    monkeypatch.setattr(q,"validate",validate)
    assert q.prove_family(Mock(),request,job,parent,outputs,admission=True,parity=lambda *_:True,rest=Mock()) is None
    validate.assert_not_called()
    assert q.marker_path(12883).read_text()=="original attempt"

def test_no_other_gallery_or_replacement_job_in_scope():
    assert not p.scoped_job({"id":q.REQUEST},{"job_id":"different"})
    assert not q.scoped_job({"id":"different"},{"job_id":q.JOB})

def exact_fixture(n):
    oid,rid,platform,kind,mapping,dest=q.TARGETS[n]
    o=dict(id=oid,airtable_record_id=rid,output_number=n,content_item_id=q.PARENT_UUID,platform=platform,studio_output_type=kind,platform_output_type=mapping,content_profile_id="profile",output_status="In Production",render_status="Native Photo Route",review_status="Pending Review",publish_status="Ready to Publish",publish_retry_eligible=True,auto_publish_enabled=False,do_not_publish=False,output_caption="caption",thumbnail_url="cover",selected_assets=dict(authority="studio_owner_uploaded_exact_source",production_request_record_id=q.REQUEST,production_request_output_record_id=dest,selection_status="Selected",validation_status="Valid",aspect_ratio="4:5",selected_clips=[dict(media_kind="photo",source_asset_id=str(i)) for i in range(6)]))
    p=dict(id=q.PARENT_UUID,airtable_record_id=q.PARENT,production_request_id=q.REQUEST_UUID,content_profile_id="profile",thumbnail_url="cover",extras=dict(Thumbnail_Status="Generated",Thumbnail_Google_Drive_File_ID="drive"))
    r=dict(id=q.REQUEST_UUID,airtable_record_id=q.REQUEST,promoted_content_item_id=q.PARENT_UUID,request_status="Promoted",master_asset_status="Ready",variant_status="Ready",output_plan_status="Ready",production_job=dict(job_id="spj-a78dc0e6916b",step="stamp"))
    l=dict(airtable_record_id=dest,platform_output_id=oid,production_request_id=q.REQUEST_UUID,content_item_id=q.PARENT_UUID,enabled=True,platform=platform,aspect_ratio="4:5")

    o["updated_at"]="2026-12-15T01:01:39Z"
    return o,p,r,l

def cohort():
    a,parent,request,link=exact_fixture(12883)
    b,_,_,link2=exact_fixture(12884)
    held={"airtable_record_id":q.HELD,"output_number":13159,"content_item_id":q.PARENT_UUID,
        "do_not_publish":True,"auto_publish_enabled":False,"publish_hold_source":"pipeline",
        "publish_hold_reason":q.gallery.FANOUT_HOLD,"output_status":"In Production",
        "review_status":"Pending Review","publish_status":"Not Ready"}
    request["production_job"].update(route="uploaded:photo_sequence",detail=q.WAIT_DETAIL,
                                     updated_at="2000-01-01T00:00:00Z")
    req={"id":q.REQUEST,"fields":{}}
    par={"id":q.PARENT}
    outputs=[{"id":a["airtable_record_id"]},{"id":b["airtable_record_id"]},{"id":q.HELD}]
    rows={12883:a,12884:b}
    links={12883:link,12884:link2}
    def read(path):
        if path.startswith("content_items?"): return [parent]
        if path.startswith("production_requests?"): return [request]
        if path.startswith("platform_outputs?airtable_record_id=eq."+q.HELD): return [held]
        for n in rows:
            if path.startswith("platform_outputs?id=eq."+rows[n]["id"]): return [rows[n]]
            if path.startswith("production_request_outputs?platform_output_id=eq."+rows[n]["id"]): return [links[n]]
        if path.startswith(("studio_render_claims_4403?","carousel_slides?")): return []
        raise AssertionError(path)
    return req,request["production_job"],par,outputs,rows,links,held,read

def test_exact_canonical_gallery_scope_proof_and_held_fence(tmp_path,monkeypatch):
    monkeypatch.setattr(q,"RUNNER",tmp_path)
    req,job,par,outputs,rows,links,held,read=cohort()
    def proof():return q.prove_family(Mock(),req,job,par,outputs,admission=True,parity=lambda *_:True,rest=read)
    assert proof()=={q.TARGETS[12883][1]:"ready",q.TARGETS[12884][1]:"ready"}
    held["do_not_publish"]=False
    assert proof() is None
    held["do_not_publish"]=True
    links[12884]["enabled"]=False
    assert proof() is None
    links[12884]["enabled"]=True
    rows[12883]["production_approved_at"]="2026-12-16"
    assert proof() is None

def test_scanner_actual_route_rearms_gallery_without_exclusive_slot(tmp_path,monkeypatch):
    import supabase_pipeline
    monkeypatch.setenv("STUDIO_WORKLOAD_GOVERNOR_ENABLED","true")
    monkeypatch.setenv("STUDIO_GOVERNOR_DB_PATH",str(tmp_path/"governor.sqlite3"))
    monkeypatch.delenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY",raising=False)
    monkeypatch.delenv("PIPELINE_RUNNER_RECOVERY_PRODUCER_ONLY",raising=False)
    monkeypatch.setattr(g,"max_jobs",lambda:2)
    monkeypatch.setattr(q,"RUNNER",tmp_path)
    req,job,par,outputs,rows,links,held,read=cohort()
    client=Mock()
    client.get_record.side_effect=lambda _,oid:next(x for x in outputs if x["id"]==oid)
    monkeypatch.setattr(processor,"AirtableClient",lambda:client)
    monkeypatch.setattr(supabase_pipeline,"studio_write_source",lambda *_:"supabase")
    monkeypatch.setattr(processor,"load_request",lambda *_:req)
    monkeypatch.setattr(processor,"read_job",lambda *_:job)
    monkeypatch.setattr(processor,"load_parent",lambda *_:par)
    monkeypatch.setattr(processor,"load_outputs",lambda *_:outputs)
    original=q.prove_family
    monkeypatch.setattr(q,"prove_family",lambda *args,**kwargs:original(*args,admission=kwargs["admission"],parity=lambda *_:True,rest=read))
    other="rec00000000000001"
    g.enqueue(other);assert g.claim_next()[0]==other
    g.enqueue(q.REQUEST)
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET state='paused',consecutive_yields=? WHERE request_id=?",(g.MAX_CONSECUTIVE_YIELDS,q.REQUEST))
    assert processor.reconcile_idle_parked_family(q.REQUEST)=="rearmed"
    claim=g.claim_next()
    assert claim[0]==q.REQUEST and g.job_valid(*claim)
    client.update_record.assert_not_called()
    assert not any(q.marker_path(n).exists() for n in q.TARGETS)

def test_exact_partial_intent_is_never_reset(tmp_path,monkeypatch):
    monkeypatch.setattr(q,"RUNNER",tmp_path)
    req,job,par,outputs,rows,links,held,read=cohort()
    parent=read("content_items?")[0]
    parent["thumbnail_url"]=q.ORIGINAL_COVER_URL
    parent["updated_at"]=q.ORIGINAL_PARENT_REVISION
    parent["extras"]["Thumbnail_Google_Drive_File_ID"]=q.ORIGINAL_COVER
    job.update(step="render",detail=q.RECONCILE_DETAIL)
    rows[12883].update(publish_status="Not Ready",publish_retry_eligible=False,updated_at=q.NORMALIZED_REVISION)
    import json
    marker=q.marker_path(12883)
    marker.write_text(json.dumps({"output":12883,"job_id":q.JOB,"at":"2026-12-16T03:44:24Z"}))
    def proof():return q.prove_family(Mock(),req,job,par,outputs,admission=True,parity=lambda *_:True,rest=read)
    assert proof()=={q.TARGETS[12883][1]:"normalized",q.TARGETS[12884][1]:"ready"}
    original=marker.read_bytes()
    parent["thumbnail_url"]="https://other.invalid/cover"
    assert proof() is None
    parent["thumbnail_url"]=q.ORIGINAL_COVER_URL
    q.continuation_marker(12883).write_text("later intent")
    assert proof() is None and marker.read_bytes()==original

def test_partial_admission_is_distinct_and_bounded(tmp_path,monkeypatch):
    monkeypatch.setenv("STUDIO_WORKLOAD_GOVERNOR_ENABLED","true")
    monkeypatch.setenv("STUDIO_GOVERNOR_DB_PATH",str(tmp_path/"governor.sqlite3"))
    monkeypatch.delenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY",raising=False)
    monkeypatch.delenv("PIPELINE_RUNNER_RECOVERY_PRODUCER_ONLY",raising=False)
    g.enqueue(q.REQUEST)
    def park():
        with g._connect() as db:
            db.execute("UPDATE producer_jobs SET state='paused',token=NULL,lease_until=NULL,consecutive_yields=? WHERE request_id=?",(g.MAX_CONSECUTIVE_YIELDS,q.REQUEST))
    park()
    assert g.rearm_parked_story_job(q.REQUEST,q.JOB,gallery_cover_reconciliation=True)=="recovery_admission_unavailable"
    assert g.rearm_parked_story_job(q.REQUEST,q.JOB,committed_stamp=True)=="rearmed"
    park()
    assert g.rearm_parked_story_job(q.REQUEST,q.JOB,gallery_cover_reconciliation=True)=="rearmed"
    park()
    assert g.rearm_parked_story_job(q.REQUEST,q.JOB,gallery_cover_reconciliation=True)=="story_recovery_budget_exhausted"
    with g._connect() as db:
        assert db.execute("SELECT count(*) FROM producer_story_recovery_admissions WHERE request_id=?",(q.REQUEST,)).fetchone()[0]==1
        assert db.execute("SELECT count(*) FROM producer_gallery_cover_recovery_admissions WHERE request_id=?",(q.REQUEST,)).fetchone()[0]==1

def test_brickell_reuses_original_fifo_under_contention(tmp_path,monkeypatch):
    from studio_produce import queued_brickell_recovery as b
    monkeypatch.setenv("STUDIO_WORKLOAD_GOVERNOR_ENABLED","true")
    monkeypatch.setenv("STUDIO_GOVERNOR_DB_PATH",str(tmp_path/"governor.sqlite3"))
    monkeypatch.delenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY",raising=False)
    monkeypatch.delenv("PIPELINE_RUNNER_RECOVERY_PRODUCER_ONLY",raising=False)
    monkeypatch.setattr(g,"max_jobs",lambda:2)
    other="rec00000000000001"
    g.enqueue(other);assert g.claim_next()[0]==other
    g.enqueue(b.REQUEST)
    def park():
        with g._connect() as db:
            db.execute("UPDATE producer_jobs SET state='paused',token=NULL,lease_until=NULL,consecutive_yields=? WHERE request_id=?",(g.MAX_CONSECUTIVE_YIELDS,b.REQUEST))
    park()
    assert g.rearm_parked_story_job(b.REQUEST,"replacement",committed_render=True)=="recovery_admission_unavailable"
    assert g.rearm_parked_story_job(b.REQUEST,b.JOB,committed_render=True)=="rearmed"
    claim=g.claim_next()
    assert claim[0]==b.REQUEST and g.job_valid(*claim)
    assert g.claim_next() is None
    park()
    assert g.rearm_parked_story_job(b.REQUEST,b.JOB,committed_render=True)=="story_recovery_budget_exhausted"

def test_brickell_original_intent_and_unchanged_ready_fences(tmp_path,monkeypatch):
    from studio_produce import queued_brickell_recovery as b
    import json
    monkeypatch.setattr(b,"ROOT",tmp_path)
    marker=tmp_path/"issue4632-brickell-r4-12991-once.json"
    original=json.dumps({"output":12991,"at":"2026-12-15T20:07:12Z"})
    marker.write_text(original)
    row=dict(updated_at="2026-12-14T14:36:55.556Z",render_status="Ready for Render",output_status="In Production",
             publish_status="Not Ready",auto_publish_enabled=False,do_not_publish=False)
    assert b.ready_phase(row,[],[])=={b.TARGET:"ready"}
    for patch in ({"updated_at":"2026-12-15T00:00:00Z"},{"do_not_publish":True},{"remotion_job_id":"existing"},{"production_approved_at":"date"}):
        with pytest.raises(RuntimeError):b.ready_phase({**row,**patch},[],[])
    with pytest.raises(RuntimeError):b.ready_phase(row,[{"state":"claimed"}],[])
    with pytest.raises(RuntimeError):b.ready_phase(row,[],[{"state":"attached"}])
    (tmp_path/"issue4632-brickell-r4-12991-cleared-group-once.json").write_text("ambiguous")
    with pytest.raises(RuntimeError):b.ready_phase(row,[],[])
    assert marker.read_text()==original

def test_governors_original_producer_scope_and_corrected_group(monkeypatch,tmp_path):
    from studio_produce import queued_governors_recovery as gov
    from render import concurrent_claim as cc
    assert p.scoped_job({"id":gov.REQUEST},{"job_id":gov.JOB})
    assert not gov.scoped_job({"id":gov.REQUEST},{"job_id":"replacement"})
    assert not gov.scoped_job({"id":"replacement"},{"job_id":gov.JOB})
    assert len(gov.SOURCES)==8 and len({x[5] for x in gov.SOURCES})==8
    assert gov.GROUP.startswith(gov.PARENT_UUID+"|governors-source-")
    assert sum(112+(i>=4) for i in range(8))==900
    target=next(iter(gov.TARGETS))
    with pytest.raises(RuntimeError,match="governors_source_revision_unverified"):
        monkeypatch.setattr(cc,"snapshot",lambda _: {})
        cc._group({"id":target})
    monkeypatch.setattr(gov,"revised",lambda row:row=={"exact":True})
    monkeypatch.setattr(cc,"snapshot",lambda _:{"exact":True})
    assert cc._group({"id":target})==gov.GROUP

def test_governors_corrected_package_exact_30_seconds_and_fails_on_source_drift(monkeypatch):
    from studio_produce import queued_governors_recovery as gov
    rid,spec=next(iter(gov.TARGETS.items()))
    old=[{"url":"old","src":"old","startFrame":i*22,"durationFrames":22,"overlay":None} for i in range(8)]
    row=dict(airtable_record_id=rid,id=spec[1],output_number=spec[0],content_item_id=gov.PARENT_UUID,content_profile_id=gov.PROFILE,platform=spec[3],studio_output_type=spec[4],aspect_ratio="9:16",output_filename="studio-original.mp4",render_clip_list=old,render_clip_list_text="[]",render_total_frames=178,thumbnail_url="old",output_caption="old caption",selected_assets={"production_request_record_id":gov.REQUEST,"selected_clips":[{} for _ in old],"render_prep":{}},error_messages={"Voiceover_URL":gov.VOICE_URL,"Music_URL":gov.MUSIC_URL,"Music_Volume":.6,"Composition_ID":"ChicagoShiningPhotoSequence","Studio_Effective_Video_Duration_Seconds":30})
    monkeypatch.setattr(gov,"original",lambda row,claims:True)
    patch=gov.build_patch(row,"a"*64)
    import json
    assert "render_clip_list_text" not in patch
    # JSONB generated text uses database key ordering and whitespace rather
    # than the producer's compact serialization. Validate semantic parity.
    revised={**row,**patch,"render_clip_list_text":json.dumps(patch["render_clip_list"],sort_keys=True)}
    assert gov.revised(revised)
    assert gov.revised({**revised,"render_clip_list_text":json.dumps(patch["render_clip_list"],separators=(",",":"))})
    assert not gov.revised({**revised,"render_clip_list_text":"[]"})
    assert not gov.revised({**revised,"render_clip_list_text":"not json"})
    assert len(patch["render_clip_list"])==8 and sum(x["durationFrames"] for x in patch["render_clip_list"])==900
    assert patch["error_messages"][gov.MARKER]["original_sources"]["render_clip_list"]==old
    assert row["output_caption"]=="old caption" and row["render_total_frames"]==178
    from copy import deepcopy
    bad=deepcopy(revised);bad["render_clip_list"][0]["url"]="https://example.invalid"
    assert not gov.revised(bad)
    bad=deepcopy(revised);bad["render_total_frames"]=178
    assert not gov.revised(bad)


def test_governors_source_revision_preserves_exhausted_original_receipt(tmp_path,monkeypatch):
    from studio_produce import queued_governors_recovery as gov
    monkeypatch.setenv("STUDIO_WORKLOAD_GOVERNOR_ENABLED","true")
    monkeypatch.setenv("STUDIO_GOVERNOR_DB_PATH",str(tmp_path/"governor.sqlite3"))
    monkeypatch.delenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY",raising=False)
    monkeypatch.delenv("PIPELINE_RUNNER_RECOVERY_PRODUCER_ONLY",raising=False)
    g.enqueue(gov.REQUEST)
    def park():
        with g._connect() as db:
            db.execute("UPDATE producer_jobs SET state='paused',token=NULL,lease_until=NULL,consecutive_yields=? WHERE request_id=?",(g.MAX_CONSECUTIVE_YIELDS,gov.REQUEST))
    def revision(**kwargs):
        return g.rearm_parked_story_job(gov.REQUEST,gov.JOB,committed_render=True,source_revision=gov.CANDIDATE,**kwargs)
    park()
    assert revision()=="recovery_admission_unavailable"
    assert g.rearm_parked_story_job(gov.REQUEST,gov.JOB,committed_render=True)=="rearmed"
    park()
    with g._connect() as db:
        old=tuple(db.execute("SELECT * FROM producer_story_recovery_admissions WHERE request_id=?",(gov.REQUEST,)).fetchone())
    assert g.rearm_parked_story_job(gov.REQUEST,gov.JOB,committed_render=True)=="story_recovery_budget_exhausted"
    assert g.rearm_parked_story_job(gov.REQUEST,gov.JOB,committed_render=True,source_revision="x"*64)=="recovery_admission_unavailable"
    assert g.rearm_parked_story_job(gov.REQUEST,"replacement",committed_render=True,source_revision=gov.CANDIDATE)=="recovery_admission_unavailable"
    assert g.rearm_parked_story_job(gov.REQUEST,gov.JOB,source_revision=gov.CANDIDATE)=="recovery_admission_unavailable"
    assert revision()=="rearmed"
    assert revision()=="not_parked"
    claim=g.claim_next()
    assert claim and claim[0]==gov.REQUEST and g.job_valid(*claim)
    assert revision()=="not_parked"
    park()
    assert revision()=="story_recovery_budget_exhausted"
    with g._connect() as db:
        assert tuple(db.execute("SELECT * FROM producer_story_recovery_admissions WHERE request_id=?",(gov.REQUEST,)).fetchone())==old
        rows=db.execute("SELECT request_id,job_id,revision FROM producer_source_revision_admissions").fetchall()
        assert [tuple(row) for row in rows]==[(gov.REQUEST,gov.JOB,gov.CANDIDATE)]

def test_governors_corrective_checkpoint_is_exact():
    from studio_produce import queued_governors_recovery as gov
    job={"job_id":gov.JOB,"step":"render","route":"uploaded:photo_sequence",
         "detail":gov.CORRECTIVE_DETAIL,"updated_at":gov.CORRECTIVE_CHECKPOINT}
    assert gov.admission_revision(job)==gov.CORRECTIVE_TRANSACTION
    for change in ({"job_id":"replacement"},{"updated_at":"2026-12-16T12:53:26Z"},
                   {"step":"stamp"},{"route":"other"},{"paused":True},{"error":"new error"},
                   {"detail":"another failure"}):
        assert gov.admission_revision({**job,**change}) is None
    assert gov.admission_revision({**job,"detail":"Rendering 2/6 (canonical_render_claim_harvest)"})==gov.CANDIDATE

def test_governors_corrective_transaction_requires_and_preserves_both_receipts(tmp_path,monkeypatch):
    from studio_produce import queued_governors_recovery as gov
    monkeypatch.setenv("STUDIO_WORKLOAD_GOVERNOR_ENABLED","true")
    monkeypatch.setenv("STUDIO_GOVERNOR_DB_PATH",str(tmp_path/"governor.sqlite3"))
    monkeypatch.delenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY",raising=False)
    monkeypatch.delenv("PIPELINE_RUNNER_RECOVERY_PRODUCER_ONLY",raising=False)
    g.enqueue(gov.REQUEST)
    def park():
        with g._connect() as db:
            db.execute("UPDATE producer_jobs SET state='paused',token=NULL,lease_until=NULL,consecutive_yields=? WHERE request_id=?",(g.MAX_CONSECUTIVE_YIELDS,gov.REQUEST))
    def corrected():
        return g.rearm_parked_story_job(gov.REQUEST,gov.JOB,committed_render=True,source_revision=gov.CORRECTIVE_TRANSACTION)
    def receipts():
        with g._connect() as db:
            return (tuple(db.execute("SELECT * FROM producer_story_recovery_admissions WHERE request_id=?",(gov.REQUEST,)).fetchone()),
                    [tuple(x) for x in db.execute("SELECT * FROM producer_source_revision_admissions WHERE request_id=? ORDER BY revision",(gov.REQUEST,)).fetchall()])
    park()
    assert corrected()=="recovery_admission_unavailable"
    assert g.rearm_parked_story_job(gov.REQUEST,gov.JOB,committed_render=True)=="rearmed"
    park()
    assert corrected()=="recovery_admission_unavailable"
    assert g.rearm_parked_story_job(gov.REQUEST,gov.JOB,committed_render=True,source_revision=gov.CANDIDATE)=="rearmed"
    park()
    old=receipts()
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET token='owned' WHERE request_id=?",(gov.REQUEST,))
    assert corrected()=="parked_claim_unverified"
    park()
    assert corrected()=="rearmed"
    new=receipts()
    assert new[0]==old[0]
    assert len(new[1])==2 and old[1][0] in new[1]
    assert any(row[2]==gov.CORRECTIVE_TRANSACTION for row in new[1])
    assert corrected()=="not_parked"
    park()
    assert corrected()=="story_recovery_budget_exhausted"
    assert receipts()==new
