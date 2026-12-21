"""Real overlapping PostgreSQL transactions against the disposable CI fixture.

A held session announces its committed-to-transaction owner before the
contender starts. No sleeps, production access or timing-based assertions.
"""
import subprocess
import uuid

PARENT = "20000000-0000-4000-8000-000000000040"
GROUP = PARENT + "|race|9:16"
OTHER = PARENT + "|independent|9:16"
ids = [str(uuid.UUID(int=i)) for i in range(40, 46)]
tokens = [str(uuid.uuid4()) for _ in ids]


def psql(sql, *, ok=True):
    result = subprocess.run(["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-c", sql],
                            text=True, capture_output=True, timeout=15)
    if ok and result.returncode:
        raise AssertionError(result.stderr)
    if not ok and not result.returncode:
        raise AssertionError("competing transaction unexpectedly succeeded: " + result.stdout)
    return result.stdout.strip(), result.stderr


def ordinary(i, group):
    ident, token = ids[i], tokens[i]
    return (
        "SELECT public.studio_4403_render_claim("
        f"'{ident}','{token}',(SELECT to_jsonb(o) FROM public.platform_outputs o WHERE id='{ident}'),"
        f"'{group}','{{\"filename\":\"race-{i}.mp4\"}}','claim')->>'accepted';"
    )


def selected(i, group):
    return (
        "UPDATE public.platform_outputs SET error_messages=jsonb_build_object("
        f"'Studio_Selected_Photo_Render_Claim',jsonb_build_object('state','claimed','claim_id','{tokens[i]}')),"
        "remotion_props=jsonb_build_object('studio_selected_photo_admission_v1',"
        f"jsonb_build_object('claim_id','{tokens[i]}','shared_group_key','{group}')) WHERE id='{ids[i]}';"
    )


def held(sql):
    proc = subprocess.Popen(["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1"],
                            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    proc.stdin.write("SET ROLE service_role; BEGIN; " + sql + "\\echo OWNER_READY\n")
    proc.stdin.flush()
    while True:
        line = proc.stdout.readline()
        if line.strip() == "OWNER_READY":
            return proc
        if not line:
            raise AssertionError(proc.stderr.read())


def finish(proc):
    proc.stdin.write("COMMIT;\n\\q\n")
    proc.stdin.flush()
    proc.wait(timeout=10)
    if proc.returncode:
        raise AssertionError(proc.stderr.read())


for i, ident in enumerate(ids):
    psql("INSERT INTO public.platform_outputs(id,content_item_id,render_status,output_status,publish_status,output_filename,error_messages) "
         f"VALUES('{ident}','{PARENT}','Ready for Render','In Production','Not Ready','race-{i}.mp4','{{}}');")

# Ordinary owns the advisory group lock until COMMIT. A selected contender
# must fail, while a distinct composition succeeds in the same interval.
owner = held(ordinary(0, GROUP))
try:
    _, err = psql("SET ROLE service_role; " + selected(1, GROUP), ok=False)
    assert "shared group transaction contended" in err, err
    value, _ = psql("SET ROLE service_role; " + ordinary(2, OTHER))
    assert value == "true", value
finally:
    finish(owner)
_, err = psql("SET ROLE service_role; " + selected(1, GROUP), ok=False)
assert "shared group has ordinary owner" in err, err

# Reverse direction: selected claim holds the advisory group lock; ordinary
# insertion must roll back, both before and after the selected commit.
group2 = PARENT + "|reverse|9:16"
owner = held(selected(3, group2))
try:
    _, err = psql("SET ROLE service_role; " + ordinary(4, group2), ok=False)
    assert "shared group transaction contended" in err, err
finally:
    finish(owner)
_, err = psql("SET ROLE service_role; " + ordinary(4, group2), ok=False)
assert "shared group has selected-photo owner" in err, err
value, _ = psql(f"SELECT count(*) FROM public.studio_render_claims_4403 WHERE output_id='{ids[4]}'")
assert value == "0", value
print("4403_REAL_OVERLAPPING_TRANSACTION_CONTRACT_PASS")
