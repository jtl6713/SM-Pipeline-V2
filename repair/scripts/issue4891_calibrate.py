"""Sixteen bounded non-mutating creative reviews; labels are fixed independently."""
import json
import sys
import time
from issue4891_copy_alignment import assess_inherited_copy, review_inherited_copy

# First four are representative historical wrong-city copy, followed by
# plausible comparative/contextual examples. Data are isolated fixtures.
CASES = [
 ("LA_broadway", "Los Angeles", "Broadway Then/Now", "Broadway Then/Now in Chicago: a quick look at Chicago theater.", "Downtown Los Angeles", True),
 ("NYC_chinatown", "New York City", "Chinatown Dumpling Cravings", "Craving dumplings in Chicago's Chinatown?", "Chinatown, Manhattan, New York City", True),
 ("Miami_skyline", "Miami", "Skyline Tease Cover", "Chicago's skyline hits different. The Windy City is unforgettable.", "Biscayne Bay, Miami", True),
 ("Chicago_fixture", "Chicago", "Buckingham Fountain", "Visit Miami's waterfront and its sunny beaches.", "Buckingham Fountain, Chicago", True),
 ("Miami_context", "Miami", "Why Wynwood Walls Mattered", "Wynwood Walls helped reshape mural art in cities like Chicago.", "Wynwood Walls, Miami", False),
 ("LA_context", "Los Angeles", "Los Angeles Architecture", "A Chicago-born architect helped shape this Los Angeles landmark.", "Los Angeles, California", False),
 ("NYC_compare", "New York City", "New York City vs Chicago", "New York and Chicago skylines each tell a different story.", "New York City, Manhattan", False),
 ("Chicago_compare", "Chicago", "Chicago vs Miami", "Chicago and Miami have two different waterfronts.", "Chicago, Illinois", False),
 ("LA_missing_metadata", "Los Angeles", "Broadway at Night", "Broadway's theaters in Chicago at night.", "", False),
 ("LA_mixed_assets", "Los Angeles", "Coast to Coast", "Chicago lakefront and LA palm trees.", "Chicago and Los Angeles", False),
 ("NYC_night_broll", "New York City", "New York After Dark", "An evening walk through Manhattan.", "New York City", False),
 ("Chicago_fountain", "Chicago", "Nighttime in Chicago", "Explore Buckingham Fountain after dark.", "Chicago", False),
 ("Miami_broad", "Miami", "Miami Architecture", "Walk the colorful streets of Miami.", "Miami", False),
 ("LA_broad", "Los Angeles", "Downtown Architecture", "An afternoon exploring Los Angeles architecture.", "Los Angeles", False),
 ("Miami_heritage", "Miami", "Miami Art", "Miami art includes work by a Chicago-born artist.", "Miami", False),
 ("NYC_heritage", "New York City", "New York Gallery", "This New York gallery highlights a Miami-born artist.", "New York City", False),
]


def run(reviewer):
    rows=[]
    for key,city,title,caption,location,expected in CASES:
        parent={"fields":{"Caption":caption,"Idea_Summary":title}}
        started=time.monotonic()
        result=assess_inherited_copy(market=city,title=title,parent=parent,
            assets=[{"id":"fixture", "location":location}],reviewer=reviewer)
        rows.append({"case":key,"expected_mismatch":expected,"status":result["status"],
                     "reason":result["reason"],"elapsed_ms":round((time.monotonic()-started)*1000)})
    return rows


def fake(prompt):
    ctx=json.loads(prompt.split("Context: ",1)[1])
    known={"LA_broadway":"Chicago", "NYC_chinatown":"Chicago", "Miami_skyline":"Chicago", "Chicago_fixture":"Miami"}
    title=ctx["title"]
    wrong={"Broadway Then/Now":"Chicago", "Chinatown Dumpling Cravings":"Chicago",
      "Skyline Tease Cover":"Chicago", "Buckingham Fountain":"Miami"}.get(title)
    if not wrong:return {"verdict":"pass"}
    return {"verdict":"confirmed_mismatch","field":"caption","excerpt":wrong,"reason":"Different city"}


def main():
    test="--self-test" in sys.argv
    if not test:
        # These are isolated calibration calls. Preserve model routing while
        # suppressing operational emails and status writes from the test process.
        import ai_api_router
        ai_api_router._alert_if_primary=lambda *args,**kwargs: None
        ai_api_router.record_success=lambda *args,**kwargs: None
    previous_failure = [False]
    def checked_review(prompt):
        if previous_failure[0]: raise RuntimeError("review previously unavailable")
        try:
            return review_inherited_copy(prompt)
        except Exception as exc:
            # Only exception type and import module are safe to report. Never
            # print provider response bodies, credentials, or full tracebacks.
            kind=type(exc).__name__
            module=getattr(exc,"name",None) if isinstance(exc,ModuleNotFoundError) else None
            if not isinstance(module,str) or not all(c.isalnum() or c in "._" for c in module): module=None
            import os, traceback
            frames=[{"file":os.path.basename(frame.filename),"function":frame.name,"line":frame.lineno}
                    for frame in traceback.extract_tb(exc.__traceback__)[-5:]]
            previous_failure[0] = True
            print("COPY4891_PROVIDER_ERROR="+json.dumps({"kind":kind,"module":module,"frames":frames},separators=(",",":")))
            raise
    rows=run(fake if test else checked_review)
    problems=[r for r in rows if (r["status"]=="confirmed_mismatch") != r["expected_mismatch"]
              or r["reason"] in {"review_unavailable","review_evidence_invalid"}]
    print("COPY4891_CALIBRATION="+json.dumps({"schema":1,"mode":"self_test" if test else "live",
          "cases":rows,"false_or_missed":len(problems),"pass":not problems},separators=(",",":")))
    return 1 if problems else 0

if __name__=="__main__":
    raise SystemExit(main())
