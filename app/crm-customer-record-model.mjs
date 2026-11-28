export function recordCases(cases,kind='consultation'){return cases.filter(c=>(c.case_type||'consultation')===kind);}
export function preferredRecordCase(cases,kind,current=''){
 const list=recordCases(cases,kind);if(list.some(c=>c.id===current))return current;
 const rank={active:0,paused:1,closed:2};return [...list].sort((a,b)=>(rank[a.lifecycle]??3)-(rank[b.lifecycle]??3)||(Date.parse(b.updated_at||'')||0)-(Date.parse(a.updated_at||'')||0))[0]?.id||'';
}
export function recordPlanningGaps(c,inactive=false){if(!c||c.lifecycle==='closed')return[];return[!c.next_action?.trim()?'Aktion':'',!c.due_at?'Termin':'',!c.owner_email||inactive?'Zuständigkeit':''].filter(Boolean);}
export function recordContactPhones(fields={},fallback=''){const mobile=fields.mobile||'',phone=fields.phone||fallback||'';return[mobile,...(phone&&phone!==mobile?[phone]:[])].filter(Boolean);}

export function scopedRecord(key,loadedKey,data){return key&&key===loadedKey?data:null;}
export function snapshotRecord(value){return structuredClone(value);}

export async function copyRecordText(value,clipboard){
 if(typeof value!=='string'||!value.trim()||!clipboard?.writeText)throw Error('Zwischenablage nicht verfügbar.');
 await clipboard.writeText(value);
}
