import json
from quality_agent.housekeeping_config import read_credentials, configure_runner

def test_credentials_validation(tmp_path):
    p = tmp_path / "credentials"
    a, c = "a"*64, "b"*64
    valid = {"version": 1, "admission": a, "cleanup": c}
    assert read_credentials(p) is None
    p.write_text(json.dumps(valid))
    assert read_credentials(p) == c
    for invalid in ({**valid,"cleanup":a}, {**valid,"cleanup":c+"\n"},
                    {**valid,"version":True}, {**valid,"extra":"value"}):
        p.write_text(json.dumps(invalid))
        assert read_credentials(p) is None
    p.write_bytes(b"x"*4097)
    assert read_credentials(p) is None

def test_windows_runtime_config_without_activation(tmp_path):
    import os
    import pytest
    if os.name != "nt":
        pytest.skip("Windows runtime contract")
    root = tmp_path/"Services"/"pipeline-runner"/"service"
    root.mkdir(parents=True)
    env = {"REMOTION_PRIVATE_RENDER_TEMP":"0"}
    assert not configure_runner(root, env)
    p = root/".env.remotion-housekeeping"
    p.write_text(json.dumps({"version":1,"admission":"a"*64,"cleanup":"b"*64}))
    assert configure_runner(root, env)
    assert env["REMOTION_CLEANUP_TOKEN"] == "b"*64
    assert "REMOTION_ADMISSION_TOKEN" not in env
    assert env["REMOTION_PRIVATE_RENDER_TEMP"] == "0"
    env["REMOTION_CLEANUP_TOKEN"]="c"*64
    assert not configure_runner(root, env)
    assert "REMOTION_CLEANUP_TOKEN" not in env
