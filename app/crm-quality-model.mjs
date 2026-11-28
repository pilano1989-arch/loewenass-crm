export const QM_CRITERIA=[['complete','Unterlagen und vereinbarter Auftrag vollständig'],['traceable','Bearbeitung und Beratung nachvollziehbar dokumentiert'],['accurate','Angaben plausibel und mit vorhandenen Nachweisen abgeglichen'],['versions','Dokumente richtig zugeordnet und gültige Fassungen verwendet'],['privacy','Berechtigungen und Datenschutzanforderungen beachtet']];
export const QM_VALUES=['Nicht geprüft','In Ordnung','Abweichung','Nicht zutreffend'];
export function qmToday(){const parts=Object.fromEntries(new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(part=>[part.type,part.value]));return `${parts.year}-${parts.month}-${parts.day}`;}
export function emptyCheck(){return {clientId:crypto.randomUUID(),checkedOn:qmToday(),reference:'',scope:'',selection:'Fachlich ausgewählt',criteria:Object.fromEntries(QM_CRITERIA.map(([key])=>[key,'Nicht geprüft'])),evidence:'',action:'',responsible:'',followUpOf:null,sourceEvent:null};}
export function checkFromJournal(entry){return {...emptyCheck(),reference:String(entry.event_label||'').slice(0,160),scope:String(entry.event_label||'').slice(0,500),selection:'Anlassbezogen',sourceEvent:{id:entry.id,label:entry.event_label,customerId:entry.customer_id||null,subjectType:entry.subject_type,subjectId:entry.subject_id||null}};}
export function buildQmRecord(draft){
 if(!draft.reference.trim()||!draft.scope.trim()||!draft.evidence.trim())throw Error('Bitte Vorgangsbezug, Prüfumfang und Feststellungen beziehungsweise Nachweise ergänzen.');
 const checkedOn=String(draft.checkedOn||'');const parsed=new Date(checkedOn+'T12:00:00Z');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(checkedOn)||!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==checkedOn||checkedOn>qmToday())throw Error('Bitte das tatsächliche Prüfdatum angeben. Es darf nicht in der Zukunft liegen.');
 if(QM_CRITERIA.some(([key])=>!QM_VALUES.includes(draft.criteria[key])||draft.criteria[key]==='Nicht geprüft'))throw Error('Bitte alle Prüfpunkte bewerten oder als nicht zutreffend kennzeichnen.');
 if(QM_CRITERIA.every(([key])=>draft.criteria[key]==='Nicht zutreffend'))throw Error('Bitte mindestens einen anwendbaren Prüfpunkt bewerten.');
 const deviation=Object.values(draft.criteria).includes('Abweichung');
 if(deviation&&(!draft.action.trim()||!draft.responsible.trim()))throw Error('Bei einer Abweichung bitte eine Korrekturmaßnahme und die verantwortliche Person festhalten.');
 const record={schema:'LA-QM-1',clientId:draft.clientId,checkedOn,kind:draft.followUpOf?'Nachprüfung':'Stichprobe',reference:draft.reference.trim().slice(0,160),scope:draft.scope.trim().slice(0,500),selection:draft.selection,criteria:Object.fromEntries(QM_CRITERIA.map(([key])=>[key,draft.criteria[key]])),evidence:draft.evidence.trim().slice(0,1800),action:draft.action.trim().slice(0,1200),responsible:draft.responsible.trim().slice(0,120),followUpOf:draft.followUpOf||null,sourceEvent:draft.sourceEvent||null,result:deviation?'Abweichung festgestellt':'Ohne Feststellung'};
 if(JSON.stringify(record).length>5000)throw Error('Der Prüfvermerk ist zu lang. Bitte kürzen.');
 return record;
}
export function qmJournalPayload(record,password){return {p_password:password,p_category:'compliance',p_title:'QM · '+record.kind+' · '+record.reference,p_details:JSON.stringify(record)};}
export function parseQmEntry(entry){
 if(entry.event_type!=='manual_entry'||entry.event_category!=='compliance'||!entry.event_label?.startsWith('QM · '))return null;
 try{const record=JSON.parse(entry.details||'null');if(record?.schema!=='LA-QM-1'||!['Stichprobe','Nachprüfung'].includes(record.kind)||typeof record.reference!=='string'||!record.criteria||!QM_CRITERIA.every(([key])=>QM_VALUES.includes(record.criteria[key])))return null;return {...record,id:entry.id,checkedAt:entry.occurred_at,reviewer:entry.actor_name};}catch{return null;}
}
