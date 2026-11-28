export const PARTNER_EXIT_PAGE='partner-exit';
export const PARTNER_EXIT_STEPS=[{id:'start',label:'Austritt erfassen'},{id:'plan',label:'Rückgabe vereinbaren'},{id:'returns',label:'Schlüssel & Material'},{id:'access',label:'Zugänge sperren'},{id:'notice',label:'Partner informieren'},{id:'handover',label:'Kunden & Team übergeben'},{id:'customer-info',label:'Kunden informieren'},{id:'complete',label:'Exit abschließen'}];
/** @returns {Record<string, boolean>} */
export function partnerExitProgress(h,v){
 const checks=v?.checks||[],resolved=kind=>{const rows=checks.filter(c=>kind.includes(c.kind));return rows.length>0&&rows.every(c=>c.status!=='open');};
 const returns=resolved(['keys','material'])&&!(v?.keys||[]).some(k=>!k.returned_at);
 return {start:!!h?.id&&v?.crm_blocked===true,plan:!!v?.return_plan?.enabled||returns,returns,access:resolved(['access']),notice:v?.mail_state==='accepted'||!!v?.manual_notice_on,handover:h?.state==='assigned'&&!(h?.leadership?.pending?.length),'customer-info':h?.state==='assigned'&&h?.customer_info?.pending_count===0,complete:v?.closed===true};
}
