export const ADVICE_HEADER = 'Beratungsbogen | Version 1';
export const ADVICE_FIELDS = [
  ['kind','Dokumentenart',40],['documentDate','Stand',10],['name','Name',160],['birthDate','Geburtsdatum',10],
  ['address','Anschrift',240],['email','E-Mail',160],['phone','Telefon',80],['maritalStatus','Familienstand',100],
  ['employmentStatus','Beschäftigung',140],['employer','Arbeitgeber',160],['occupation','Beruf',160],['household','Haushalt / Angehörige',180],
  ['income','Monatliches Nettoeinkommen',80],['expenses','Regelmäßige monatliche Ausgaben',80],['assets','Vermögen / Rücklagen',160],['liabilities','Verbindlichkeiten',160],
  ['goals','Ziele & Wünsche',900],['coverage','Bestehende Absicherung (Auszug)',1800],['notes','Gesprächsnotizen',1400],['nextSteps','Nächste Schritte',900],
];
export function adviceToday(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
export function emptyAdvice(){return Object.fromEntries(ADVICE_FIELDS.map(([key])=>[key,key==='kind'?'Kundenkurzakte':key==='documentDate'?adviceToday():'']));}
/** @returns {Record<string,string>} */
export function normalizeAdvice(input){
  /** @type {Record<string,string>} */
  const result={};
  for(const [key,label,limit] of ADVICE_FIELDS){
    const value=String(input[key]??'').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').replace(/\n{2,}/g,'\n').trim();
    if(value.length>limit)throw Error(`${label}: Bitte auf ${limit} Zeichen kürzen.`);
    result[key]=value;
  }
  if(!['Kundenkurzakte','Selbstauskunft'].includes(result.kind))throw Error('Bitte eine gültige Dokumentenart auswählen.');
  for(const key of ['documentDate','birthDate'])if(result[key]){const date=new Date(result[key]+'T12:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(result[key])||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==result[key]||result[key]>adviceToday())throw Error('Bitte ein gültiges Datum angeben, das nicht in der Zukunft liegt.');}
  return result;
}
export function adviceToText(input){const data=normalizeAdvice(input);return (ADVICE_HEADER+ADVICE_FIELDS.map(([key,label])=>'\n\n'+label+':\n'+data[key]).join('')).trimEnd();}
export function parseAdviceText(text){
  if(typeof text!=='string'||!text.startsWith(ADVICE_HEADER+'\n\n'))return null;
  const data={};let cursor=ADVICE_HEADER.length;
  for(let i=0;i<ADVICE_FIELDS.length;i++){
    const [key,label]=ADVICE_FIELDS[i],marker='\n\n'+label+':\n';
    if(!text.startsWith(marker,cursor)){if(i===ADVICE_FIELDS.length-1&&text.slice(cursor)===marker.trimEnd()){data[key]='';break;}return null;}
    const start=cursor+marker.length,next=ADVICE_FIELDS[i+1];
    const end=next?text.indexOf('\n\n'+next[1]+':',start):text.length;
    if(end<start)return null;data[key]=text.slice(start,end);cursor=end;
  }
  try{return normalizeAdvice(data);}catch{return null;}
}
export function adviceFromContext(context){
  const p=context.customer||{},m=context.master||{},result=emptyAdvice();
  Object.assign(result,{name:[m.first_name,m.last_name].filter(Boolean).join(' ')||p.full_name||'',birthDate:m.birth_date||'',address:[[m.street,m.house_number].filter(Boolean).join(' '),[m.postal_code,m.city].filter(Boolean).join(' ')].filter(Boolean).join(', '),email:p.email||'',phone:m.mobile||m.phone||p.phone||'',maritalStatus:m.marital_status||'',employmentStatus:m.employment_status||'',employer:m.employer||'',occupation:m.occupation||'',goals:(m.goals||[]).join('\n')});
  const contracts=context.contracts||[];
  if(contracts.length)result.coverage=`Auszug: ${contracts.length} von ${context.contractCount??contracts.length} Verträgen.\n`+contracts.map(c=>[c.category,c.provider,c.product_name,c.status==='cancelled'?'beendet':c.status==='active'?'aktiv':c.status].filter(Boolean).join(' | ')).join('\n');
  return result;
}
export function adviceFileName(draft,blank=false){const part=blank?'Blanko':(draft.name||'Beratungsbogen').normalize('NFKD').replace(/[^a-zA-Z0-9_-]+/g,'_').slice(0,70);return `LA_${blank?'Beratungsbogen':draft.kind}_${part}.pdf`;}
