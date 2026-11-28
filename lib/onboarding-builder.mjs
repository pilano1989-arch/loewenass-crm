export const VALUES_TEST_URL='https://einguterplan.de/werte/';
export const newElementId=(prefix='x')=>prefix+'_'+crypto.randomUUID().replaceAll('-','').slice(0,16);
export const fieldTypes={text:'Textfeld',textarea:'Notizenfeld',select:'Auswahlliste',date:'Datum',checkbox:'Bestätigung'};
export function moveListItem(items,id,delta){const result=[...items],i=result.findIndex(x=>x.id===id),j=i+delta;if(i>=0&&j>=0&&j<result.length)[result[i],result[j]]=[result[j],result[i]];return result;}
export const ONBOARDING_BOOKING_STAGES={prequalification:{title:'Vorstellungsgespräch vereinbaren',dateLabel:'Vereinbarter Vorstellungstermin'},response:{title:'Kick-off-Termin vereinbaren',dateLabel:'Vereinbarter Kick-off-Termin'},kickoff:{title:'Onboarding-Start vereinbaren',dateLabel:'Vereinbarter Onboarding-Start'}};
export function safeOnboardingUrl(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&u.hostname.includes('.')?u.href:null;}catch{return null;}}
export function withKickoffContent(template){
 const t=structuredClone(template),s=t.steps.find(s=>s.id==='kickoff');if(!s)return t;
 s.checks??=[];
 for(const c of [{id:'values_test',label:'Werte-Test gemeinsam durchgeführt',url:VALUES_TEST_URL},{id:'values_talk',label:'Werte, Umfeld und Umgang mit Ablehnung besprochen'},{id:'shared_meal',label:'Gemeinsam zu Mittag oder zu Abend gegessen'},{id:'start_date',label:'Onboarding-Beginn innerhalb einer Woche vereinbart'}])if(!s.checks.some(x=>x.id===c.id))s.checks.push(c);
 return t;
}
export function removePhase(template,id){const t=structuredClone(template),phase=t.steps.find(s=>s.id===id);if(!phase||t.steps.length<=1)return t;t.steps=t.steps.filter(s=>s.id!==id);for(const child of t.steps){if(child.tree_parent===id){if(phase.tree_parent)child.tree_parent=phase.tree_parent;else delete child.tree_parent;}}t.archived_steps=[...(t.archived_steps||[]).filter(s=>s.id!==id),phase];return t;}
export const uploadTypes={pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation'};
export function onboardingFileType(name){return uploadTypes[name.split('.').pop()?.toLowerCase()]||null;}
export async function validateOnboardingFile(file){
 const mime=onboardingFileType(file.name);if(!mime||!file.size||file.size>10485760)throw Error(file.name+': Bitte PDF, PNG, JPG, DOCX, XLSX oder PPTX bis 10 MB auswählen.');
 const b=new Uint8Array(await file.slice(0,8).arrayBuffer());
 const ok=mime==='application/pdf'?new TextDecoder().decode(b.slice(0,5))==='%PDF-':mime==='image/png'?b.slice(0,8).join(',')==='137,80,78,71,13,10,26,10':mime==='image/jpeg'?b[0]===255&&b[1]===216&&b[2]===255:b[0]===80&&b[1]===75&&b[2]===3&&b[3]===4;
 if(!ok)throw Error(file.name+': Dateiinhalt und Dateiendung passen nicht zusammen.');return mime;
}

export const ONBOARDING_FEATURES={booking:'Terminbuchung mit Calendly',keys:'Schlüssel / Transponder',forms:'Persönliche Beraterformulare',order:'Vertragsanforderung & Material',approval:'Praktische Freigabe durch Führungskraft'};
export function onboardingFeature(phase,key){return phase?.features?.[key]??({booking:['prequalification','response','kickoff'],keys:['day1'],forms:['day4'],order:['kickoff'],approval:['day3','day5']}[key]||[]).includes(phase?.id);}
export function setOnboardingFeature(phase,key,enabled){
 const s=structuredClone(phase);s.features={...s.features,[key]:enabled};
 const check=key==='keys'?{id:'key_handover',label:'Schlüssel / Transponder ausgegeben oder Nicht erforderlich begründet'}:key==='forms'?{id:'partner_forms',label:'Persönliche Beraterformulare erstellt und geprüft'}:null;
 if(check){s.checks=s.checks.filter(ch=>ch.id!==check.id);if(enabled)s.checks.push(check);}return s;
}
