"""Generic runner output lists may use the management projection.

List consumers do not read the audit and approval keys that projection omits.
Mutations re-read the stored bag, and exact record reads carry every stored column.
"""
from pathlib import Path

from supabase_pipeline import OUTPUT_GENERATED_COLUMNS, OUTPUT_STORED_COLUMNS

RUNNER = Path(__file__).resolve().parents[1]
OMITTED = (
    "Studio_3466_Owner_Creative_Copy_Repair_v1",
    "Studio_3466_Grand_Central_Rights_Responsibility_v1",
)


def test_runner_source_does_not_read_projection_omitted_audit_documents():
    hits = []
    for path in RUNNER.rglob("*.py"):
        if "tests" in path.parts:
            continue
        text = path.read_text(encoding="utf-8")
        for key in OMITTED:
            if key in text:
                hits.append(f"{path.relative_to(RUNNER)}:{key}")
    assert hits == []


def test_native_gallery_exact_reads_the_full_bag_before_writing_preflight():
    source = (RUNNER / "studio_produce" / "native_gallery.py").read_text(encoding="utf-8")
    exact = source.index("select=*&limit=2")
    write = source.index('bag["SM_Scheduling_Approval_Preflight_v1"]')
    assert exact < write


def test_partial_output_writes_reread_the_stored_receipt_bag():
    source = (RUNNER / "supabase_pipeline.py").read_text(encoding="utf-8")
    assert "def _merge_json_bag" in source
    assert 'select={column}&limit=1' in source
    reads = (RUNNER / "supabase_reads.py").read_text(encoding="utf-8")
    assert "error_messages:studio_management_scan_error_messages" in reads
    # Exact reads carry every stored column, including the unprojected bag;
    # only generated copies of those columns are left out.
    assert 'select = f"{columns},{_CONTENT_ITEM_REQUEST_EMBED}' in reads
    assert '"*" if record_id in full_row_targets else ",".join(OUTPUT_STORED_COLUMNS)' in reads
    assert "error_messages" in OUTPUT_STORED_COLUMNS
    assert not OUTPUT_GENERATED_COLUMNS.intersection(OUTPUT_STORED_COLUMNS)
