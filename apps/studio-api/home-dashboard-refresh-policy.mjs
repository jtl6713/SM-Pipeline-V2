// UI cache remains fresh for five minutes. The existing scheduled warmer
// runs every five minutes, but a scan can finish up to a minute after its
// start (the CAS lease). Give only that warmer one minute of headroom.
// No new trigger/scan path, no force, no change to the recovery 10m age gate.
export const DASHBOARD_UI_FRESH_MS=5*60*1000;
export const DASHBOARD_SCHEDULED_WARM_FRESH_MS=4*60*1000;
export function dashboardRefreshNeeded(head,now,{force=false,scheduledWarm=false}={}){
 if(!head||force)return true;
 const freshMs=scheduledWarm===true?DASHBOARD_SCHEDULED_WARM_FRESH_MS:DASHBOARD_UI_FRESH_MS;
 return !Number.isFinite(head.observedAt)||!Number.isFinite(now)||head.observedAt>now||now-head.observedAt>=freshMs;
}
