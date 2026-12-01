// #3159: a short ordinary scheduling delay is not incident backlog.
// Only a modern, exact authenticated original approval is eligible. The
// existing full publish eligibility gate and output lease/fence remain required.
import {WINDOWS_OUTAGE_RESUMED_AT} from "./windows-outage-control.mjs";
export const NORMAL_FRESH_GRACE_MS=30*60000;
const ms=v=>Date.parse(String(v??""));
const id=v=>/^rec[A-Za-z0-9]{14}$/.test(String(v??""));
const routes=new Map([["Facebook Reel","Facebook"],["Facebook Story","Facebook"],["Instagram Reel","Instagram"],["Instagram Story","Instagram"],["YouTube Short","YouTube"]]);
const historical=["Studio_3096_Historical_Qualification","Studio_3096_Historical_MAE_Receipt","Studio_Overdue_MAE_Recovery_Receipt","SM_3159_Outage_MAE_Receipt","Studio_3096_Reviewed_Repair_Candidate_v1","Studio_Early_Hold_Recovery_Proof","Studio_YT0_Preparation_Evidence_3096"];
export function normalFreshGraceScope(record){
  const f=record?.fields||{},a=f.SM_Factory_Supabase_Approval_Receipt,due=ms(f.Scheduled_Post_Date),approved=ms(a?.approved_at);
  const resumed=ms(WINDOWS_OUTAGE_RESUMED_AT);
  return id(record?.id)&&routes.get(f.Platform_Output_Type)===f.Platform&&routes.has(f.Platform_Output_Type)&&
    Number.isFinite(resumed)&&Number.isFinite(due)&&Number.isFinite(approved)&&approved>=resumed&&approved<=due&&
    due>resumed&&due===ms(f.Studio_Scheduled_At)&&
    a?.authority==="supabase"&&a.scheduled===true&&a.published===false&&
    a.actor_provenance==="authenticated_factory_submission"&&id(a.approval_actor_record_id)&&
    a.output_record_id===record.id&&Array.isArray(f.Content_Profile)&&f.Content_Profile.length===1&&
    id(f.Content_Profile[0])&&a.profile_record_id===f.Content_Profile[0]&&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(a.request_id||""))&&
    ms(a.scheduled_for)===due&&historical.every(k=>f[k]==null)&&
    Number(f.Studio_Publish_Dispatch_Count||0)===0&&Number(f.Publish_Attempt_Count||0)===0&&
    !f.Studio_Publish_Dispatch_At&&!f.Studio_Publish_Dispatch_Note&&!f.Publish_Started_At&&!f.Last_Publish_Attempt_At&&
    !f.Publish_Hold_Set_At&&!f.Publish_Hold_Released_At;
}
