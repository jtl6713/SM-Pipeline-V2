import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const js=readFileSync(new URL("./assets/factory-desk.js",import.meta.url),"utf8");
const a=js.indexOf("  function canRetireFactoryOutput("),b=js.indexOf("  function renderCard(",a);
assert.ok(a>=0&&b>a);
const canRetire=new Function(js.slice(a,b)+"\nreturn canRetireFactoryOutput;")();
const card={kind:"output",do_not_publish:true,auto_publish_enabled:false,publish_status:"Not Ready",output_status:"Ready for Review",render_status:"Native Photo Route",review_status:"Review Sent"};
test("only plausibly disarmed, unscheduled outputs expose retirement",()=>{
 assert.equal(canRetire(card),true);
 for(const change of [{kind:"idea"},{do_not_publish:false},{auto_publish_enabled:true},{published_at:"now"},{scheduled_post_date:"now"},{publish_status:"Publishing"},{review_hold_active:true},{safety_hold_active:true},{remotion_job_id:"active"},{publish_hold_reason:"provider"}])assert.equal(canRetire({...card,...change}),false);
});
test("click requires a reason and confirmation and exact verified receipt; never uses Delete",()=>{
 const handler=js.slice(js.indexOf('root.querySelectorAll("[data-factory-retire]")'),js.indexOf('root.querySelectorAll("[data-factory-delete]")'));
 assert.match(handler,/window\.prompt/);assert.match(handler,/window\.confirm/);assert.match(handler,/action:"retire_output"/);assert.match(handler,/confirm_retirement:true/);assert.match(handler,/result\?\.verified!==true/);assert.match(handler,/crypto\.randomUUID/);assert.doesNotMatch(handler,/action:"delete"/);
});
