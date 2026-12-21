// Keep Factory's correction hold classifier outside the size-limited split Worker.
const marker=v=>{if(typeof v==="string"){if(["","false","0","null","none"].includes(v.trim().toLowerCase()))return null;try{return JSON.parse(v)}catch{return v;}}return v;};
// Exact incident inventory remains separate from the capped scheduled backlog.
const ORIGINALS=Object.freeze({
 recXlCf1u9NOY5TRK:{number:11032,job:"job-20261122034621-5ec6d85a"},
 rec41qXdPgUTOF3p9:{number:11035,job:"job-20261122042645-03be763f"},
 rec85K1JEs728lA8s:{number:11036,job:"job-20261122042808-14781746"},
});
export const FACTORY_2593_IDS=Object.freeze(Object.keys(ORIGINALS));
export function factory2593InspectionSourceRow(row){
 const original=ORIGINALS[row?.airtable_record_id],bag=row?.error_messages||{};
 if(!original||row.output_number!==original.number||row.test_run_id||row.published_at||row.platform_post_url||
    row.publish_status==="Published"||row.output_status==="Published"||row.output_status==="Cancelled")return false;
 const scoped=marker(bag.Studio_Scoped_Mix_4324);
 if(scoped?.corrective===true)return scoped.state!=="completed"&&row.do_not_publish===true&&row.auto_publish_enabled!==true&&row.publish_status==="Not Ready";
 if(row.remotion_job_id!==original.job||row.render_status!=="Rendered"||!row.final_file_url||!row.studio_preview_url)return false;
 if(original.number===11032)return row.output_status==="Changes Requested"&&row.review_status==="Changes Requested"&&row.publish_status==="Not Ready"&&row.auto_publish_enabled!==true;
 const hold=marker(bag.SM_Creative_QA_Hold_2593);
 return row.output_status==="Approved for Publishing"&&row.review_status==="Approved"&&row.do_not_publish===true&&
   row.publish_hold_source==="quality_assurance_2593"&&hold?.issue===2593&&hold.status==="failed"&&
   hold.render_job_id===row.remotion_job_id&&hold.final_file_url===row.final_file_url;
}
export function factoryCreativeQaState(record,read){
 const original=marker(read(record,"SM_2618_Creative_QA_Hold"));
 const failed=marker(read(record,"SM_Creative_QA_Hold_2593"))||marker(read(record,"SM_Creative_QA_Hold"));
 const scoped=marker(read(record,"Studio_Scoped_Mix_4324"));
 const pending=scoped?.corrective===true&&scoped.state!=="completed";
 const inspection=read(record,"SM_2593_Factory_Inspection")===true;
 const correctiveQa=Boolean(failed)||pending||inspection;
 const creativeQa=(read(record,"Do_Not_Publish")===true&&original?.publishing_permitted===false)||correctiveQa;
 const creativeQaReason=creativeQa?String(failed?.reason||(pending?"Selected-output correction awaits independent audio and visual QA":original?.evidence)||(inspection?"Exact original media requires corrective review":"Media or location correction pending")).slice(0,450):null;
 return {creativeQa,creativeQaReason,correctiveQa};
}
