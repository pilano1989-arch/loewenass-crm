import {MODEL_ASSUMPTIONS,annualReturnBreakdown} from './model-assumptions.mjs';
export const BUDGET_FREQUENCIES={monthly:'Monatlich',quarterly:'Vierteljährlich',semiannual:'Halbjährlich',annual:'Jährlich'};
export const BUDGET_CATEGORIES=[
 {id:'income',label:'Einnahmen',kind:'income',color:'#163a70'},
 {id:'housing',label:'Wohnen',kind:'expense',color:'#4a789f'},
 {id:'insurance',label:'Versicherungen & Vorsorge',kind:'expense',color:'#8197aa'},
 {id:'mobility',label:'Mobilität',kind:'expense',color:'#759b8b'},
 {id:'living',label:'Lebenshaltung',kind:'expense',color:'#99b4a8'},
 {id:'subscriptions',label:'Verträge & Abos',kind:'expense',color:'#b7b4a0'},
 {id:'leisure',label:'Freizeit & Sonstiges',kind:'expense',color:'#a2b3c6'},
 {id:'reserve',label:'Rücklagen',kind:'reserve',color:'#358c86'},
 {id:'investment',label:'Investieren',kind:'investment',color:'#155e68'},
];
export const frequencyMonths={monthly:1,quarterly:3,semiannual:6,annual:12};
export function parseBudgetMoney(value){const raw=String(value??'').trim().replace(/\s/g,'');if(!/^(\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(raw))return null;const cents=Math.round(Number(raw.replace(/\./g,'').replace(',','.'))*100);return Number.isSafeInteger(cents)&&cents<=100000000000?cents:null;}
export function budgetMonthlyCents(item){return Math.round(item.amount_cents/(frequencyMonths[item.frequency]||1));}
export function budgetSummary(items){const totals={income:0,expense:0,reserve:0,investment:0,assigned:0,free:0};for(const i of items){const kind=BUDGET_CATEGORIES.find(c=>c.id===i.category)?.kind;if(kind)totals[kind]+=budgetMonthlyCents(i);}totals.assigned=totals.expense+totals.reserve+totals.investment;totals.free=totals.income-totals.assigned;return totals;}
export function actualBudgetSummary(rows){const out={income:0,expense:0,reserve:0,investment:0,assigned:0,free:0};for(const r of rows)if(Object.hasOwn(out,r.kind))out[r.kind]+=r.amount_cents;out.assigned=out.expense+out.reserve+out.investment;out.free=out.income-out.assigned;return out;}
export function budgetDueDate(item,month){if(!item.first_due_on||!/^\d{4}-\d{2}$/.test(month))return null;const [year,m]=month.split('-').map(Number),[firstYear,firstMonth,day]=item.first_due_on.split('-').map(Number),delta=(year-firstYear)*12+m-firstMonth,period=frequencyMonths[item.frequency];if(delta<0||!period||delta%period)return null;const last=new Date(Date.UTC(year,m,0)).getUTCDate();return month+'-'+String(Math.min(day,last)).padStart(2,'0');}
export function budgetCsv(rows){const cell=v=>'"'+String(v??'').replace(/^[\s]*[=+\-@]|^[\t\r]/,"'$&").replaceAll('"','""')+'"';return '\uFEFF'+[['Datum','Bezeichnung','Art','Betrag EUR'],...rows.map(r=>[r.booked_on,r.title,r.kind,(r.amount_cents/100).toFixed(2).replace('.',',')])].map(row=>row.map(cell).join(';')).join('\r\n');}
export const FREEDOM_DEFAULTS={monthly_income_cents:200000,capital_cents:0,monthly_saving_cents:30000,current_age:30,target_age:60,end_age:95,return_pct:MODEL_ASSUMPTIONS.gross_return_pct,inflation_pct:MODEL_ASSUMPTIONS.inflation_pct,consume_capital:true,annual_cost_pct:MODEL_ASSUMPTIONS.fund_cost_pct,tax_pct:MODEL_ASSUMPTIONS.capital_tax_pct,model_version:2};
export function financialFreedom(p){
 if(Object.hasOwn(p,'model_version')&&p.model_version!==2)return {error:'Unbekannte Modellversion.'};
 const modern=p.model_version===2;const keys=Object.keys(FREEDOM_DEFAULTS).filter(k=>modern||!['annual_cost_pct','tax_pct','model_version'].includes(k));if(keys.some(k=>k==='consume_capital'?typeof p[k]!=='boolean':!Number.isFinite(p[k])))return {error:'Bitte alle Rechenwerte vollständig angeben.'};
 if(p.monthly_income_cents<=0||p.capital_cents<0||p.monthly_saving_cents<0||p.current_age<18||p.target_age<=p.current_age||p.target_age>100||(p.consume_capital&&p.end_age<=p.target_age)||p.end_age>120||p.return_pct<0||p.return_pct>20||p.inflation_pct<0||p.inflation_pct>15)return {error:'Bitte Alter, Zeitraum und Annahmen prüfen.'};
 if(modern&&(p.annual_cost_pct<0||p.annual_cost_pct>20||p.tax_pct<0||p.tax_pct>60))return {error:'Bitte Kosten und Steuerannahme prüfen.'};
 const breakdown=modern?annualReturnBreakdown(p.return_pct,p.annual_cost_pct,p.tax_pct):{net_pct:p.return_pct};
 const months=Math.round((p.target_age-p.current_age)*12),withdrawMonths=Math.round((p.end_age-p.target_age)*12),monthlyRate=Math.pow((1+breakdown.net_pct/100)/(1+p.inflation_pct/100),1/12)-1;
 if(!p.consume_capital&&monthlyRate<=0)return {error:'Bei Kapitalerhalt muss die angenommene Rendite nach Kosten und Steuern höher als die Inflation sein.'};
 const factor=n=>Math.abs(monthlyRate)<1e-10?n:Math.expm1(n*Math.log1p(monthlyRate))/monthlyRate;
 const target=p.consume_capital?p.monthly_income_cents*(Math.abs(monthlyRate)<1e-10?withdrawMonths:-Math.expm1(-withdrawMonths*Math.log1p(monthlyRate))/monthlyRate):p.monthly_income_cents/monthlyRate;
 const growth=Math.pow(1+monthlyRate,months),needed=Math.max(0,(target-p.capital_cents*growth)/factor(months)),projected=p.capital_cents*growth+p.monthly_saving_cents*factor(months),points=[];
 for(let year=0;year<=p.target_age-p.current_age;year++){const n=Math.round(year*12);points.push({age:p.current_age+year,value_cents:Math.round(p.capital_cents*Math.pow(1+monthlyRate,n)+p.monthly_saving_cents*factor(n))});}
 if(![target,needed,projected].every(Number.isFinite))return {error:'Mit diesen Annahmen ist keine endliche Modellrechnung möglich.'};
 return {return_breakdown:breakdown,legacy:!modern,target_cents:Math.round(target),required_monthly_cents:Math.ceil(needed),projected_cents:Math.round(projected),gap_cents:Math.round(Math.max(0,target-projected)),monthly_rate:monthlyRate,points};
}
