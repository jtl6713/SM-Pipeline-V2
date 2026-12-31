"""Actual two-connection race fixture, only on the localhost CI database."""
import subprocess, sys, select, os
PSQL=["psql","-X","-qAt","-v","ON_ERROR_STOP=1","-h","127.0.0.1","-U","postgres","-d","fixture6091"]
def run(sql, error=None):
    r=subprocess.run(PSQL+["-c",sql],capture_output=True,text=True,timeout=10)
    if error:
        assert r.returncode!=0 and error in r.stderr,r.stderr
    else:
        assert r.returncode==0,r.stderr
    return r.stdout.strip()
def open_tx(sql):
    p=subprocess.Popen(PSQL,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,bufsize=0)
    p.stdin.write(("BEGIN;\n"+sql+";\nSELECT 'fence_ready';\n").encode())
    p.stdin.flush()
    # Each command produces a bounded result; read until transaction lock is held.
    data=b''
    for _ in range(4):
        assert select.select([p.stdout],[],[],5)[0],"transaction did not report ready"
        data+=os.read(p.stdout.fileno(),4096)
        if b'fence_ready\n' in data: return p
    raise AssertionError("missing transaction marker")
def close(p):
    p.stdin.write(b"COMMIT;\n\\q\n");p.stdin.flush()
    stdout,stderr=p.communicate(timeout=5)
    assert p.returncode==0,stderr
def claim(file,survivor,revision,fence):
    return f"SELECT efficiency_6091_prototype.claim_retirement('{file}','{revision}','{survivor}','revS',23,'{fence}',repeat('d',64))"
def register(file):
    return f"SELECT efficiency_6091_prototype.register_reference('{file}','carousel_slides','live-consumer','revision-1')"
def main():
    run("""INSERT INTO efficiency_6091_prototype.source_identity(provider,file_id,provider_revision,sha256,size_bytes,disposable_verified) VALUES
    ('google_drive','race_candidate_0000000001','rev1',repeat('e',64),10,true),
    ('google_drive','race_candidate_0000000002','rev2',repeat('e',64),10,true),
    ('google_drive','race_survivor_00000000001','revS',repeat('e',64),10,false);
    INSERT INTO efficiency_6091_prototype.approved_candidate(provider,file_id,survivor_file_id,manifest_digest,sha256,size_bytes,approved) VALUES
    ('google_drive','race_candidate_0000000001','race_survivor_00000000001',repeat('d',64),repeat('e',64),10,true),
    ('google_drive','race_candidate_0000000002','race_survivor_00000000001',repeat('d',64),repeat('e',64),10,true);
    INSERT INTO efficiency_6091_prototype.scope_coverage
    SELECT x,1,23,true,true FROM unnest(ARRAY['carousel_slides','content_items','factory_narration_render_4891','idea_batches','idea_candidates','media_assets','platform_output_hold_events','platform_outputs','production_request_outputs','production_requests','rendering_review_attempts','rendering_review_jobs','rendering_review_messages','rendering_review_plans','rendering_review_requirements','rendering_review_sessions','studio_4874_bryant_media_admissions','studio_idea_mode_audit','studio_media_transfer_queue','studio_media_transfer_targets','studio_render_claims_4403','studio_shared_render_qa_4403','studio_story_narration_claims','tiktok_handoff_claims','intake','external_inflight']) x""")
    f1="race_candidate_0000000001"; f2="race_candidate_0000000002"; survivor="race_survivor_00000000001"
    p=open_tx(register(f1))
    try:
        run("SET lock_timeout='250ms'; "+claim(f1,survivor,"rev1","race_fence_000000000001"),"lock timeout")
    finally: close(p)
    assert run(claim(f1,survivor,"rev1","race_fence_000000000001"))=="f"
    p=open_tx(claim(f2,survivor,"rev2","race_fence_000000000002"))
    try:
        run("SET lock_timeout='250ms'; "+register(f2),"lock timeout")
    finally: close(p)
    run(register(f2),"source acquisition fenced or unknown")
    print("EFFICIENCY_6091_CONCURRENCY_PASS")
if __name__=="__main__":main()
