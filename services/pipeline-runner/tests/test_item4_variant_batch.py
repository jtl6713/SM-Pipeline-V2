import io

from PIL import Image

from item4.processor import group_pending_variant_rows, process_variant_group


def _jpeg_bytes() -> bytes:
    image = Image.new("RGB", (32, 32), (12, 40, 80))
    out = io.BytesIO()
    image.save(out, format="JPEG", quality=90)
    return out.getvalue()


def _variant_row(record_id: str, source_id: str, ratio: str) -> dict:
    return {
        "id": record_id,
        "fields": {
            "Asset_Kind": "Platform Variant",
            "Transfer_Status": "Pending",
            "Source_Drive_File_ID": source_id,
            "Target_Drive_Folder_ID": "folder",
            "Target_File_Name": f"{record_id}.jpg",
            "Aspect_Ratio": ratio,
            "Transfer_ID": f"tid-{record_id}",
            "Variant_Style": "center",
        },
    }


def test_group_pending_variant_rows_by_source():
    rows = [
        _variant_row("r1", "driveA", "9:16"),
        _variant_row("r2", "driveA", "4:5"),
        _variant_row("r3", "driveB", "9:16"),
        {
            "id": "preview",
            "fields": {
                "Asset_Kind": "Platform Variant",
                "Transfer_Status": "Ready",
                "Preview_Status": "Pending",
                "Source_Drive_File_ID": "driveA",
            },
        },
    ]
    groups, leftover = group_pending_variant_rows(rows)
    assert set(groups) == {"driveA", "driveB"}
    assert [row["id"] for row in groups["driveA"]] == ["r1", "r2"]
    assert leftover[0]["id"] == "preview"


def test_process_variant_group_downloads_once(monkeypatch):
    class FakeDrive:
        def __init__(self):
            self.downloads = 0
            self.uploads = 0

        def download_file(self, _file_id):
            self.downloads += 1
            return _jpeg_bytes(), "image/jpeg"

        def upload_file(self, _folder, _name, _body, _mime):
            self.uploads += 1
            return {"id": f"up{self.uploads}", "webViewLink": "https://drive.google.com/file/d/up/view"}

    class FakeVariant:
        def render(self, source, ratio, _gravity, **_kwargs):
            assert source[:3] == b"\xff\xd8\xff"
            if ratio == "4:5":
                out = io.BytesIO()
                Image.new("RGB", (1080, 1350)).save(out, format="JPEG")
                return out.getvalue()
            return f"crop-{ratio}".encode()

    class FakeAirtable:
        def update_record(self, *_args, **_kwargs):
            return {}

    monkeypatch.setattr("item4.processor.ensure_media_asset", lambda *_args, **_kwargs: "recMedia")
    drive = FakeDrive()
    rows = [
        _variant_row("r1", "driveA", "9:16"),
        _variant_row("r2", "driveA", "4:5"),
        _variant_row("r3", "driveA", "16:9"),
    ]
    results = process_variant_group(FakeAirtable(), drive, FakeVariant(), rows)
    assert drive.downloads == 1
    assert drive.uploads == 3
    assert [row["ratio"] for row in results] == ["9:16", "4:5", "16:9"]


def test_matching_production_jpeg_skips_variant_service(monkeypatch):
    from item4.processor import _reuse_matching_frame
    out = io.BytesIO()
    Image.new("RGB", (1080, 1920), (12, 40, 80)).save(out, format="JPEG")
    source = out.getvalue()
    assert _reuse_matching_frame(source, "9:16", "center") == source
    assert _reuse_matching_frame(source, "4:5", "center") is None
    assert _reuse_matching_frame(source, "9:16", "focal:0.2,0.3") is None


def test_nonproduction_frame_keeps_transform():
    from item4.processor import _reuse_matching_frame
    # Matching ratio alone is not enough: expected canonical dimensions,
    # lettering/watermark composition and finalization must remain intact.
    out = io.BytesIO()
    Image.new("RGB", (540, 960)).save(out, format="JPEG")
    assert _reuse_matching_frame(out.getvalue(), "9:16", "center") is None


def test_shared_source_same_ratio_renders_once(monkeypatch):
    class FakeDrive:
        def __init__(self):
            self.downloads = 0
            self.uploads = 0

        def download_file(self, _file_id):
            self.downloads += 1
            return _jpeg_bytes(), "image/jpeg"

        def upload_file(self, _folder, _name, _data, _mime):
            self.uploads += 1
            return {"id": f"up{self.uploads}", "webViewLink": "https://drive.google.com/file/d/up/view"}

    class FakeVariant:
        def __init__(self):
            self.renders = 0

        def render(self, _source, _ratio, _gravity, **_kwargs):
            self.renders += 1
            return b"cropped"

    class FakeAirtable:
        def update_record(self, *_args, **_kwargs):
            pass

    monkeypatch.setattr("item4.processor.ensure_media_asset", lambda *_args, **_kwargs: "recMedia")
    drive = FakeDrive()
    variant = FakeVariant()
    rows = [_variant_row(f"r{i}", "shared", "9:16") for i in range(6)]
    results = process_variant_group(FakeAirtable(), drive, variant, rows)
    assert len(results) == 6
    assert drive.downloads == 1
    assert variant.renders == 1
    assert drive.uploads == 6


def test_hd_original_vertical_frame_skips_upscale():
    from item4.processor import _reuse_matching_frame
    out = io.BytesIO()
    Image.new("RGB", (720, 1280)).save(out, format="JPEG")
    assert _reuse_matching_frame(out.getvalue(), "9:16", "center") == out.getvalue()


def test_persistent_cache_skips_transform_and_source_download(monkeypatch):
    from item4.processor import process_variant_group
    class FakeClient:
        def __init__(self):
            self.updates = []
        def list_records(self, *args, **kwargs):
            return [self.previous]
        def update_record(self, _table, rid, patch, **kwargs):
            self.updates.append((rid, patch))
    class FakeDrive:
        def download_file(self, *_args):
            raise AssertionError("cache hit must not download or regenerate")
    class FakeVariant:
        def render(self, *_args, **kwargs):
            raise AssertionError("cache hit must not render")
    row = _variant_row("new", "source-drive", "9:16")
    row["fields"].update({
        "Source_Asset_ID": "asset-one", "Source_R2_Key": "revision-one",
        "Source_Size_Bytes": 45232, "Content_Profile": [{"id": "recProfile"}],
    })
    older = _variant_row("older", "source-drive", "9:16")
    older["fields"].update({
        "Source_Asset_ID": "asset-one", "Source_R2_Key": "revision-one",
        "Source_Size_Bytes": 45232, "Content_Profile": [{"id": "recProfile"}],
        "Target_File_Name": "asset__fill-crop-v2.jpg", "Drive_File_ID": "cachedDrive",
        "Transfer_Status": "Ready",
        "Media_Asset_Record_ID": "recMedia",
    })
    client = FakeClient()
    client.previous = older
    monkeypatch.setattr("item4.processor._production_profile", lambda _client, _fields: ("recProfile", "Chicago"))
    result = process_variant_group(client, FakeDrive(), FakeVariant(), [row])
    assert result[0]["route"] == "variant_persistent_cache_reuse"
    assert result[0]["drive_file_id"] == "cachedDrive"


def test_governed_multi_ratio_group_drains_without_nested_transfer_leases(monkeypatch, tmp_path):
    """#2873: exercise the real SQLite cap=1 with two ratios of one source."""
    from item4 import processor as p
    from studio_produce import workload_governor as g

    monkeypatch.setenv("STUDIO_WORKLOAD_GOVERNOR_ENABLED", "true")
    monkeypatch.setenv("STUDIO_GOVERNOR_DB_PATH", str(tmp_path / "governor.sqlite"))
    monkeypatch.setenv("STUDIO_MAX_PRODUCER_JOBS", "1")
    monkeypatch.setenv("STUDIO_MAX_PHOTO_GROUPS", "2")
    monkeypatch.setenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY", "false")
    # Fail immediately on unexpected nested acquisition instead of waiting 60s.
    # The real context manager is still used for every admitted lease.
    from contextlib import contextmanager
    real_slot = g.resource_slot

    @contextmanager
    def checked_slot(scope, **kwargs):
        if scope == "transfer":
            assert g.snapshot()["active_resource_slots"]["transfer"] == 0
            assert kwargs["limit"] == 1
        with real_slot(scope, **kwargs):
            yield

    monkeypatch.setattr(g, "resource_slot", checked_slot)
    rows = {
        rid: _variant_row(rid, "same-drive", ratio)
        for rid, ratio in [("recCropA", "4:5"), ("recCropB", "9:16")]
    }

    class FakeClient:
        def get_record(self, _table, rid):
            return rows[rid]

    monkeypatch.setattr(p, "AirtableClient", FakeClient)
    monkeypatch.setattr(p, "requeue_stale_processing", lambda *a, **kw: 0)
    monkeypatch.setattr(p, "pipeline_settings", lambda *a: None)
    monkeypatch.setattr(p, "GoogleDriveClient", lambda: object())
    monkeypatch.setattr(p, "VariantServiceClient", lambda *a: object())
    monkeypatch.setattr(p, "select_eligible_rows", lambda *a, **kw: [
        row for row in rows.values() if row["fields"]["Transfer_Status"] == "Pending"
    ])
    processed = []

    def process(client, drive, variant, batch, **kwargs):
        assert len(batch) == 1
        row = batch[0]
        assert g.resource_active("transfer", row["id"])
        assert g.snapshot()["active_resource_slots"]["transfer"] == 1
        row["fields"]["Transfer_Status"] = "Ready"
        processed.append(row["id"])
        return [{"queue_record_id": row["id"], "route": "variant"}]

    monkeypatch.setattr(p, "process_variant_group", process)
    result = p.process_drain(production_request_record_id="recPilsen",
                             photo_workers=1, max_followup=0)
    assert result["processed_count"] == 2
    assert processed == ["recCropA", "recCropB"]
    assert g.snapshot()["active_resource_slots"]["transfer"] == 0
    assert g.snapshot()["active_resource_slots"]["photo_group"] == 0
    assert g.snapshot()["max_jobs"] == 1
    # A repeated drain must not process the same canonical Ready rows again.
    assert p.process_drain(production_request_record_id="recPilsen",
                           photo_workers=1, max_followup=0)["processed_count"] == 0


def test_ambiguous_cache_binding_never_falls_through_to_upload(monkeypatch):
    import pytest
    from item4 import processor as p
    row = _variant_row("new", "source", "9:16")
    cached = _variant_row("cached", "source", "9:16")
    monkeypatch.setattr(p.governor, "enabled", lambda: False)
    monkeypatch.setattr(p, "_claim_row", lambda *a: None)
    monkeypatch.setattr(p, "_find_persistent_variant", lambda *a: cached)
    def lost_response(*args):
        raise TimeoutError("canonical Ready response lost")
    monkeypatch.setattr(p, "_apply_cached_variant", lost_response)
    class NoPhysicalWrites:
        def download_file(self, *args):
            pytest.fail("ambiguous cache binding must never regenerate")
        def upload_file(self, *args):
            pytest.fail("ambiguous cache binding must never create Drive object")
        def render(self, *args, **kwargs):
            pytest.fail("ambiguous cache binding must never render")
    io = NoPhysicalWrites()
    with pytest.raises(TimeoutError, match="response lost"):
        p.process_variant_group(object(), io, io, [row])


def test_unverified_cache_read_is_not_a_miss(monkeypatch):
    import pytest
    from item4 import processor as p
    row = _variant_row("new", "source", "9:16")
    row["fields"]["Source_Asset_ID"] = "asset-one"
    class Unavailable:
        def list_records(self, *args, **kwargs):
            raise TimeoutError("canonical read unavailable")
    monkeypatch.setattr(p.governor, "enabled", lambda: True)
    with pytest.raises(p.governor.AdmissionDeferred, match="lookup unverified"):
        p._find_persistent_variant(Unavailable(), row)
    monkeypatch.setattr(p.governor, "enabled", lambda: False)
    with pytest.raises(TimeoutError):
        p._find_persistent_variant(Unavailable(), row)


def test_cache_rejects_wrong_status_source_ratio_folder_or_test_scope(monkeypatch):
    from item4 import processor as p
    row = _variant_row("new", "source", "9:16")
    row["fields"].update({"Source_Asset_ID": "asset-one", "Source_Size_Bytes": 123})
    prior = _variant_row("prior", "source", "9:16")
    prior["fields"].update({"Source_Asset_ID": "asset-one", "Source_Size_Bytes": 123,
        "Transfer_Status": "Ready", "Drive_File_ID": "verified-drive", "Media_Asset_Record_ID": "recMedia",
        "Target_File_Name": "asset__" + p.VARIANT_RECIPE_VERSION + ".jpg"})
    class Client:
        def list_records(self, *args, **kwargs):
            return [prior]
    monkeypatch.setattr(p, "_production_profile", lambda *a: ("recProfile", "Chicago"))
    assert p._find_persistent_variant(Client(), row) is prior
    for field, bad in [("Transfer_Status", "Pending"), ("Asset_Kind", "Master Original"),
                       ("Source_Drive_File_ID", "other"), ("Aspect_Ratio", "4:5"),
                       ("Target_Drive_Folder_ID", "other"), ("Test_Run_ID", "test-only")]:
        before = prior["fields"].get(field)
        prior["fields"][field] = bad
        assert p._find_persistent_variant(Client(), row) is None
        prior["fields"][field] = before


def test_shared_preview_provenance_and_exact_upload_receipt():
    import hashlib
    import pytest
    from item4.processor import _process_preview_pending
    from supabase_pipeline import _queue_row
    data = b"fixture-image-bytes"
    row = {"id": "recPreview", "fields": {"Asset_Kind": "Platform Variant",
        "Drive_File_ID": "drive-source", "Production_Request_Record_ID": "recRequest",
        "Transfer_ID": "ITEM4-VARIANT-test", "Source_Extension": "jpg"}}
    class Client:
        def __init__(self): self.updates = []
        def update_record(self, table, rid, fields):
            self.updates.append(fields)
    class Drive:
        def download_file(self, fid): return data, "image/jpeg"
    class R2:
        def __init__(self, mode): self.mode = mode
        def preview_key(self, request, transfer, suffix):
            return f"studio/previews/item4/{request}/{transfer}{suffix}"
        def preview_url(self, key): return f"https://media.chicagoshining.com/{key}"
        def put_object(self, key, content, content_type):
            good = {"ok": True, "key": key, "public_url": self.preview_url(key)}
            if self.mode == "bad_key": good["key"] = "other"
            if self.mode == "bad_url": good["public_url"] = "other"
            if self.mode == "false": good["ok"] = False
            if self.mode == "bad_size": good["size"] = 1
            if self.mode == "ambiguous": return {"ok": True}
            return good
    for mode in ("bad_key", "bad_url", "false", "bad_size", "ambiguous"):
        client = Client()
        with pytest.raises(RuntimeError, match="receipt unverified"):
            _process_preview_pending(client, Drive(), None, R2(mode), row)
        assert client.updates == []
    client = Client()
    _process_preview_pending(client, Drive(), None, R2("good"), row)
    assert len(client.updates) == 1
    fields = client.updates[0]
    assert fields["Preview_Status"] == "Ready"
    receipt = fields["Preview_Artifact_Lifecycle"]
    assert receipt["provider_key"] == fields["Preview_R2_Key"]
    assert receipt["output_sha256"] == hashlib.sha256(data).hexdigest()
    assert receipt["output_bytes"] == len(data)
    assert receipt["retention_state"] == "protected_pending_dependency_verification"
    assert receipt["upload_receipt_verified"] is True
    assert receipt["provider_bytes_verified"] is False
    assert _queue_row({"fields": fields})["payload"]["preview_artifact_lifecycle_v1"] == receipt


def test_4874_native_gallery_frame_floor_preserves_hd_video_reuse():
    from item4.processor import _reuse_matching_frame, _gallery_variant_geometry_valid
    def jpeg(size):
        out = io.BytesIO()
        Image.new("RGB", size).save(out, format="JPEG")
        return out.getvalue()
    small = jpeg((720, 900))
    exact = jpeg((1080, 1350))
    large = jpeg((2160, 2700))
    vertical = jpeg((720, 1280))
    assert _reuse_matching_frame(small, "4:5", "center") is None
    assert not _gallery_variant_geometry_valid(small)
    assert _reuse_matching_frame(exact, "4:5", "center") == exact
    assert _reuse_matching_frame(large, "4:5", "center") == large
    assert _reuse_matching_frame(vertical, "9:16", "center") == vertical
    assert not _gallery_variant_geometry_valid(vertical)
    assert not _gallery_variant_geometry_valid(b"not a jpeg")
    assert _reuse_matching_frame(exact, "4:5", "focal:0.2,0.3") is None


def test_4874_undersized_variant_never_uploads(monkeypatch):
    import pytest
    from item4 import processor as p
    monkeypatch.setattr(p, "_production_profile", lambda *a: ("recProfile", "NYC"))
    monkeypatch.setattr(p, "profile_requires_watermark", lambda *a: False)
    out = io.BytesIO()
    Image.new("RGB", (720, 900)).save(out, format="JPEG")
    # Neither object implements a write method: guard must run first.
    with pytest.raises(RuntimeError, match="geometry invalid before upload"):
        p._complete_variant_upload(object(), object(),
                                   _variant_row("recCrop", "source", "4:5"), out.getvalue())


def test_4874_persistent_gallery_cache_requires_actual_geometry(monkeypatch):
    import pytest
    from item4 import processor as p
    monkeypatch.setattr(p, "_production_profile", lambda *a: ("recProfile", "NYC"))
    monkeypatch.setattr(p.governor, "enabled", lambda: True)
    row = _variant_row("new", "source", "4:5")
    row["fields"].update({"Source_Asset_ID": "asset-one", "Source_Size_Bytes": 123})
    prior = _variant_row("prior", "source", "4:5")
    prior["fields"].update({"Source_Asset_ID": "asset-one", "Source_Size_Bytes": 123,
        "Transfer_Status": "Ready", "Drive_File_ID": "verified-drive", "Media_Asset_Record_ID": "recMedia",
        "Target_File_Name": "asset__" + p.VARIANT_RECIPE_VERSION + ".jpg"})
    class Client:
        def list_records(self, *args, **kwargs):
            return [prior]
    class Drive:
        size = (720, 900)
        unavailable = False
        def download_file(self, ident):
            assert ident == "verified-drive"
            if self.unavailable:
                raise TimeoutError("unverified provider read")
            out = io.BytesIO()
            Image.new("RGB", self.size).save(out, format="JPEG")
            return out.getvalue(), "image/jpeg"
    drive = Drive()
    assert p._find_persistent_variant(Client(), row, drive) is None
    drive.size = (1080, 1350)
    assert p._find_persistent_variant(Client(), row, drive) is prior
    drive.unavailable = True
    with pytest.raises(p.governor.AdmissionDeferred, match="lookup unverified"):
        p._find_persistent_variant(Client(), row, drive)
