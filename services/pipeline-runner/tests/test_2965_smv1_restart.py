import hashlib
import subprocess
import sys
import time
import pytest
import requests
from studio_produce import workload_governor as g
from item4 import restart_recovery as rr

@pytest.fixture(autouse=True)
def isolated(tmp_path,monkeypatch):
    monkeypatch.setenv("STUDIO_WORKLOAD_GOVERNOR_ENABLED","true")
    monkeypatch.setenv("STUDIO_GOVERNOR_DB_PATH",str(tmp_path/"governor.sqlite"))
    monkeypatch.delenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY",raising=False)

def test_maintenance_fences_new_roots_but_not_active_children():
    token="a"*32
    with g.resource_slot("smv1_drain",wait_seconds=0):
        assert g.set_smv1_maintenance(token,begin=True)
        with g.resource_slot("transfer",key="recOne",wait_seconds=0):
            assert g.resource_active("transfer","recOne")
    g.enqueue("recProducer")
    assert g.claim_next() is None
    assert not g.claim_worker_heavy("recWorker","b"*32)
    with pytest.raises(g.AdmissionDeferred):
        with g.resource_slot("smv1_drain",wait_seconds=0):
            pytest.fail("maintenance must block root")
    assert not g.set_smv1_maintenance("b"*32,begin=False)
    assert g.set_smv1_maintenance(token,begin=False)
    with g.resource_slot("smv1_drain",wait_seconds=0):
        assert g.snapshot()["active_resource_slots"]["smv1_drain"]==1

def test_real_child_exit_does_not_require_twenty_minute_expiry(monkeypatch):
    code="from studio_produce import workload_governor as g; import os; c=g.resource_slot('smv1_drain',key='dead',wait_seconds=0); c.__enter__(); os._exit(0)"
    subprocess.run([sys.executable,"-c",code],check=True,timeout=20)
    with pytest.raises(g.AdmissionDeferred):
        with g.resource_slot("smv1_drain",wait_seconds=0):
            pytest.fail("first observation needs settling grace")
    with g._connect() as db:
        assert db.execute("SELECT owner_dead_seen_at FROM resource_leases WHERE lease_key='dead'").fetchone()[0]
        db.execute("UPDATE resource_leases SET owner_dead_seen_at=? WHERE lease_key='dead'",(time.time()-121,))
    with g.resource_slot("smv1_drain",key="new",wait_seconds=0):
        assert not g.resource_active("smv1_drain","dead")
        assert g.resource_active("smv1_drain","new")

def test_unknown_live_and_cross_host_leases_are_preserved():
    with g._connect() as db:
        for scope,key,pid in [("smv1_drain","legacy",None),("photo_group","live",g.os.getpid()),("worker_heavy","remote",999999)]:
            db.execute("INSERT INTO resource_leases(scope,lease_key,token,lease_until,owner_pid,owner_dead_seen_at) VALUES(?,?,?,?,?,?)",(scope,key,key,time.time()+500,pid,time.time()-500))
    with pytest.raises(g.AdmissionDeferred):
        with g.resource_slot("smv1_drain",wait_seconds=0):
            pytest.fail("unknown ownership must fail closed")
    assert g.resource_active("smv1_drain","legacy")
    assert g.resource_active("photo_group","live")
    assert g.resource_active("worker_heavy","remote")

class Drive:
    def __init__(self): self.files={};self.uploads=0;self.ids=0;self.lost=True
    def generate_file_id(self): self.ids+=1;return "drive-reserved"
    def get_file(self,fid,**kw):
        if fid not in self.files:
            response=requests.Response();response.status_code=404
            raise requests.HTTPError(response=response)
        return self.files[fid]
    def upload_file(self,folder,name,data,mime,*,reserved_id):
        self.uploads+=1
        self.files[reserved_id]={"id":reserved_id,"name":name,"mimeType":mime,"size":str(len(data)),"md5Checksum":hashlib.md5(data,usedforsecurity=False).hexdigest(),"parents":[folder],"trashed":False}
        if self.lost: self.lost=False;raise requests.Timeout("response lost")
        return self.files[reserved_id]

def test_upload_commit_then_lost_response_uses_same_id_and_media_identity():
    first="2026-11-24T00:00:00+00:00"
    second="2026-11-24T00:01:00+00:00"
    drive=Drive()
    with g.resource_slot("transfer",key="recCrop",wait_seconds=0):
        rr.register_claim("recCrop","transfer",first)
        with pytest.raises(requests.Timeout):
            rr.reserved_upload(drive,"recCrop","transfer","folder","photo.jpg",b"bytes",claim_at=first)
        prior=rr.receipt("recCrop")
    with g.resource_slot("transfer",key="recCrop",wait_seconds=0):
        rr.register_claim("recCrop","transfer",second)
        with pytest.raises(g.AdmissionDeferred):
            rr.reserved_upload(drive,"recCrop","transfer","folder","photo.jpg",b"bytes",claim_at=first)
        f,m=rr.reserved_upload(drive,"recCrop","transfer","folder","photo.jpg",b"bytes",claim_at=second)
        assert f["id"]==prior["drive_id"] and m==prior["media_id"]
        assert drive.uploads==1 and drive.ids==1
        with pytest.raises(RuntimeError,match="bytes or destination changed"):
            rr.reserved_upload(drive,"recCrop","transfer","folder","photo.jpg",b"changed",claim_at=second)

def test_recovery_requires_exact_claim_and_positive_death(monkeypatch):
    monkeypatch.setattr(rr.time,"time",lambda:rr._instant("2026-11-24T00:10:00Z").timestamp())
    with g.resource_slot("transfer",key="recCrop",wait_seconds=0):
        rr.register_claim("recCrop","transfer","2026-11-24T00:00:00+00:00")
    assert not rr.recoverable_claim("recCrop","transfer","2026-11-24T00:00:00Z")
    monkeypatch.setattr(g,"_process_definitely_exited",lambda pid:True)
    assert rr.recoverable_claim("recCrop","transfer","2026-11-24T00:00:00Z")
    assert not rr.recoverable_claim("recCrop","different","2026-11-24T00:00:00Z")
    assert not rr.recoverable_claim("recCrop","transfer","2026-11-24T00:01:00Z")
    assert not rr.recoverable_claim("recLegacy","transfer","2026-11-24T00:00:00Z")
    with g.resource_slot("transfer",key="recCrop",wait_seconds=0):
        assert not rr.recoverable_claim("recCrop","transfer","2026-11-24T00:00:00Z")

def test_completion_is_exact_claim_cas_and_preserves_payload(monkeypatch):
    import supabase_pipeline
    stamp="2026-11-24T00:00:00+00:00"
    class Client: _settings={}
    calls=[]
    def rest(settings,path,method,body=None,**kw):
        calls.append((path,method,body))
        if method=="GET": return [{"airtable_record_id":"recCrop","payload":{"transfer_id":"tid","source_asset_id":"original"}}]
        return [{"airtable_record_id":"recCrop","status":"Ready","payload":body["payload"]}]
    monkeypatch.setattr(supabase_pipeline,"_rest",rest)
    with g.resource_slot("transfer",key="recCrop",wait_seconds=0):
        rr.register_claim("recCrop","tid",stamp)
        result=rr.finish_claim(Client(),"recCrop","tid",stamp,{"Transfer_Status":"Ready","Drive_File_ID":"reserved"})
        assert result["payload"]=={"transfer_id":"tid","source_asset_id":"original","drive_file_id":"reserved"}
        assert calls[1][1]=="PATCH" and "status=eq.Processing" in calls[1][0] and "last_attempt_at=eq." in calls[1][0] and "payload=eq." in calls[1][0]
    with pytest.raises(g.AdmissionDeferred):
        rr.finish_claim(Client(),"recCrop","tid",stamp,{"Transfer_Status":"Ready"})
    assert len(calls)==2

def test_restart_queue_is_persistent_bounded_and_admission_aware():
    assert rr.remember_request("recExact")
    assert rr.remember_request("recExact")
    assert not rr.remember_request("recTest","test-only")
    with g._connect() as db:
        assert db.execute("SELECT count(*) FROM smv1_pending_requests").fetchone()[0]==1
        db.execute("UPDATE smv1_pending_requests SET next_at=0")
    assert rr.next_request()=="recExact"
    token="c"*32
    assert g.set_smv1_maintenance(token,begin=True)
    assert rr.next_request() is None
    assert g.set_smv1_maintenance(token,begin=False)
    for _ in range(8): rr.defer_request("recExact")
    assert rr.next_request() is None
    with g._connect() as db:
        assert db.execute("SELECT failures FROM smv1_pending_requests").fetchone()[0]==8
    rr.finish_request("recExact")
    with g._connect() as db:
        assert db.execute("SELECT count(*) FROM smv1_pending_requests").fetchone()[0]==0

def test_deploy_script_fences_before_normal_stop_and_releases():
    from pathlib import Path
    script=(Path(__file__).resolve().parents[3]/"deploy/local-services/Deploy-SMService.ps1").read_text(encoding="utf-8")
    normal=script.split("Write-Step '5/8  Stop only the selected service'",1)[1]
    assert normal.index("Enter-Smv1DeploymentMaintenance")<normal.index("Stop-LocalService")
    assert "finally { Exit-Smv1DeploymentMaintenance }" in normal
    assert "legacy runner busy; defer bootstrap" in script

def test_unreadable_runner_stop_defers_without_elevation_or_pid_only_task():
    from pathlib import Path
    script=(Path(__file__).resolve().parents[3]/"deploy/local-services/Deploy-SMService.ps1").read_text(encoding="utf-8")
    stop=script.split("function Stop-LocalService",1)[1].split("foreach ($listener in $listeners)",1)[0]
    runner=stop.split("if ($Service -eq 'pipeline-runner')",1)[1]
    assert "runner listener process identity unverified; stop deferred" in runner
    assert "runner runtime identity unverified; stop deferred" in runner
    assert runner.index("runner listener process identity unverified") < runner.index("$target.Kill()")
    assert runner.index("$target.Handle") < runner.index("$currentOwners") < runner.index("$target.Kill()")
    assert "runner launcher identity changed" in runner
    assert "$current.CreationDate -ne $proc.CreationDate" in runner
    assert "runner exact process termination failed; stop deferred" in runner
    for old in ("Stop-UnreadableRunnerListener", "Stop-RunnerListenerElevated", "Start-RunnerConsentStop",
                "unreadableDrainStop", "Clear-RunnerForcedElevation"):
        assert old not in script
    assert "taskkill.exe" not in runner

def test_elevated_owner_migration_requires_fixed_limited_start_before_mutation():
    from pathlib import Path
    root=Path(__file__).resolve().parents[3]/"deploy/local-services"
    script=(root/"Deploy-SMService.ps1").read_text(encoding="utf-8")
    control=(root/"Runner-LimitedControl.ps1").read_text(encoding="utf-8")
    assert script.index("Runner limited start task must be provisioned") < script.index("Write-Step '4/8")
    assert "RunnerLimitedControl -Mode Check" in script
    assert "RunnerLimitedControl -Mode Start" in script
    assert "LogonType S4U -RunLevel Limited" in control
    assert "Start-ScheduledTask -TaskName $TaskName" in control
    assert control.index("task busy or port occupied") < control.index("Start-ScheduledTask -TaskName $TaskName")
    assert "$proc.SessionId -ne 0" in control and "$owner.Sid -ne $Sid" in control
    assert "$info.LastTaskResult -ne 0" in control
    assert "RunLevel Highest" not in control and "taskkill.exe" not in control
    assert "-Verb RunAs" not in control
    assert "No matching" in control and "return @()" in control


def test_empty_listen_table_releases_the_port_and_clears_orphaned_maintenance():
    from pathlib import Path
    script=(Path(__file__).resolve().parents[3]/"deploy/local-services/Deploy-SMService.ps1").read_text(encoding="utf-8")
    enter=script.split("function Enter-Smv1DeploymentMaintenance",1)[1].split("function Assert-RemotionDeploymentDrain",1)[0]
    assert "No matching" in enter
    assert "Clear-OrphanedRunnerMaintenance -Root $Root" in enter
    clear=script.split("function Clear-OrphanedRunnerMaintenance",1)[1].split("function Enter-Smv1DeploymentMaintenance",1)[0]
    assert "DELETE FROM smv1_maintenance WHERE singleton=1" in clear
    assert "STUDIO_GOVERNOR_DB_PATH" in clear
    stop=script.split("function Stop-LocalService",1)[1].split("if ($Service -eq 'remotion-renderer')",1)[0]
    assert "No matching" in stop


def test_settled_local_failure_recovers_without_process_exit():
    stamp="2026-11-24T00:00:00+00:00"
    with g.resource_slot("transfer",key="recCrop",wait_seconds=0):
        rr.register_claim("recCrop","tid",stamp)
        rr.mark_settled("recCrop")
        assert not rr.recoverable_claim("recCrop","tid",stamp)
    assert rr.recoverable_claim("recCrop","tid",stamp)
    with g.resource_slot("transfer",key="recCrop",wait_seconds=0):
        rr.register_claim("recCrop","tid","2026-11-24T00:01:00+00:00")
        assert rr.receipt("recCrop")["settled_at"] is None


def test_aged_unreserved_claim_recovery_is_fenced(monkeypatch):
    from datetime import datetime, timezone, timedelta
    stamp=(datetime.now(timezone.utc)-timedelta(hours=3)).isoformat()
    monkeypatch.setattr(g,"_process_definitely_exited",lambda pid:False)
    with g.resource_slot("transfer",key="recCrop",wait_seconds=0):
        rr.register_claim("recCrop","tid",stamp)
        assert not rr.recoverable_claim("recCrop","tid",stamp)
    assert rr.recoverable_claim("recCrop","tid",stamp)
    assert not rr.recoverable_claim("recCrop","wrong",stamp)
    assert not rr.recoverable_claim("recCrop","tid",datetime.now(timezone.utc).isoformat())
    for field,value in (("drive_id","reserved"),("media_id","reserved"),("digest","digest"),("size",1),("folder","folder"),("filename","file")):
        with g._connect() as db:
            db.execute(f"UPDATE smv1_crop_attempts SET {field}=? WHERE record_id='recCrop'",(value,))
        assert not rr.recoverable_claim("recCrop","tid",stamp)
        with g._connect() as db:
            db.execute(f"UPDATE smv1_crop_attempts SET {field}=NULL WHERE record_id='recCrop'")
    with g.resource_slot("transfer",key="recCrop",wait_seconds=0):
        assert not rr.recoverable_claim("recCrop","tid",stamp)


def test_provider_reservation_cannot_commit_after_lease_loss(monkeypatch):
    stamp="2026-11-24T00:00:00+00:00"
    drive=Drive()
    def lose_lease():
        with g._connect() as db:
            db.execute("DELETE FROM resource_leases WHERE scope='transfer' AND lease_key='recCrop'")
        return "never-upload"
    monkeypatch.setattr(drive,"generate_file_id",lose_lease)
    with g.resource_slot("transfer",key="recCrop",wait_seconds=0):
        rr.register_claim("recCrop","tid",stamp)
        with pytest.raises(RuntimeError,match="reservation changed"):
            rr.reserved_upload(drive,"recCrop","tid","folder","photo.jpg",b"bytes",claim_at=stamp)
    assert drive.uploads==0 and rr.receipt("recCrop")["drive_id"] is None


@pytest.mark.parametrize("case", ["valid", "source_drive_mismatch", "generated_drive_mismatch",
    "missing_source", "ambiguous_media", "typed_conflict", "alias_conflict", "lost_claim", "bad_readback"])
def test_4874_gallery_completion_typed_lineage_is_same_claim_cas(monkeypatch,case):
    import supabase_pipeline
    stamp="2026-12-18T00:00:00+00:00"
    source="rec"+"s"*14
    generated="rec"+"g"*14
    source_uuid="85f7554e-7341-4cc0-a04a-4360bf79d01f"
    generated_uuid="20dd8cd5-e63e-4f66-ae53-b7117fcf2d5d"
    prior={"airtable_record_id":"recCrop","source_media_asset_id":None,"generated_media_asset_id":None,
        "payload":{"asset_kind":"Platform Variant","aspect_ratio":"4:5","transfer_id":"tid",
        "source_media_asset_id":source,"source_drive_file_id":"original","source_order":7}}
    if case=="typed_conflict":
        prior["source_media_asset_id"]=generated_uuid
    if case=="missing_source":
        prior["payload"].pop("source_media_asset_id")
    if case=="alias_conflict":
        prior["payload"]["media_asset_record_id"]=source
    writes=[]
    def rest(settings,path,method,body=None,**kw):
        if method=="GET" and path.startswith("studio_media_transfer_queue?"):
            return [prior]
        if method=="GET" and path.startswith("media_assets?"):
            is_source=source in path
            ident,compat,drive=(source_uuid,source,"original") if is_source else (generated_uuid,generated,"derivative")
            if (is_source and case=="source_drive_mismatch") or (not is_source and case=="generated_drive_mismatch"):
                drive="wrong"
            row={"id":ident,"airtable_record_id":compat,"google_drive_file_id":drive}
            return [row,row] if case=="ambiguous_media" else [row]
        assert method=="PATCH" and path.startswith("studio_media_transfer_queue?")
        writes.append((path,body,kw))
        if case=="lost_claim":
            return []
        out={"airtable_record_id":"recCrop",**body}
        if case=="bad_readback":
            out["generated_media_asset_id"]=None
        return [out]
    monkeypatch.setattr(supabase_pipeline,"_rest",rest)
    class Client: _settings={}
    fields={"Transfer_Status":"Ready","Drive_File_ID":"derivative","Media_Asset_Record_ID":generated,
        "Generated_Media_Asset":[generated]}
    with g.resource_slot("transfer",key="recCrop",wait_seconds=0):
        rr.register_claim("recCrop","tid",stamp)
        if case=="valid":
            result=rr.finish_claim(Client(),"recCrop","tid",stamp,fields)
            assert result["source_media_asset_id"]==source_uuid
            assert result["generated_media_asset_id"]==generated_uuid
            assert result["payload"]["source_order"]==7
        else:
            with pytest.raises(g.AdmissionDeferred):
                rr.finish_claim(Client(),"recCrop","tid",stamp,fields)
    if case in ("valid","lost_claim","bad_readback"):
        assert len(writes)==1
        path,body,kw=writes[0]
        assert "status=eq.Processing" in path and "last_attempt_at=eq." in path and "payload=eq." in path
        assert "source_media_asset_id=is.null" in path and "generated_media_asset_id=is.null" in path
        assert body["source_media_asset_id"]==source_uuid and body["generated_media_asset_id"]==generated_uuid
        assert kw["prefer"]=="return=representation"
    else:
        assert writes==[]


@pytest.mark.parametrize("case,expected", [("valid", True), ("truncated", False), ("small", False), ("png", False), ("rotated", False)])
def test_4874_gallery_geometry_requires_full_pixel_decode(case, expected):
    import io
    from PIL import Image
    from item4.processor import _gallery_variant_geometry_valid

    size = (720, 900) if case == "small" else (1080, 1350)
    out = io.BytesIO()
    im = Image.new("RGB", size, "red")
    if case == "rotated":
        exif = im.getexif()
        exif[274] = 6
        im.save(out, format="JPEG", exif=exif)
    else:
        im.save(out, format="PNG" if case == "png" else "JPEG")
    data = out.getvalue()
    if case == "truncated":
        data = data[:-500]
        # Header and verify() alone accept this broken JPEG.
        with Image.open(io.BytesIO(data)) as partial:
            assert partial.size == (1080, 1350)
            partial.verify()
    assert _gallery_variant_geometry_valid(data) is expected


@pytest.mark.parametrize("route", ["single", "group", "uploaded"])
@pytest.mark.parametrize("case", ["valid", "undersized", "unavailable", "partial"])
def test_4874_existing_gallery_routes_never_reupload(monkeypatch, route, case):
    import io
    from PIL import Image
    from item4 import processor as p
    from unittest.mock import Mock

    out = io.BytesIO()
    Image.new("RGB", (720, 900) if case == "undersized" else (1080, 1350)).save(out, format="JPEG")
    row = {"id": "recCrop", "fields": {
        "Asset_Kind": "Platform Variant", "Aspect_Ratio": "4:5",
        "Transfer_Status": "Drive Uploaded" if route == "uploaded" else "Pending",
        "Transfer_ID": "tid", "Target_Drive_Folder_ID": "folder",
        "Source_Drive_File_ID": "original", "Drive_File_ID": "derivative",
        "Media_Asset_Record_ID": "" if case == "partial" else "recMedia",
    }}
    client, drive, variant = Mock(), Mock(), Mock()
    if case == "unavailable":
        drive.download_file.side_effect = OSError("read failed")
    else:
        drive.download_file.return_value = (out.getvalue(), "image/jpeg")
    claim, finish, ensure = Mock(return_value="stamp"), Mock(), Mock()
    monkeypatch.setattr(p, "_claim_row", claim)
    monkeypatch.setattr(p.restart_recovery, "finish_claim", finish)
    monkeypatch.setattr(p, "ensure_media_asset", ensure)
    def run():
        if route == "single":
            return p._process_variant_pending(client, drive, variant, row)
        if route == "group":
            return p.process_variant_group(client, drive, variant, [row])
        return p._process_variant_drive_uploaded(client, row, drive)
    if case == "valid":
        assert run()
        claim.assert_called_once()
        finish.assert_called_once()
        assert finish.call_args.kwargs["verified_existing_drive_id"] == "derivative"
    else:
        with pytest.raises(g.AdmissionDeferred):
            run()
        claim.assert_not_called()
        finish.assert_not_called()
    ensure.assert_not_called()
    client.update_record.assert_not_called()
    drive.upload_file.assert_not_called()
    variant.render.assert_not_called()


@pytest.mark.parametrize("status", ["Pending", "Processing", "Drive Uploaded", "Ready"])
def test_4874_error_fallback_preserves_existing_gallery_receipt(monkeypatch, status):
    from item4 import processor as p
    from unittest.mock import Mock
    client = Mock()
    fields = {"Asset_Kind": "Platform Variant", "Aspect_Ratio": "4:5",
              "Transfer_Status": status, "Drive_File_ID": "existing", "Media_Asset_Record_ID": "media"}
    p._fail_row(client, "recCrop", "timeout", retryable=True, existing_fields=fields)
    client.update_record.assert_not_called()


def test_4874_ungoverned_stale_processing_does_not_certify_or_replay_gallery(monkeypatch):
    from item4 import processor as p
    from unittest.mock import Mock
    client = Mock()
    client.list_records.return_value = [{"id": "recCrop", "fields": {
        "Asset_Kind": "Platform Variant", "Aspect_Ratio": "4:5",
        "Transfer_Status": "Processing", "Drive_File_ID": "existing",
        "Media_Asset_Record_ID": "media", "Last_Attempt_At": "2020-01-01T00:00:00Z"}}]
    monkeypatch.setattr(g, "enabled", lambda: False)
    monkeypatch.setattr(g, "resource_active", lambda *a: False)
    assert p.requeue_stale_processing(client) == 0
    client.update_record.assert_not_called()


def test_4874_geometry_proof_is_bound_to_existing_drive_identity(monkeypatch):
    from unittest.mock import Mock
    import supabase_pipeline
    prior = {"airtable_record_id": "recCrop", "source_media_asset_id": None,
             "generated_media_asset_id": None, "payload": {
                 "asset_kind": "Platform Variant", "aspect_ratio": "4:5",
                 "drive_file_id": "changed", "transfer_id": "tid"}}
    monkeypatch.setattr(rr, "read_claim", lambda *a: prior)
    rest = Mock()
    monkeypatch.setattr(supabase_pipeline, "_rest", rest)
    with pytest.raises(g.AdmissionDeferred, match="artifact identity changed"):
        rr.finish_claim(Mock(), "recCrop", "tid", "stamp", {"Transfer_Status": "Ready"},
                        verified_existing_drive_id="original")
    rest.assert_not_called()


@pytest.mark.parametrize("case", ["valid", "missing_marker", "ambiguous_marker", "wrong_raw",
    "held_source", "unowned", "missing_master", "duplicate_master", "wrong_master_drive",
    "wrong_master_media", "wrong_order", "changed_request", "changed_source_asset",
    "generated_alias", "unavailable_request"])
def test_4874_watermarked_alias_requires_exact_catalog_and_master_lineage(monkeypatch,case):
    import supabase_pipeline
    source="rec"+"s"*14
    generated="rec"+"g"*14
    request="rec"+"r"*14
    suuid="85f7554e-7341-4cc0-a04a-4360bf79d01f"
    guuid="20dd8cd5-e63e-4f66-ae53-b7117fcf2d5d"
    prior={"source_media_asset_id":None,"generated_media_asset_id":None,
        "payload":{"source_media_asset_id":source,"source_drive_file_id":"raw",
        "source_asset_id":"asset","source_order":7,"production_request_record_id":request}}
    payload={**prior["payload"],"generated_media_asset_id":generated,
        "media_asset_record_id":generated,"drive_file_id":"derivative"}
    catalog={"id":suuid,"airtable_record_id":source,"google_drive_file_id":"branded",
        "active":True,"do_not_use":False,"asset_status":"Available",
        "metadata":{"rights_status":"Owned","asset_description":
        "Owned photo\n[watermarked:ChicagoShining - Chicago] Source master Drive ID: raw"}}
    master={"id":"asset","order":7,"media_asset_record_id":source,
        "google_drive_file_id":"branded","source_google_drive_file_id":"raw"}
    masters=[master]
    derived={"id":guuid,"airtable_record_id":generated,"google_drive_file_id":"derivative"}
    if case=="missing_marker": catalog["metadata"]["asset_description"]="Source master Drive ID: raw"
    if case=="ambiguous_marker": catalog["metadata"]["asset_description"]+="\nSource master Drive ID: other"
    if case=="wrong_raw": catalog["metadata"]["asset_description"]="[watermarked:Chicago] Source master Drive ID: other"
    if case=="held_source": catalog["do_not_use"]=True
    if case=="unowned": catalog["metadata"]["rights_status"]="Unknown"
    if case=="missing_master": masters=[]
    if case=="duplicate_master": masters.append(dict(master))
    if case=="wrong_master_drive": master["google_drive_file_id"]="wrong"
    if case=="wrong_master_media": master["media_asset_record_id"]=generated
    if case=="wrong_order": master["order"]=8
    if case=="changed_request": payload["production_request_record_id"]="rec"+"x"*14
    if case=="changed_source_asset": payload["source_asset_id"]="changed"
    if case=="generated_alias":
        derived={**catalog,"id":guuid,"airtable_record_id":generated}
        payload["drive_file_id"]="raw"
    reads=[]
    def rest(settings,path,method,**kwargs):
        assert method=="GET"
        reads.append(path)
        if path.startswith("media_assets?"):
            return [catalog if source in path else derived]
        assert path.startswith("production_requests?")
        if case=="unavailable_request": raise RuntimeError("unavailable")
        return [{"airtable_record_id":request,"master_assets":{"assets":masters}}]
    monkeypatch.setattr(supabase_pipeline,"_rest",rest)
    if case=="valid":
        assert rr._ready_gallery_lineage({},prior,payload)=={
            "source_media_asset_id":suuid,"generated_media_asset_id":guuid}
        assert len(reads)==3
    else:
        with pytest.raises(g.AdmissionDeferred):
            rr._ready_gallery_lineage({},prior,payload)
