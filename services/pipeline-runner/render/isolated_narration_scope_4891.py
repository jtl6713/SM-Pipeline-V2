"""Deployment-pinned, owner-authorized #4891 exact cohort. No callers can
supply arbitrary IDs, scripts, URLs, timestamps or claim identifiers."""
import hashlib
import uuid
from pathlib import Path

SOURCE_FILES=("app.py","render/isolated_narration_scope_4891.py","render/isolated_narration_render_4891.py",
              "render/isolated_narration_runtime_4891.py","render/isolated_narration_audio_4891.py")

def source_identity(root=None):
    root=Path(root) if root else Path(__file__).resolve().parent.parent
    try:
        h=hashlib.sha256()
        for name in SOURCE_FILES:
            h.update(name.encode()+b"\\0"+(root/name).read_bytes().replace(b"\\r\\n",b"\\n")+b"\\0")
        return h.hexdigest()
    except OSError:
        return None

PROFILE="aa4b857d-e588-46aa-97ba-77cdd3c25dff"
VOICE="hv8WzBOrsvuSUeIQGOCM"
GROUPS={
  "little-tokyo-feed": {
    "caption": "Explore a cozy afternoon in Little Tokyo, Los Angeles—steaming bowls, matcha, manga shops, and neighborhood boutiques. Where would you start?",
    "hashtags": "#LosAngeles #LittleTokyoLA #JapaneseFood #LAEats #HiddenGems",
    "narration": "Spend an afternoon in Little Tokyo, Los Angeles. Explore the neighborhood at your own pace, from noodle shops and matcha counters to manga stores and little boutiques."
  },
  "ktown-feed": {
    "caption": "K-Town Neon Night in Los Angeles: neon lights, sizzling grills, and the energy of Koreatown after dark. Save this for your next LA night out.",
    "hashtags": "#LosAngeles #KoreatownLA #LANightlife #NeonNights #LAEats",
    "narration": "After dark, Los Angeles' Koreatown comes alive with glowing signs, lively streets, and the promise of a great late-night bite. Save K-Town for your next LA adventure."
  },
  "ktown-story": {
    "caption": "K-Town Neon Night in Los Angeles: neon lights, lively streets and late-night flavor.",
    "hashtags": "#LosAngeles #KoreatownLA #LANightlife #NeonNights #LAEats",
    "narration": "Koreatown after dark in Los Angeles: glowing signs, lively streets, and late-night flavor."
  }
}
OUTPUTS={
  "12977": {
    "record_id": "recnRiEibzoPjGorD",
    "output_id": "7556cc27-5b35-4d5a-a3b9-b10b6a41387d",
    "content_item_id": "a1198948-b07c-48a3-b561-85a4427dbc26",
    "expected_updated_at": "2026-12-18 05:34:54.695+00",
    "group": "little-tokyo-feed"
  },
  "13154": {
    "record_id": "reclzyAJvjBppnBeQ",
    "output_id": "a052d926-9026-4c1e-b4f9-549f26b7898f",
    "content_item_id": "a1198948-b07c-48a3-b561-85a4427dbc26",
    "expected_updated_at": "2026-12-18 05:44:53.801+00",
    "group": "little-tokyo-feed"
  },
  "13155": {
    "record_id": "recHsXbr3d6Hf9XBH",
    "output_id": "4f03fd77-5701-456d-a3d7-814dab097ec0",
    "content_item_id": "a1198948-b07c-48a3-b561-85a4427dbc26",
    "expected_updated_at": "2026-12-18 05:49:56.504+00",
    "group": "little-tokyo-feed"
  },
  "13156": {
    "record_id": "recCVgxxVgphRfGED",
    "output_id": "9ce666d2-e474-4e1e-a669-1b00ec9add85",
    "content_item_id": "a1198948-b07c-48a3-b561-85a4427dbc26",
    "expected_updated_at": "2026-12-18 06:04:54.685+00",
    "group": "little-tokyo-feed"
  },
  "13188": {
    "record_id": "recd8QxtBZwt8BI6F",
    "output_id": "94820539-4423-43ec-aab7-f07f933b6c2d",
    "content_item_id": "cdc11cf9-e8ce-4a29-aca7-1599c9f5fab2",
    "expected_updated_at": "2026-12-17 23:52:19.525+00",
    "group": "ktown-feed"
  },
  "13189": {
    "record_id": "recyvYL3VEw8h7BIT",
    "output_id": "f3b214d4-7e0f-4b3c-bbe3-8a6eaecf23fc",
    "content_item_id": "cdc11cf9-e8ce-4a29-aca7-1599c9f5fab2",
    "expected_updated_at": "2026-12-18 02:24:32.647+00",
    "group": "ktown-feed"
  },
  "13190": {
    "record_id": "recAmnTDNQLWrGXIQ",
    "output_id": "960e74ad-b15a-48de-ad62-73baa822a60e",
    "content_item_id": "cdc11cf9-e8ce-4a29-aca7-1599c9f5fab2",
    "expected_updated_at": "2026-12-17 23:52:19.332+00",
    "group": "ktown-feed"
  },
  "13191": {
    "record_id": "recvrFCBp7mEiwP6k",
    "output_id": "77017fd9-f2e9-4313-9d8c-e42403761310",
    "content_item_id": "cdc11cf9-e8ce-4a29-aca7-1599c9f5fab2",
    "expected_updated_at": "2026-12-17 23:52:19.074+00",
    "group": "ktown-story"
  },
  "13192": {
    "record_id": "recjgrQMUF6hq7vQU",
    "output_id": "bf63e10d-5db3-44c0-aa3a-4b85b3aa13c0",
    "content_item_id": "cdc11cf9-e8ce-4a29-aca7-1599c9f5fab2",
    "expected_updated_at": "2026-12-18 02:24:32.441+00",
    "group": "ktown-story"
  }
}

def fixed_id(kind, key):
    return str(uuid.UUID(bytes=hashlib.sha256(("studio-4891:"+kind+":"+str(key)).encode()).digest()[:16],version=4))

def exact_request(body):
    if not isinstance(body,dict) or set(body)!={"operation","target"}: raise ValueError("exact request required")
    operation=body["operation"]; target=body["target"]
    if operation=="source_preflight" and target=="all-nine":
        return operation,{"output_ids":[o["output_id"] for o in OUTPUTS.values()]}
    if operation in ("stage_group","audio_launch_group") and isinstance(target,str) and target in GROUPS:
        members=[{"record_id":o["record_id"],"revision_id":fixed_id("revision",n),"expected_updated_at":o["expected_updated_at"],"intent":GROUPS[target]}
                 for n,o in OUTPUTS.items() if o["group"]==target]
        content={o["content_item_id"] for o in OUTPUTS.values() if o["group"]==target}
        if len(content)!=1: raise ValueError("mixed content identity")
        return operation,{"members":members,"content_item_id":next(iter(content)),"claim_id":fixed_id("audio",target),
                         "narration":GROUPS[target]["narration"]}
    if operation in ("launch_output","harvest_output") and isinstance(target,int) and not isinstance(target,bool) and str(target) in OUTPUTS:
        o=OUTPUTS[str(target)]
        return operation,{"record_id":o["record_id"],"revision_id":fixed_id("revision",str(target)),"claim_id":fixed_id("audio",o["group"])}
    raise ValueError("operation or target outside exact approved cohort")
