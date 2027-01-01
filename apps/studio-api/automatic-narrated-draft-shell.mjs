import {mergeIdeaProducerDirection} from "./idea-producer-direction.mjs";
import {parseIdeaNotedMediaIds} from "./idea-photo-wait.mjs";
import {selectedVoPreparationEqual as equal} from "./selected-voiceover-pending.mjs";

const rec=/^rec[A-Za-z0-9]{14}$/;
const uuid=/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const emptyObject=x=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===0;
const absent=x=>x==null||x===""||(Array.isArray(x)&&x.length===0);
const conflict=()=>Object.assign(new Error("Automatic narrated draft ownership or revision changed"),{status:409});
export function linkedArmedNarratedDraft(f,ids){
  const a=f?.Studio_Idea_Arming_Receipt, links=f?.["Production Requests"];
  if(!Array.isArray(links)||links.length!==1||!rec.test(links[0])||
      (!absent(f.Production_Request)&&!equal(f.Production_Request,links))||
      f.Candidate_Status!=="Generated"||f.Studio_Production_Mode!=="automatic"||f.Studio_Production_Source!=="idea"||
      f.Studio_Hold_At||f.Test_Run_ID||f.Studio_Selected_VO_Receipt||f.Promoted_Content_Record_ID||!absent(f["Content Items"])||
      f.Asset_Sourcing_Mode!=="existing"||f.Production_Content_Type!=="Vertical Short Video"||f.Studio_Photo_Wait_Status!=="Not Needed"||
      f.Studio_Candidate_Manual_Selection!==true||!Array.isArray(ids)||ids.length<2||ids.length>10||
      !ids.every(id=>rec.test(id))||new Set(ids).size!==ids.length||
      !equal(ids,f.Studio_Matched_Media_Assets)||!equal(ids,f.Verified_Library_Asset_IDs)||!equal(ids,parseIdeaNotedMediaIds(f.Production_Config_Notes))||
      a?.schema!=="studio.idea-arming.1"||a.source!=="library_selection_ready"||!rec.test(a.idea_id||"")||
      !equal(f.Content_Profile,[a.profile_id])||!rec.test(a.profile_id||"")||a.request_id!==null||
      !uuid.test(a.selection_revision||"")||!Number.isFinite(Date.parse(a.armed_at))||!equal(ids,a.selected_ids))return null;
  return links[0];
}
// Exact virgin automatic draft only. No partial master, prior script,
// request submission, competing output or user edit can be adopted.
export function narratedDraftShellReceipt(row,idea,ids,route,draft){
  const f=idea?.fields,b=draft?.publish_status,a=f?.Studio_Idea_Arming_Receipt;
  const linked=linkedArmedNarratedDraft(f,ids);
  if(!linked||!uuid.test(row?.id||"")||!uuid.test(row?.content_profile_id||"")||row.airtable_record_id!==idea.id||
      a.idea_id!==idea.id||!row.updated_at||Date.parse(a.armed_at)>Date.parse(row.updated_at)||
      draft?.airtable_record_id!==linked||!uuid.test(draft.id||"")||draft.idea_candidate_id!==row.id||
      draft.request_status!=="Draft"||!draft.created_at||draft.created_at!==draft.updated_at||
      draft.promoted_content_item_id!==null||draft.master_asset_status!=="None"||!equal(draft.master_assets,[])||
      draft.output_plan_status!=="Needs Plan"||!emptyObject(draft.output_plan)||draft.variant_status!==null||
      !emptyObject(draft.variant_manifest)||!emptyObject(draft.production_job)||
      draft.production_notes!==mergeIdeaProducerDirection("",f.Idea_Summary)||
      b?.Active!==true||b.Test_Run_ID||b.Submitted_At||b.Studio_Hold_At||!absent(b.Promoted_Content_Item)||
      !equal(b.Idea_Candidate,[idea.id])||
      (!absent(b.Content_Profile)&&!equal(b.Content_Profile,f.Content_Profile))||
      b.Master_Content_Type!=="Vertical Short Video"||route?.content_type!=="Vertical Short Video"||
      !Array.isArray(route.platforms)||route.platforms.length===0||!equal(b.Target_Platforms,route.platforms)||
      b.Script_Mode!=="AI decides"||!absent(b.Requested_Script)||b.Voiceover_Mode!=="Yes"||
      b.Studio_Master_Asset_Count!==0||b.Studio_Master_Asset_Status!=="None")return null;
  return {schema:"studio.selected-vo-empty-draft.1",request_id:linked,request_uuid:draft.id,idea_uuid:row.id,
    profile_uuid:row.content_profile_id,request_revision:draft.updated_at,arming_revision:a.selection_revision};
}
const fields="id,airtable_record_id,idea_candidate_id,request_status,created_at,updated_at,production_notes,master_assets,master_asset_status,output_plan,output_plan_status,variant_manifest,variant_status,production_job,promoted_content_item_id,publish_status";
export async function readNarratedDraftShell(env,rest,row,idea,ids,route,expected=null){
  const linked=linkedArmedNarratedDraft(idea?.fields,ids);
  if(!linked)return null;
  const found=await rest(env,"production_requests?airtable_record_id=eq."+linked+"&select="+fields+"&limit=2");
  if(!Array.isArray(found)||found.length!==1)return null;
  const draft=found[0], receipt=narratedDraftShellReceipt(row,idea,ids,route,draft);
  if(!receipt||(expected&&!equal(expected,receipt)))return null;
  const [content,outputs]=await Promise.all(["content_items","production_request_outputs"].map(table=>
    rest(env,table+"?production_request_id=eq."+draft.id+"&select=id&limit=1")));
  if(!Array.isArray(content)||content.length||!Array.isArray(outputs)||outputs.length)return null;
  return {draft,receipt};
}
// Only the selected-VO executor calls this while holding its existing
// shared Runner lease. The original request and Idea arming are immutable.
export async function adoptNarratedDraftShell(env,rest,{row,idea,ids,route,expected,notes,script,duration,assertLease}){
  if(!expected||typeof assertLease!=="function"||!notes||notes.length>9750||!script||!Number.isInteger(duration)||duration<5)throw conflict();
  await assertLease();
  const fresh=await readNarratedDraftShell(env,rest,row,idea,ids,route,expected);
  if(!fresh)throw conflict();
  const d=fresh.draft, now=new Date().toISOString(), b={...d.publish_status,Updated_At:now,
    Script_Mode:"Force exact",Requested_Script:script,Voiceover_Mode:"Yes",Video_Duration_Seconds:duration,
    Voiceover_Duration_Seconds:duration,Video_Clip_Count_Mode:"Exact",Video_Clip_Count_Exact:ids.length,Carousel_Image_Mode:"Manual Upload"};
  const filter=(key,value)=>"&"+key+"=eq."+encodeURIComponent(typeof value==="string"?value:JSON.stringify(value));
  const scope="production_requests?id=eq."+d.id+"&airtable_record_id=eq."+d.airtable_record_id+"&idea_candidate_id=eq."+row.id+
    filter("updated_at",d.updated_at)+"&request_status=eq.Draft&promoted_content_item_id=is.null&master_asset_status=eq.None&output_plan_status=eq.Needs%20Plan&variant_status=is.null"+
    filter("production_notes",d.production_notes)+filter("publish_status",d.publish_status)+filter("master_assets",d.master_assets)+
    filter("output_plan",d.output_plan)+filter("variant_manifest",d.variant_manifest)+filter("production_job",d.production_job);
  const saved=await rest(env,scope+"&select=airtable_record_id,request_status,production_notes,publish_status",{
    method:"PATCH",headers:{Prefer:"return=representation"},
    body:{production_notes:notes,publish_status:b,updated_at:now}});
  if(!Array.isArray(saved)||saved.length!==1||saved[0].airtable_record_id!==d.airtable_record_id||
      saved[0].request_status!=="Draft"||saved[0].production_notes!==notes||!equal(saved[0].publish_status,b))throw conflict();
  return d.airtable_record_id;
}
