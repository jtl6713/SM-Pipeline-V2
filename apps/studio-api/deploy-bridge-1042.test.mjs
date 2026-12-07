import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("deployment reconciles exact Cloudflare routing 1042/1104 before retry, never a real Home 404", () => {
  const workflow = readFileSync(new URL("../../.github/workflows/deploy-cloudflare-worker-production.yml", import.meta.url), "utf8");
  const refresh = workflow.slice(workflow.indexOf("ACCEPTED=0"), workflow.indexOf("test \"$ACCEPTED\" = \"1\""));
  assert.match(refresh, /if \{ \[\[ "\$CODE" == "404" \]\] && grep -Fq "error code: 1042" \/tmp\/overview-refresh-start\.json; \} \|\|\s+\{ \[\[ "\$CODE" == "500" \]\] && grep -Fq "error code: 1104" \/tmp\/overview-refresh-start\.json; \}; then/);
  assert.match(refresh, /if bridge_get "\$BASE\/overview-status" \/tmp\/overview-refresh-status\.json; then/);
  assert.match(refresh, /"\$GENERATION" != "\$BEFORE_GENERATION"/);
  assert.match(refresh, /Cannot reconcile overview refresh after ambiguous routing failure" >&2\s+exit 1/);
  assert.match(refresh, /sleep 5\s+continue/);
  assert.match(refresh, /Overview refresh start failed http=\$CODE status=\$STATUS/);
  assert.match(refresh, /test|refreshing|completed/);
  assert.match(workflow, /bridge_get\(\) \{/);
  assert.match(workflow, /grep -Fq "error code: 1042" "\$output"/);
  assert.match(workflow, /bridge_get "\$BASE\/overview-status" \/tmp\/overview-refresh-status\.json/);
  assert.match(workflow, /automatic_rollback_verified=true/);
  const qa = workflow.slice(workflow.indexOf("qa-catalog"), workflow.indexOf("qa_admin_catalog_read=PASS"));
  assert.match(qa, /--retry 8 --retry-all-errors --retry-delay 2/);
  assert.doesNotMatch(qa, /--retry 5 --retry-delay 2 --max-time 45 "\$BASE\/qa-catalog"/);
  assert.match(qa, /qa_unauthenticated_attempt=\$i http=\$code/);
  assert.match(qa, /error code: 1042/);
  assert.match(qa, /error code: 1104/);
});
