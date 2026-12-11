// Exact-output historical corrections, separate from ordinary creative save.
(function(root){
"use strict";
let generation=0;
const panel=()=>document.getElementById("creativeCorrectiveRemix");
function reset(){generation++;const p=panel();if(p){p.hidden=true;p.replaceChildren();}}
function candidate(o){return ["Approved for Publishing","Changes Requested"].includes(o?.output_status)||["Approved","Changes Requested"].includes(o?.review_status);}
function inputFor(o,v,revision){return {action:"plan_corrective_remix_single",revision_id:revision,expected_job_id:o.expected_job_id,expected_updated_at:o.expected_updated_at,reason:v.reason.trim(),voiceover:v.voiceover,background_music:v.background_music,music_asset_id:v.background_music?v.music_asset_id:null,restore_original_clip_ids:v.clips,mix:{music:v.music,ducked:v.ducked,voice:v.voice,ducking:v.ducking,fade:v.fade}};}
function confirmed(r,id,rev){return r?.accepted===true&&r.output_record_id===id&&r.revision_id===rev;}
function mount({output,outputId,api,current,refresh}){
 reset();const p=panel();if(!p||!outputId)return;
 const pendingKey='studio-corrective-remix-2593-'+outputId;
 let pendingExists=false;try{pendingExists=Boolean(localStorage.getItem(pendingKey));}catch{}
 if(!candidate(output)&&!pendingExists)return;
 const gen=generation,alive=()=>gen===generation&&current()===outputId;
 const path="/api/outputs/"+encodeURIComponent(outputId)+"/creative/review",key="studio-corrective-remix-2593-"+outputId;
 const post=body=>api(path,{method:"POST",body:JSON.stringify(body),retries:1,timeoutMs:45000});
 const el=(tag,text,parent)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(parent)parent.append(n);return n;};
 p.hidden=false;el("h3","Standalone corrective Remix",p);
 el("p","Correct only this historical video. Original media and approval history are retained. Independent QA and fresh human approval are required; no automatic publication.",p);
 const status=el("p","",p);status.setAttribute("role","status");
 const button=el("button","Load corrective choices",p);button.type="button";button.className="secondary-button";
 const body=el("div","",p);const report=m=>{if(alive())status.textContent=m;};
 async function check(pending){
   const r=await post({action:"check_audio_mix_single",revision_id:pending.revision_id});
   if(!r.receipt)return false;
   if(r.receipt.output_record_id!==outputId||r.receipt.revision_id!==pending.revision_id)throw Error("Mismatched correction receipt");
   localStorage.removeItem(key);report("Existing corrective revision: "+r.receipt.state+". Refresh for progress.");if(alive())await refresh();return true;
 }
 async function submit(plan){
   localStorage.setItem(key,JSON.stringify(plan));
   try{const r=await post({...plan,action:"apply_corrective_remix_single"});
     if(!confirmed(r,outputId,plan.revision_id))throw Error("Exact correction receipt not confirmed");
     localStorage.removeItem(key);report("Correction accepted; independent render and QA pending.");if(alive())await refresh();
   }catch(e){report("Correction receipt not confirmed: "+e.message+". Check previous submission; do not create another revision.");}
 }
 button.addEventListener("click",async()=>{
   if(!alive())return;button.disabled=true;body.replaceChildren();
   try{
     const pending=JSON.parse(localStorage.getItem(key)||"null");
     if(pending){if(await check(pending)||!alive())return;
       report("No receipt found. Retry only the exact saved revision or check again.");
       const retry=el("button","Retry exact saved correction",body);retry.type="button";
       retry.addEventListener("click",async()=>{if(!alive())return;retry.disabled=true;button.disabled=true;try{if(!await check(pending)&&alive())await submit(pending);}catch(e){report(e.message);}finally{if(alive())button.disabled=false;}});
       button.textContent="Check previous submission";return;
     }
     const o=await post({action:"corrective_remix_options"});if(!alive())return;
     if(!o.eligible){report("Not eligible: "+o.reason);return;}if(o.output_record_id!==outputId)throw Error("Mismatched output choices");
     report(o.release_enabled?"Choose and validate the correction.":"Preview only: rendering disabled until protected deployment.");
     const form=el("form","",body);
     const field=(label,type,value,min,max,step)=>{const l=el("label",label+" ",form),n=el("input","",l);n.type=type;if(type==="checkbox")n.checked=value;else n.value=value;if(min!=null)n.min=min;if(max!=null)n.max=max;if(step!=null)n.step=step;el("br","",form);return n;};
     const reason=field("Correction reason","text","");reason.required=true;reason.maxLength=1000;
     const vo=field("Restore normalized narration","checkbox",o.narration_available);vo.disabled=!o.narration_available;
     const bg=field("Use catalog background music","checkbox",false);bg.disabled=!o.music.length;
     const l=el("label","Music track ",form),select=el("select","",l),first=el("option","Select a track",select);first.value="";
     for(const a of o.music){const opt=el("option",a.name+" ("+a.rights+", "+Math.floor(a.duration_seconds)+"s)",select);opt.value=a.id;}el("br","",form);
     const music=field("Music volume","number",.3,0,1,.01),ducked=field("Ducked volume","number",.08,0,1,.01),voice=field("Narration volume","number",1,0,1.25,.01),ducking=field("Duck music during narration","checkbox",true),fade=field("Duck fade frames","number",6,0,90,1);
     el("p","Restore owned original image for selected clips; retain timing, order and brand overlay:",form);
     const clips=o.clips.map(c=>({id:c.id,control:field("Clip "+c.order+" — "+c.name,"checkbox",false)}));
     const values=()=>({reason:reason.value,voiceover:vo.checked&&!vo.disabled,background_music:bg.checked&&!bg.disabled,music_asset_id:select.value,clips:clips.filter(c=>c.control.checked).map(c=>c.id),music:Number(music.value),ducked:Number(ducked.value),voice:Number(voice.value),ducking:ducking.checked,fade:Number(fade.value)});
     const validate=el("button","Validate correction",form);validate.type="submit";
     const apply=el("button","Render corrected video only",form);apply.type="button";apply.disabled=true;let plan=null;
     form.addEventListener("input",()=>{plan=null;apply.disabled=true;});
     form.addEventListener("submit",async event=>{event.preventDefault();if(!alive())return;validate.disabled=true;apply.disabled=true;plan=null;
       try{const v=values();if(!v.reason.trim()||(!v.voiceover&&!v.background_music)||v.background_music&&!v.music_asset_id)throw Error("Enter reason and choose intended audio.");
         const proposed=inputFor(o,v,crypto.randomUUID()),r=await post(proposed);if(!alive())return;
         if(JSON.stringify(inputFor(o,values(),proposed.revision_id))!==JSON.stringify(proposed))throw Error("Choices changed; validate again.");
         if(r.output_record_id!==outputId||r.revision_id!==proposed.revision_id||r.expected_job_id!==o.expected_job_id||r.fresh_human_review_required!==true||r.publication_authorized!==false)throw Error("Plan not confirmed");
         plan=proposed;apply.disabled=!(o.release_enabled&&r.release_enabled===true);report(apply.disabled?"Plan valid. Rendering remains disabled.":"Plan valid. Only this output will render; publication remains held.");
       }catch(e){report(e.message);}finally{validate.disabled=false;}
     });
     apply.addEventListener("click",async()=>{if(!alive()||!plan||apply.disabled)return;const exact=plan;plan=null;apply.disabled=true;validate.disabled=true;button.disabled=true;try{await submit(exact);}catch(e){report(e.message);}finally{if(alive()){body.replaceChildren();button.textContent="Check previous submission";button.disabled=false;}}});
   }catch(e){report(e.message);}finally{if(alive())button.disabled=false;}
 });
}
root.StudioCorrectiveRemix={mount,reset,inputFor,confirmed,candidate};
})(typeof window==="undefined"?globalThis:window);
