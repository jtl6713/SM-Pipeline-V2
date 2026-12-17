from __future__ import annotations

from sai1.constants import MAKE_SCENARIO_ID
from sai1.processor import process_request
from stages._carousel import run_named_stage
from config import StageRequest, StageResult


def run(request: StageRequest) -> StageResult:
    if request.extra.get("source") == "studio-factory-copy-alignment":
        from studio_produce.inherited_copy_alignment import assess_inherited_copy, review_inherited_copy
        market = str(request.extra.get("market") or "").strip()
        title = str(request.extra.get("title") or "").strip()
        caption = str(request.extra.get("caption") or "")
        assets = request.extra.get("assets")
        if not market or not isinstance(assets, list) or len(assets) > 25 or len(caption) > 5000:
            return StageResult(stage="sai1", status="error", message="copy alignment input invalid")
        result = assess_inherited_copy(market=market, title=title,
            parent={"fields": {"Caption": caption}}, assets=assets, reviewer=review_inherited_copy)
        return StageResult(stage="sai1", status="ok", message="copy alignment evaluated", details={"copy_alignment": result})
    needed = request.extra.get("needed")
    total = request.extra.get("total")
    try:
        needed_int = int(needed) if needed is not None else 0
    except (TypeError, ValueError):
        needed_int = 0
    try:
        total_int = int(total) if total is not None else None
    except (TypeError, ValueError):
        total_int = None
    return run_named_stage(
        "sai1",
        request,
        make_id=MAKE_SCENARIO_ID,
        process=process_request,
        kwargs={
            "title": str(request.extra.get("title") or "").strip(),
            "market": str(request.extra.get("market") or "").strip(),
            "covered_text": str(request.extra.get("covered_text") or "(none)"),
            "needed": needed_int,
            "total": total_int,
            "creative_guidance": request.extra.get("creative_guidance") if isinstance(request.extra.get("creative_guidance"), dict) else {},
            "dry_run": bool(request.extra.get("dry_run")),
        },
        skip_message="SAI1 did not return slide themes",
        ok_message="SAI1 returned {needed} themed slide(s)",
        dry_run_message="SAI1 dry-run preview (no OpenAI call)",
    )
