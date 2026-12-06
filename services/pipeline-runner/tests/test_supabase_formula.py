"""Allowlisted Airtable formula → PostgREST filters."""

from airtable.constants import CAROUSEL_SLIDES_TABLE, CONTENT_ITEMS_TABLE, PLATFORM_OUTPUTS_TABLE
from lettering.formulas import lettering_production_formula
from p3.formulas import p3_duplicate_output_formula, p3_mapping_formula, p3_seeded_outputs_formula
from r3.formulas import r3_production_formula
from studio_produce.context import outputs_formula
from supabase_formula import attach_formula_filter, formula_to_postgrest_filter
from t1.formulas import t1_production_formula


def test_text_find_and_spaced_link_find():
    notes = formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE,
        'FIND("Studio exact source authority", {Asset_Selection_Notes} & "") > 0',
    )
    assert notes == "error_messages->>Asset_Selection_Notes.like.*Studio exact source authority*"
    missing = formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE,
        'FIND("https://render.example",{Remotion_Status_URL})=0',
    )
    assert missing is not None
    assert "not.like.*https://render.example*" in missing
    assets = formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE,
        "FIND('drive-id', {Selected_Assets_JSON} & '') > 0",
    )
    assert assets == "selected_assets_text.like.*drive-id*"
    spaced = formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE,
        'FIND(",102,", "," & ARRAYJOIN({Content_Item}) & ",") > 0',
    )
    assert spaced == "content_number.eq.102"


def test_snapshotted_runner_views():
    from datetime import datetime
    from zoneinfo import ZoneInfo

    from supabase_views import view_to_postgrest_filter

    now = datetime(2026, 11, 12, 15, 0, tzinfo=ZoneInfo("America/Chicago"))
    rendering = view_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE, "R5 - Rendering Jobs to Poll", now=now,
    )
    assert rendering is not None
    assert "render_status.eq.Rendering" in rendering
    assert "final_file_url" in rendering
    retry = view_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE, "R2B - Retry Asset Selection", now=now,
    )
    assert retry is not None
    assert "content_item_id.not.is.null" in retry
    assert "Asset_Selection_Attempt_Count.lt.5" in retry
    assert "lt.2026-11-13T06:00:00Z" in retry
    assert "render_clip_list" in retry
    assert view_to_postgrest_filter(PLATFORM_OUTPUTS_TABLE, "Ready Queue") is None
    from airtable.constants import MEDIA_ASSETS_TABLE

    a3 = view_to_postgrest_filter(MEDIA_ASSETS_TABLE, "viwf6dxUJrMx2yNoe")
    assert a3 and "classification_status" in a3
    profile_blank = formula_to_postgrest_filter(
        MEDIA_ASSETS_TABLE, "{Content_Profile}!=BLANK()",
    )
    assert profile_blank and "content_profile_airtable_id" in profile_blank
    assert "metadata->>Content_Profile" not in (profile_blank or "")
    c6 = view_to_postgrest_filter(MEDIA_ASSETS_TABLE, "C6 - Active Small Branding Watermark")
    assert c6 and "Watermark_Small" in c6
    a4 = view_to_postgrest_filter(MEDIA_ASSETS_TABLE, "viwQv8PDtE8qXwMPk")
    assert a4 and "google_drive_file_id.not.is.null" in a4
    r2v = view_to_postgrest_filter(MEDIA_ASSETS_TABLE, "viwDawMj0aiPtSM4P")
    assert r2v and "Raw%20Footage" in r2v and "Classified" in r2v
    r2m = view_to_postgrest_filter(MEDIA_ASSETS_TABLE, "R2 - Available Classified Music Assets")
    assert r2m and "asset_role.eq.Music" in r2m
    legacy = view_to_postgrest_filter(CONTENT_ITEMS_TABLE, "viwwnVJVPqfy7iYJK")
    assert legacy is not None
    assert "platform_output_count" in legacy
    package = view_to_postgrest_filter(
        CONTENT_ITEMS_TABLE, "P1 - Ready for Package Generation",
    )
    assert package is not None
    assert "Source_Candidate" in package
    assert formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE, '{Platform}="Instagram"',
    ) == "platform.eq.Instagram"
    assert formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE,
        'FIND("recParent", ARRAYJOIN({Content_Item}))',
    ) is None
    assert formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE,
        'OR({Platform}="TikTok",{Platform}="Instagram")',
    ) == "or(platform.eq.TikTok,platform.eq.Instagram)"
    assert formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE,
        'OR({Platform}="TikTok",FIND("233",ARRAYJOIN({PO_Output_ID}))>0)',
    ) is None
    assert formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE, '{Format}!="Story"',
    ) == "format.neq.Story"
    assert formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE,
        'FIND("233",ARRAYJOIN({PO_Output_ID}))>0',
    ) is None


def test_carousel_po_output_find_and_retry_now():
    slide = formula_to_postgrest_filter(
        CAROUSEL_SLIDES_TABLE,
        'AND(FIND("9172",ARRAYJOIN({PO_Output_ID}))>0,'
        '{Shared_Asset_Approved}=1,{Asset_4x5_Public_Status}="Ready",'
        '{Asset_4x5_Public_URL}!=BLANK())',
    )
    assert slide is not None
    assert 'fields->>PO_Output_ID.eq."[9172]"' in slide
    assert "fields->>PO_Output_ID.eq.9172" in slide
    assert "fields->>PO_Output_ID.like.*9172*" not in slide
    assert "Shared_Asset_Approved" in slide
    assert "Asset_4x5_Public_Status.eq.Ready" in slide
    retry = formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE,
        "IS_BEFORE({Publish_Next_Retry_At},NOW())",
    )
    assert retry is not None
    assert "publish_next_retry_at.lt." in retry
    assert formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE,
        "IS_BEFORE({Publish_Next_Retry_At},DATETIME_PARSE('2026-01-01'))",
    ) is None



def test_apc_carousel_supabase_ready_and_child_predicates():
    """AP0C/1C/2C stage readback must not silently query the closed archive."""
    ready = formula_to_postgrest_filter(
        CAROUSEL_SLIDES_TABLE,
        'AND(FIND("10631",ARRAYJOIN({PO_Output_ID}))>0,'
        '{IG_Public_Asset_Status}="Ready")',
    )
    assert ready is not None
    assert 'fields->>PO_Output_ID.eq."[10631]"' in ready
    assert "fields->>PO_Output_ID.eq.10631" in ready
    assert "fields->>PO_Output_ID.like.*10631*" not in ready
    assert "fields->>IG_Public_Asset_Status.eq.Ready" in ready
    assert "IG_Public_Asset_Status.eq.Ready" in attach_formula_filter(
        "carousel_slides?select=*", ready,
    )

    child = formula_to_postgrest_filter(
        CAROUSEL_SLIDES_TABLE,
        'AND(FIND("10631",ARRAYJOIN({PO_Output_ID}))>0,'
        '{IG_Child_Container_ID}!=BLANK())',
    )
    assert child is not None
    assert "IG_Child_Container_ID.not.is.null" in child

    finished = formula_to_postgrest_filter(
        CAROUSEL_SLIDES_TABLE,
        'AND(FIND("10631",ARRAYJOIN({PO_Output_ID}))>0,'
        '{IG_Child_Container_Status}="FINISHED",'
        '{IG_Child_Container_ID}!=BLANK())',
    )
    assert finished is not None
    assert "fields->>IG_Child_Container_Status.eq.FINISHED" in finished
    assert "IG_Child_Container_ID.not.is.null" in finished

def test_produce_output_link_finds():
    content_number = formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE,
        'FIND(",102,", "," & ARRAYJOIN({Content_Item}) & ",")>0',
    )
    assert content_number == "content_number.eq.102"
    parent = "recParent12345678"
    content_rec = formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE,
        f'FIND("{parent}", ARRAYJOIN({{Content_Item}}))',
    )
    assert content_rec == f"content_item_airtable_id.eq.{parent}"
    request_id = "recRequest1234567"
    request_link = formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE,
        f'FIND("{request_id}", ARRAYJOIN({{Production_Request_Output}}))',
    )
    assert request_link == f"production_request_output_text.like.*{request_id}*"
    path = attach_formula_filter("platform_outputs?select=*&limit=50", content_number)
    assert "content_number.eq.102" in path
    assert "and=" in path
    assert formula_to_postgrest_filter(
        CONTENT_ITEMS_TABLE,
        'FIND(",102,", "," & ARRAYJOIN({Content_Item}) & ",")>0',
    ) is None
    wrapped = (
        'AND(FIND(",102,", "," & ARRAYJOIN({Content_Item}) & ",")>0,'
        'OR({Output_Status}="Planned",{Output_Status}="In Production"))'
    )
    wrapped_filter = formula_to_postgrest_filter(PLATFORM_OUTPUTS_TABLE, wrapped)
    assert wrapped_filter is not None
    assert "content_number.eq.102" in wrapped_filter
    assert "or(output_status.eq.Planned,output_status.eq.In Production)" in wrapped_filter
    wrapped_path = attach_formula_filter("platform_outputs?select=*&limit=50", wrapped_filter)
    assert "content_number.eq.102" in wrapped_path
    assert "output_status.eq.Planned" in wrapped_path
    assert formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE,
        'OR(FIND(",102,", "," & ARRAYJOIN({Content_Item}) & ",")>0,{Platform}="TikTok")',
    ) == "or(content_number.eq.102,platform.eq.TikTok)"
    parent = "recParent12345678"
    request_id = "recRequest1234567"
    assert formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE, outputs_formula(request_id, parent, 102),
    ) == "content_number.eq.102"
    assert formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE, outputs_formula(request_id, parent, None),
    ) == f"content_item_airtable_id.eq.{parent}"
    assert formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE, outputs_formula(request_id, None, None),
    ) == f"production_request_output_text.like.*{request_id}*"


def test_or_of_allowlisted_predicates():
    lettering = formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE, lettering_production_formula(),
    )
    assert lettering is not None
    assert "or(output_status.eq.Ready for Review,output_status.eq.In Production)" in lettering
    assert formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE, t1_production_formula(),
    ) is not None
    r3 = formula_to_postgrest_filter(PLATFORM_OUTPUTS_TABLE, r3_production_formula())
    assert r3 is not None
    assert "format.neq.Story" in r3
    assert "or(format.eq.Vertical Short Video," in r3
    assert formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE,
        'OR({Output_Title}="Hello, world",{Platform}="TikTok")',
    ) is None
    assert formula_to_postgrest_filter(
        CONTENT_ITEMS_TABLE,
        'OR({Content_Status}="Idea Approved",{Content_Status}="Ready for Script")',
    ) == "or(content_status.eq.Idea Approved,content_status.eq.Ready for Script)"


def test_p3_output_formulas_compose_the_content_link():
    seeded = formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE, p3_seeded_outputs_formula("102"),
    )
    assert seeded is not None
    assert "content_number.eq.102" in seeded
    assert "production_request_output_text" in seeded
    assert "or(output_status.eq.Planned,output_status.eq.In Production)" in seeded
    duplicate = formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE,
        p3_duplicate_output_formula("102", "Instagram", "Reel"),
    )
    assert duplicate == "and(content_number.eq.102,platform.eq.Instagram,format.eq.Reel)"
    assert formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE, p3_mapping_formula("Instagram,TikTok", "Reel"),
    ) is None


def test_nested_and_blank_and_record_id():
    formula = (
        'AND(RECORD_ID()="recABCDEFGHIJKLMN",'
        'AND({Test_Run_ID}=BLANK(),{Render_Status}="Ready for Render"))'
    )
    got = formula_to_postgrest_filter(PLATFORM_OUTPUTS_TABLE, formula)
    assert "airtable_record_id.eq.recABCDEFGHIJKLMN" in got
    assert "or(test_run_id.is.null,test_run_id.eq.)" in got
    assert "render_status.eq.Ready for Render" in got
    path = attach_formula_filter("platform_outputs?select=*&limit=1", got)
    assert "Ready%20for%20Render" in path
    assert "%2520" not in path


def test_due_now_formulas_use_stored_columns():
    due = formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE, "{YouTube_Action_Due_Now}=1",
    )
    assert due is not None
    assert "platform.eq.YouTube" in due
    assert "DATETIME_" not in due
    assert formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE, "{TTD0_Asset_Route_Ready}=1",
    ) is None
    assert formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE, "{Assets_Need_Resolution}=1",
    ) is None


def test_orch_auto_publish_and_left_prefix():
    from orch.formulas import TTD_GUARD, TTD_RETRY_PREFIX

    assert formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE, "{Auto_Publish_Enabled}=1",
    ) is not None
    assert "auto_publish_enabled" in formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE, "{Auto_Publish_Enabled}=1",
    )
    guard = formula_to_postgrest_filter(PLATFORM_OUTPUTS_TABLE, TTD_GUARD)
    assert guard is not None
    assert "auto_publish_enabled" in guard
    assert "publish_next_retry_at" in guard
    retry = formula_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE,
        TTD_RETRY_PREFIX + 'LEFT({Publish_Error_Stage},4)="TTD0"))',
    )
    assert retry is not None
    assert "Publish_Error_Stage.like.TTD0*" in retry


def test_orch_ready_views_expand_due_now():
    from datetime import datetime, timezone

    from supabase_views import view_to_postgrest_filter

    now = datetime(2026, 11, 13, 18, 0, tzinfo=timezone.utc)
    ttd2 = view_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE, "TTD2 — Draft Processing", now=now,
    )
    assert ttd2 is not None
    assert "tiktok_draft_status.eq.Processing" in ttd2
    assert "publish_next_retry_at" in ttd2
    assert "TikTok_Draft_Action_Due_Now" not in ttd2
    yt0 = view_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE, "YT0 Ready for Package Validation", now=now,
    )
    assert yt0 is not None
    assert "platform.eq.YouTube" in yt0
    assert "YouTube_Action_Due_Now" not in yt0
    fb_retry = view_to_postgrest_filter(
        PLATFORM_OUTPUTS_TABLE, "FB — Retry Eligible", now=now,
    )
    assert fb_retry is not None
    assert "platform.eq.Facebook" in fb_retry


def test_content_not_checkbox_uses_extras_bag():
    got = formula_to_postgrest_filter(
        CONTENT_ITEMS_TABLE,
        'AND(RECORD_ID()="recContentABCDEF1",NOT({Do_Not_Produce}))',
    )
    assert "airtable_record_id.eq.recContentABCDEF1" in got
    assert "extras->>Do_Not_Produce" in got


def test_issue2464_ttd0_original_9x16_ready_formula_is_translatable():
    """Issue #2464: 9941 and 10015 are not empty galleries in Supabase."""
    from ttd.assets import slide_formula

    for output_id in ("9941", "10015"):
        formula = slide_formula(output_id)
        translated = formula_to_postgrest_filter(CAROUSEL_SLIDES_TABLE, formula)
        assert translated is not None, (output_id, formula)
        assert f'PO_Output_ID.eq."[{output_id}]"' in translated
        assert f"PO_Output_ID.eq.{output_id}" in translated
        assert f"PO_Output_ID.like.*{output_id}*" not in translated
        assert "fields->>Asset_9x16_Public_Status.eq.Ready" in translated
        assert "fields->>Asset_9x16_Public_URL.not.is.null" in translated
        assert "fields->>Asset_9x16_Public_URL.neq." in translated
        url = attach_formula_filter("carousel_slides?select=*", translated)
        assert "Asset_9x16_Public_Status" in url
        assert "Asset_9x16_Public_URL" in url


def test_issue2593_media_view_filter_is_not_double_wrapped_in_runner_queries():
    """C2239 music catalog broke when and=(...) was embedded as a second and leaf."""
    from airtable.constants import MEDIA_ASSETS_TABLE
    from supabase_views import view_to_postgrest_filter
    from urllib.parse import parse_qs, urlsplit

    for view in (
        "R2 - Available Classified Music Assets",
        "R2 - Available Classified Video Assets",
        "C6 - Active Small Branding Watermark",
    ):
        expression = view_to_postgrest_filter(MEDIA_ASSETS_TABLE, view)
        assert expression and expression.startswith("and=(")
        url = attach_formula_filter("media_assets?select=*&limit=20", expression)
        assert "&and=(and=" not in url, url
        assert "&and=%28and" not in url, url
        params = parse_qs(urlsplit("https://db.example/" + url).query)
        assert len(params["and"]) == 1
        assert params["and"][0].startswith("(")
        assert "asset_role.eq." in params["and"][0]

    # Old formula translators yield unprefixed logical expressions and must
    # retain their existing structural wrapping (unrelated publishing paths).
    existing = attach_formula_filter("platform_outputs?select=*", "and(platform.eq.Facebook,do_not_publish.eq.false)")
    assert "&and=(" in existing
    assert "&and=(and=" not in existing
    inline = attach_formula_filter("media_assets?select=*", "or=(asset_role.eq.Music,asset_role.eq.Logo)")
    assert "&or=(" in inline and "&and=(or=" not in inline


def test_a2_media_duplicate_formulas_preserve_exact_filename_and_numeric_size():
    from a2.dedupe import intake_duplicate_formulas
    from airtable.constants import MEDIA_ASSETS_TABLE

    checks = intake_duplicate_formulas("drive123", "Geneva Illinois 01.jpg", 4832107)
    assert [reason for _, reason in checks] == ["drive_id", "name_size"]
    assert formula_to_postgrest_filter(MEDIA_ASSETS_TABLE, checks[0][0]) == (
        "google_drive_file_id.eq.drive123"
    )
    translated = formula_to_postgrest_filter(MEDIA_ASSETS_TABLE, checks[1][0])
    assert translated == "and(asset_name.eq.Geneva Illinois 01.jpg,file_size_bytes.eq.4832107)"
    assert attach_formula_filter("media_assets?select=airtable_record_id&limit=1", translated) == (
        "media_assets?select=airtable_record_id&limit=1"
        "&and=(asset_name.eq.Geneva%20Illinois%2001.jpg,file_size_bytes.eq.4832107)"
    )
    for invalid in ("-1", "1.5", "9223372036854775808"):
        assert formula_to_postgrest_filter(
            MEDIA_ASSETS_TABLE, "{File_Size_Bytes}=" + invalid
        ) is None
    assert formula_to_postgrest_filter(PLATFORM_OUTPUTS_TABLE, "{File_Size_Bytes}=123") is None
    assert formula_to_postgrest_filter(MEDIA_ASSETS_TABLE, "{Unrelated_Number}=123") is None
