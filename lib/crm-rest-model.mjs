export const CRM_SESSION_HOURS=12;
export const CRM_SESSION_MS=CRM_SESSION_HOURS*60*60*1000;
// The deadline is supplied by the database from auth.sessions.created_at.
// UI clocks only schedule a recheck; a PIN unlock never changes this deadline.
export function restDeadline(status,monotonicNow){
 const remaining=Number(status.remaining_ms);
 if(!Number.isFinite(remaining)||remaining<0||remaining>CRM_SESSION_MS+1000)throw Error('Ungültige Sitzungsdauer.');
 return monotonicNow+remaining;
}
export function restDelay(deadline,monotonicNow){return Math.max(250,Math.min(60000,deadline-monotonicNow));}
export function restMetadataKeys(userId){return {tab:'la-crm-rest:'+userId,broadcast:'la-crm-rest-lock:'+userId,unlock:'la-crm-rest-unlock:'+userId};}

// A restored browser session is already PIN-authorized only when the server
// confirms that exact session. A local flag or refreshed JWT is not sufficient.
export function mayResumeCrmSession(status){
 return status?.ok===true&&status.expired===false&&status.pin_configured===true&&status.locked===false&&
  typeof status.session_id==='string'&&status.session_id.length>0&&typeof status.pin_version==='string'&&status.pin_version.length>0&&
  Number.isFinite(status.remaining_ms)&&status.remaining_ms>0&&status.remaining_ms<=CRM_SESSION_MS;
}
