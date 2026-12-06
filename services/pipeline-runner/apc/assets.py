from __future__ import annotations

from typing import Any

from airtable.client import AirtableClient
from airtable.constants import CAROUSEL_SLIDES_TABLE
from apc.common import ci
from apc.constants import ASSET_READY, CHILD_FINISHED, MAX_SLIDES, PUBLIC_MEDIA_BASE
from asset.helpers import parse_int
from carousel.constants import C9_FINAL_SLIDES_VIEW
from render.fields import field, field_str


def _sort_key(record: dict[str, Any]) -> tuple[int, int]:
    return (
        parse_int(field(record, "Current Order"), 10**9) or 10**9,
        parse_int(field(record, "Slide Number"), 10**9) or 10**9,
    )


def output_slide_formula(output_id: str, extra: str = "") -> str:
    safe = str(output_id or "").replace("\\", "\\\\").replace('"', '\\"')
    # Token boundaries: Output 1076 must not match PO_Output_ID [10760].
    clause = f'FIND(",{safe},", "," & ARRAYJOIN({{PO_Output_ID}}) & ",")>0'
    return f"AND({clause},{extra})" if extra else clause


def list_output_slides(
    client: AirtableClient,
    output_id: str,
    *,
    extra: str = "",
    view: str | None = None,
    max_records: int = MAX_SLIDES,
) -> list[dict[str, Any]]:
    rows = client.list_records(
        CAROUSEL_SLIDES_TABLE,
        formula=output_slide_formula(output_id, extra),
        view=view,
        max_records=max_records,
    )
    return sorted(rows, key=_sort_key)


def instagram_first_ten(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Keep original slots 1..10; never substitute overflow for a missing slot."""
    selected = {}
    for row in rows:
        if field(row, "Deleted From Carousel") is True:
            continue
        order = current_order(row)
        if not 1 <= order <= MAX_SLIDES:
            continue
        if order in selected or not row.get("id"):
            return []
        selected[order] = row
    return [selected[k] for k in sorted(selected)]


def _complete_prefix(rows: list[dict[str, Any]]) -> bool:
    return (len(rows) >= 2
            and [current_order(row) for row in rows] == list(range(1, len(rows) + 1)))


def list_final_slides(client: AirtableClient, output_id: str) -> list[dict[str, Any]]:
    rows = instagram_first_ten(list_output_slides(
        client, output_id, view=C9_FINAL_SLIDES_VIEW,
        max_records=max(40, MAX_SLIDES * 4),
    ))
    # C9 can omit an approved cover (#1076). Never substitute slide 11.
    if not _complete_prefix(rows) or not any(bool(field(row, "Is Cover")) for row in rows):
        ready = instagram_first_ten(list_ready_public_assets(client, output_id))
        covers = [row for row in ready if bool(field(row, "Is Cover"))]
        if (_complete_prefix(ready) and len(covers) == 1
                and current_order(covers[0]) == 1
                and all(bool(field(row, "Approved For Final")) for row in ready)):
            return ready
    return rows if _complete_prefix(rows) else []


def list_child_slides(client: AirtableClient, output_id: str) -> list[dict[str, Any]]:
    return instagram_first_ten(list_output_slides(
        client, output_id, extra='{IG_Child_Container_ID}!=BLANK()',
        max_records=max(40, MAX_SLIDES * 4),
    ))


def list_finished_children(client: AirtableClient, output_id: str) -> list[dict[str, Any]]:
    return instagram_first_ten(list_output_slides(
        client, output_id,
        extra=f'{{IG_Child_Container_Status}}="{CHILD_FINISHED}",{{IG_Child_Container_ID}}!=BLANK()',
        max_records=max(40, MAX_SLIDES * 4),
    ))


def list_ready_public_assets(client: AirtableClient, output_id: str) -> list[dict[str, Any]]:
    return instagram_first_ten(list_output_slides(
        client, output_id, extra=f'{{IG_Public_Asset_Status}}="{ASSET_READY}"',
        max_records=max(40, MAX_SLIDES * 4),
    ))


def current_order(slide: dict[str, Any]) -> int:
    return parse_int(field(slide, "Current Order"), parse_int(field(slide, "Slide Number"), 0) or 0) or 0


def _branded_url(*urls: str) -> str:
    for url in urls:
        if url and ("/lettered/" in url or "/watermarked/" in url):
            return url
    return ""


def source_image_url(slide: dict[str, Any]) -> str:
    watermarked = field_str(slide, "Watermarked Image URL")
    final = field_str(slide, "Final Image URL")
    current = field_str(slide, "Current Image URL")
    asset = field_str(slide, "Asset_4x5_Public_URL")
    public = field_str(slide, "IG_Public_Asset_URL")
    branded = _branded_url(watermarked, final, current, asset, public)
    if branded:
        return branded
    if current:
        return current
    if asset:
        return asset
    return ""


def r2_object_key(prefix: str, output_id: Any, slide: dict[str, Any]) -> str:
    order = current_order(slide)
    padded = f"{order:02d}" if order < 10 else str(order)
    return f"{str(prefix or '').strip().strip('/')}/output-{output_id}/slide-{padded}.jpg"


def public_asset_url(key: str) -> str:
    return f"{PUBLIC_MEDIA_BASE}/{key.lstrip('/')}"


def saved_public_url(source_url: str, generated_url: str) -> str:
    if "/lettered/" in source_url or "/watermarked/" in source_url:
        return source_url
    return generated_url


def child_ids(slides: list[dict[str, Any]]) -> list[str]:
    return [field_str(slide, "IG_Child_Container_ID") for slide in slides if field_str(slide, "IG_Child_Container_ID")]


def child_finished(slide: dict[str, Any]) -> bool:
    status = ci(field_str(slide, "IG_Child_Container_Status"))
    return status in {ci(CHILD_FINISHED), "published"}


def child_terminal(slide: dict[str, Any]) -> bool:
    return ci(field_str(slide, "IG_Child_Container_Status")) in {ci("ERROR"), ci("EXPIRED")}
