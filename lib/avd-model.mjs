import {MODEL_ASSUMPTIONS,annualReturnBreakdown} from './model-assumptions.mjs';
import {retirementGrant,retirementDepotRules} from './retirement-depot-rules.mjs';
export const AVD_VERSION='2026-11-20-v146',AVD_CONSENT='AVD-Anfrage-2026-11-20';
export const AVD_SUCCESS='Super! Wir werden Dich bald zum Neuen Altersvorsorgedepot kontaktieren!';
export const AVD_INCOME=[['under25','Bis 25.000 €'],['25to50','25.000–50.000 €'],['50to75','50.000–75.000 €'],['over75','Über 75.000 €'],['unspecified','Möchte ich im Gespräch klären']];
export const AVD_WORK=[['employee','Angestellt / rentenversichert'],['civil_servant','Beamtin / Beamter'],['self_employed','Selbstständig / freiberuflich'],['other','Sonstiges / noch zu klären']];
export const AVD_DEFAULTS=Object.freeze({monthly:150,retirement_age:67,gross_pct:MODEL_ASSUMPTIONS.gross_return_pct,cost_pct:MODEL_ASSUMPTIONS.fund_cost_pct,inflation_pct:MODEL_ASSUMPTIONS.inflation_pct,payout_tax_pct:30});
export const avdYear=(date=new Date())=>Number(new Intl.DateTimeFormat('en',{year:'numeric',timeZone:'Europe/Berlin'}).format(date));
export const avdMoney=(n,digits=0)=>new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR',maximumFractionDigits:digits}).format(n);
function fail(message){throw new Error(message);}
function number(n,min,max,integer=false){return typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max&&(!integer||Number.isInteger(n));}
export function normalizeAvd(input,{year=avdYear(),contact=false}={}){
 if(!input||typeof input!=='object'||Array.isArray(input))fail('Bitte die Angaben prüfen.');
 const start=Math.max(year,2027),birth=input.birth_year;
 if(!number(birth,start-69,year-18,true))fail('Bitte ein gültiges Geburtsjahr angeben (ab 18, vor 70 im Startjahr).');
 if(!AVD_INCOME.some(([v])=>v===input.income))fail('Bitte deine Einkommensgruppe auswählen.');
 if(!AVD_WORK.some(([v])=>v===input.employment))fail('Bitte deine berufliche Situation auswählen.');
 if(!Array.isArray(input.children)||input.children.length>10)fail('Bitte die Kinderangaben prüfen.');
 const children=input.children.map(c=>{if(!c||!number(c.birth_year,year-25,year,true)||![18,25].includes(c.until_age))fail('Bitte Geburtsjahr und voraussichtliche Dauer der Kinderzulage prüfen.');return {birth_year:c.birth_year,until_age:c.until_age};});
 if(!number(input.monthly,10,570)||Math.abs(Math.round(input.monthly*100)-input.monthly*100)>1e-6)fail('Bitte einen monatlichen Sparbetrag von 10 bis 570 € angeben.');
 if(!number(input.retirement_age,65,70,true)||input.retirement_age<=start-birth)fail('Bitte ein Rentenalter nach deinem Alter im Startjahr wählen (65–70).');
 if(!number(input.gross_pct,-10,15)||!number(input.cost_pct,0,3)||!number(input.inflation_pct,0,10)||!number(input.payout_tax_pct,0,50))fail('Bitte die Rechenannahmen prüfen.');
 const name=String(input.full_name??'').trim(),phone=String(input.phone??'').trim();
 if(contact&&(typeof input.full_name!=='string'||(input.phone!==undefined&&typeof input.phone!=='string')||name.length<2||name.length>150||/[\r\n\x00-\x1f]/.test(name)||phone.length>50||!/^[-+() 0-9/.]*$/.test(phone)))fail('Bitte Namen und Telefonnummer prüfen.');
 return {birth_year:birth,employment:input.employment,income:input.income,children,monthly:input.monthly,retirement_age:input.retirement_age,gross_pct:input.gross_pct,cost_pct:input.cost_pct,inflation_pct:input.inflation_pct,payout_tax_pct:input.payout_tax_pct,full_name:name,phone};
}
// End-of-month contributions; yearly grants at year end. Tax refunds are not reinvested.
export function calculateAvd(raw,{year=avdYear()}={}){
 const v=normalizeAvd(raw,{year}),start_year=Math.max(2027,year),age=start_year-v.birth_year,years=v.retirement_age-age;
 const eligible=v.employment!=='other';
 const grantFor=y=>retirementGrant({year:y,annualOwn:v.monthly*12,children:v.children.filter(c=>y-c.birth_year<c.until_age).length,eligibility:eligible?'direct':'none',bonusEligible:false,bonusReceived:false});
 const net=annualReturnBreakdown(v.gross_pct,v.cost_pct,0).net_pct;
 const grow=rate=>{const monthlyRate=Math.pow(1+rate/100,1/12)-1;let capital=0,own=0,grants=0;const points=[{age,value:0,own:0,grants:0}];for(let y=0;y<years;y++){for(let m=0;m<12;m++){capital=capital*(1+monthlyRate)+v.monthly;own+=v.monthly;}const g=grantFor(start_year+y).total;capital+=g;grants+=g;points.push({age:age+y+1,value:Math.round(capital),own:Math.round(own),grants:Math.round(grants)});}return {capital:Math.round(capital),own:Math.round(own),grants:Math.round(grants),points};};
 const low_gross=Math.min(-3,v.gross_pct-3),high_gross=Math.max(9,v.gross_pct+3),middle=grow(net),low=grow(low_gross-v.cost_pct),high=grow(high_gross-v.cost_pct);
 // Finite capital withdrawal, explicitly zero assumed growth during payout.
 const pension=middle.capital/((85-v.retirement_age)*12);
 return {version:AVD_VERSION,rules_as_of:retirementDepotRules.asOf,start_year,age,years,retirement_age:v.retirement_age,end_age:85,net_pct:net,first_grant:grantFor(start_year),capital:middle.capital,own:middle.own,grants:middle.grants,real_capital:Math.round(middle.capital/Math.pow(1+v.inflation_pct/100,years)),monthly_gross:Math.round(pension),monthly_after_model_tax:Math.round(pension*(1-v.payout_tax_pct/100)),tax_refund_included:false,bonus_included:false,eligibility_assumed:eligible,low:low.capital,high:high.capital,low_gross,high_gross,points:middle.points};
}
export function avdFormText(input,result,{email,id,created_at,customer_address,customer_birth_date}){
 return [
 'LÖWEN ASSURANCE · Anfrage zum Altersvorsorgedepot',
 'Anfragenummer: '+id,'Eingegangen: '+new Date(created_at).toLocaleString('de-DE',{timeZone:'Europe/Berlin'}),
 '', 'KONTAKT','Name: '+input.full_name,'E-Mail: '+email,'Telefon: '+(input.phone||'Nicht angegeben'),
 ...(customer_address?['Anschrift: '+customer_address]:[]),...(customer_birth_date?['Hinterlegtes Geburtsdatum: '+customer_birth_date]:[]),'Geburtsjahr (Rechner): '+input.birth_year,'Berufliche Situation: '+AVD_WORK.find(([v])=>v===input.employment)?.[1],
 'Jahresbrutto (Gruppe): '+AVD_INCOME.find(([v])=>v===input.income)?.[1],
 'Berücksichtigte Kinder: '+input.children.length,...input.children.map((c,i)=>'Kind '+(i+1)+': geboren '+c.birth_year+'; Kinderzulage modellhaft bis Alter '+c.until_age),
 '', 'WUNSCH & MODELLRECHNUNG','Monatlicher Eigenbeitrag: '+avdMoney(input.monthly,2),'Modellbeginn: '+result.start_year,'Rentenalter: '+input.retirement_age,
 'Mögliche Grundzulage im ersten Jahr: '+avdMoney(result.first_grant.basic,2),'Mögliche Kinderzulage im ersten Jahr: '+avdMoney(result.first_grant.children,2),
 'Modellvermögen zum Rentenalter: '+avdMoney(result.capital),'Davon Eigenbeiträge: '+avdMoney(result.own),'Davon modellhafte Zulagen: '+avdMoney(result.grants),
 'Monatliche Kapitalentnahme bis 85 ohne Rendite in der Auszahlphase: '+avdMoney(result.monthly_gross)+' vor Steuer; '+avdMoney(result.monthly_after_model_tax)+' nach Modellsteuer',
 '', 'ANNAHMEN','Bruttorendite: '+input.gross_pct+' % p. a.; laufende Kosten: '+input.cost_pct+' % p. a.; nominal nach Kosten: '+result.net_pct+' % p. a.',
 'Inflation: '+input.inflation_pct+' % p. a.; Modellsteuersatz auf Auszahlungen: '+input.payout_tax_pct+' %.',
 'Ansparphase ohne laufende Ertragssteuer. Keine zusätzliche Steuererstattung oder Berufseinsteigerprämie eingerechnet. Kinderzulage endet mit dem angegebenen Alter. Förderberechtigung und Zuordnung der Kinderzulage sind zu prüfen.',
 'Unverbindliche Modellrechnung, keine Garantie und kein Vertragsabschluss. Regelstand: '+result.rules_as_of+'; Modell: '+AVD_VERSION,
 '', 'RÜCKMELDEWUNSCH','Ich möchte von Löwen Assurance zum Altersvorsorgedepot kontaktiert werden. Mit dem Klick auf Zum Depot habe ich die Übermittlung dieser Angaben per E-Mail an info@loewenass.de und die Ablage als Kundenanliegen bestätigt.','Bestätigung: '+AVD_CONSENT,
 ].join('\n');
}

// One scale per customer model: the 570-euro reference stays fixed while the saving rate changes.
export function avdChartBars(points,ceiling){const max=Math.max(1,ceiling),width=Math.max(2,350/Math.max(1,points.length)-3);return points.map((p,i)=>{const height=Math.max(0,Math.min(128,p.value/max*128));return {age:p.age,x:4+i*350/points.length,y:149-height,height,width};});}
