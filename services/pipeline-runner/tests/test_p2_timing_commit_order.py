"""C2837: a refused narration cannot commit provisional measured timing.

This is a structural regression for the ordering of existing integration
boundaries; full P2 tests still exercise the ordinary production path.
"""
import ast
from pathlib import Path


def test_timed_narration_quality_and_upload_precede_measured_timing_write():
    source=Path(__file__).resolve().parents[1]/"p2"/"processor.py"
    tree=ast.parse(source.read_text(encoding="utf-8"))
    fn=next(node for node in tree.body if isinstance(node,ast.FunctionDef) and node.name=="process_request")
    timing=[n.lineno for n in ast.walk(fn) if isinstance(n,ast.Call) and isinstance(n.func,ast.Name)
            and n.func.id=="_persist_measured_timed_script"]
    assert len(timing)==1
    quality=[n.lineno for n in ast.walk(fn) if isinstance(n,ast.Constant) and isinstance(n.value,str)
             and "refusing to save a voiceover with inconsistent scene levels" in n.value]
    assert len(quality)==1 and quality[0]<timing[0]
    receipt=[n.lineno for n in ast.walk(fn) if isinstance(n,ast.Call) and isinstance(n.func,ast.Name)
             and n.func.id=="encode_receipt"]
    assert len(receipt)==1 and timing[0]<receipt[0]
    audio_upload=[n.lineno for n in ast.walk(fn) if isinstance(n,ast.Call)
                  and isinstance(n.func,ast.Attribute) and n.func.attr=="upload_and_share"
                  and any(isinstance(a,ast.Name) and a.id=="VOICEOVER_DRIVE_FOLDER_ID" for a in n.args)]
    assert len(audio_upload)==1 and quality[0]<audio_upload[0]<timing[0]

