"""PO_Output_ID must match Output 1076 exactly — never 10760/10766/10767.

Substring FIND/LIKE emptied AP2C's linked children for Past Due tip 1076
(stored=0, expected=10) while slides with FINISHED containers existed.
"""
from __future__ import annotations

from airtable.constants import CAROUSEL_SLIDES_TABLE
from apc.assets import output_slide_formula
from fbs1.slides import slide_formula as fbs1_slide_formula
from fb.assets import _slide_owner_clause
from supabase_formula import formula_to_postgrest_filter
from ttd.assets import slide_formula as ttd_slide_formula


def _assert_exact_po(filter_text: str, token: str = "1076") -> None:
    assert filter_text is not None
    assert f'fields->>PO_Output_ID.eq."[{token}]"' in filter_text
    assert f"fields->>PO_Output_ID.eq.{token}" in filter_text
    assert f"like.*{token}*" not in filter_text
    # Neighboring output numbers must not satisfy the filter text.
    assert f'eq."[10760]"' not in filter_text
    assert "eq.10760" not in filter_text


def test_apc_output_slide_formula_uses_token_boundaries():
    formula = output_slide_formula("1076", '{IG_Child_Container_ID}!=BLANK()')
    assert 'FIND(",1076,", "," & ARRAYJOIN({PO_Output_ID}) & ",")>0' in formula
    assert 'FIND("1076",ARRAYJOIN({PO_Output_ID}))' not in formula
    translated = formula_to_postgrest_filter(CAROUSEL_SLIDES_TABLE, formula)
    _assert_exact_po(translated)


def test_legacy_unbounded_find_still_translates_exact():
    """Old callers keep working; PostgREST side is exact, not LIKE."""
    legacy = 'FIND("1076",ARRAYJOIN({PO_Output_ID}))>0'
    translated = formula_to_postgrest_filter(CAROUSEL_SLIDES_TABLE, legacy)
    _assert_exact_po(translated)


def test_fb_ttd_fbs1_slide_formulas_exact():
    fb = _slide_owner_clause("1076")
    assert 'FIND(",1076,",' in fb
    _assert_exact_po(formula_to_postgrest_filter(CAROUSEL_SLIDES_TABLE, fb))
    ttd = ttd_slide_formula("1076")
    _assert_exact_po(formula_to_postgrest_filter(CAROUSEL_SLIDES_TABLE, ttd))
    fbs1 = fbs1_slide_formula("1076")
    _assert_exact_po(formula_to_postgrest_filter(CAROUSEL_SLIDES_TABLE, fbs1))
