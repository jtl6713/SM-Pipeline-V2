"""Hermetic R4 guard tests (#4891): zero production I/O."""
import ast
from pathlib import Path
import unittest
from render.isolated_narration_4891 import MARKER, owns_staged_output, require_ordinary_render_allowed

ROOT = Path(__file__).resolve().parents[1]

def extract(filename, name, namespace):
    tree=ast.parse((ROOT/filename).read_text(encoding="utf-8"))
    fn=next(n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name==name)
    module=ast.Module(body=[ast.ImportFrom(module="__future__",names=[ast.alias(name="annotations")],level=0),fn],type_ignores=[])
    exec(compile(ast.fix_missing_locations(module),str(filename),"exec"),namespace)
    return namespace[name]

class IsolatedNarrationFence(unittest.TestCase):
    def test_any_present_marker_fences_and_unrelated_rows_do_not(self):
        for marker in ({"state":"held_pending_narration"}, {"state":"committed"}, {}, [], False, "malformed", "null"):
            self.assertTrue(owns_staged_output({"fields":{MARKER:marker}}))
        for output in ({"fields":{}},{"fields":{MARKER:None}},{"fields":{MARKER:""}}):
            self.assertFalse(owns_staged_output(output))

    def test_direct_audio_resolution_refuses_old_parent_before_fallback(self):
        for name in ("voiceover_url","render_voiceover_text"):
            fn=extract("r4/render_request.py",name,{"require_ordinary_render_allowed":require_ordinary_render_allowed})
            with self.assertRaisesRegex(RuntimeError,"isolated_narration_correction_requires_governed_execution"):
                fn({"fields":{MARKER:{"state":"held_pending_narration"}}},
                   {"fields":{"Voiceover_Script":"Old Chicago copy","Voiceover_URL":"old-audio"}})

    def test_ordinary_r4_refuses_before_parent_or_provider_processing(self):
        row={"id":"recAAAAAAAAAAAAAA","fields":{MARKER:{"state":"held_pending_narration"}}}
        # The only supplied dependencies are the already selected exact output;
        # any later import or transaction is outside this allowed path.
        fn=extract("r4/processor.py","process_one",{
            "AirtableClient":lambda:object(),
            "select_output":lambda *args,**kwargs:row,
            "owns_staged_output":owns_staged_output})
        self.assertEqual(fn(output_record_id=row["id"]),{
            "processed":False,"reason":"isolated_narration_pending_governed_execution_4891","output_record_id":row["id"]})

    def test_late_marker_invalidates_existing_r4_snapshot(self):
        ns={"ISOLATED_NARRATION_MARKER":MARKER}
        identity=extract("r4/processor.py","render_snapshot_identity",ns)
        normal={"fields":{"Voiceover_URL":"old-audio"}}
        staged={"fields":{"Voiceover_URL":"old-audio",MARKER:{"state":"held_pending_narration"}}}
        self.assertNotEqual(identity(normal),identity(staged))
        self.assertEqual(identity(normal),identity({"fields":{"Voiceover_URL":"old-audio","Other":1}}))

if __name__=="__main__":
    unittest.main()
