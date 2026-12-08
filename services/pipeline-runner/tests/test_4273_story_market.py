from unittest.mock import Mock

import pytest

from sai1.processor import foreign_market_hashtags, strip_foreign_market_hashtags, validate_market_copy
from studio_produce.steps import apply_caption


@pytest.mark.parametrize("market,good,bad", [
    ("Chicago", "#ChicagoShining", "#LosAngeles"),
    ("Los Angeles", "#LosAngeles", "#Chicago"),
    ("New York City", "#NYC", "#MiamiShining"),
    ("Miami", "#Miami", "#VisitNYC"),
])
def test_market_hashtags(market, good, bad):
    caption = f"Enjoy the view. {good} {bad} #Travel"
    assert foreign_market_hashtags(caption, market) == {bad}
    clean = strip_foreign_market_hashtags(caption, market)
    assert bad not in clean and good in clean and "#Travel" in clean
    with pytest.raises(ValueError, match="cross-city hashtags"):
        validate_market_copy({"post_caption": caption}, market)


def test_inherited_caption_is_corrected_only_for_uncommitted_outputs():
    parent = {"id":"recParent", "fields":{"Caption":"Griffith Observatory #Chicago",
        "Hashtags":"#LosAngeles #Chicago"}}
    def row(ident, **fields):
        return {"id":ident, "fields":{"Output_Status":"In Production",
            "Output_Caption":"Griffith Observatory #Chicago","Output_Hashtags":"#Chicago #LosAngeles", **fields}}
    client = Mock()
    rows = [row("new"), row("approved", Review_Status="Approved"),
            row("owned", Remotion_Job_ID="job"), row("exact", Studio_Effective_Caption_Mode="Force Exact"),
            row("held", Do_Not_Publish=True), row("verified", Studio_Story_Voiceover_Receipt_JSON="{}")]
    apply_caption(client,parent,rows,{},market="Los Angeles",preserve_parent=True)
    assert client.update_record.call_count == 1
    args = client.update_record.call_args.args
    assert args[1] == "new"
    assert args[2]["Output_Hashtags"] == "#LosAngeles"
    assert "#Chicago" not in args[2]["Output_Caption"]
    assert "#LosAngeles" in args[2]["Output_Caption"]
    assert "#Chicago" in parent["fields"]["Caption"]
