import {contributionPlan,projectPaymentPlan} from './investment-payment-plan';
import {policyAssumptions} from './investment-assumptions';
export const retirementToday=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export type RetirementValues={birth_year:number;retirement_age:number;kind:'insurance'|'fund_depot';start_capital:number;monthly:number};
export function retirementProjection(v:RetirementValues,today=retirementToday()){
 const year=Number(today.slice(0,4)),age=year-v.birth_year;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(today)||!Number.isInteger(v.birth_year)||age<18||age>79)throw Error('Bitte ein gültiges Geburtsjahr angeben.');
 if(!Number.isInteger(v.retirement_age)||v.retirement_age<50||v.retirement_age>80||v.retirement_age<=age)throw Error('Das Rentenalter muss nach deinem heutigen Alter liegen (50–80 Jahre).');
 if(!['insurance','fund_depot'].includes(v.kind)||!Number.isFinite(v.start_capital)||v.start_capital<0||v.start_capital>10000000||!Number.isFinite(v.monthly)||v.monthly<0||v.monthly>10000||Math.abs(v.monthly*100-Math.round(v.monthly*100))>1e-6||Math.abs(v.start_capital*100-Math.round(v.start_capital*100))>1e-6)throw Error('Bitte Kapital und Sparbetrag prüfen.');
 const endYear=v.birth_year+v.retirement_age,month=Number(today.slice(5,7)),day=Math.min(Number(today.slice(8,10)),new Date(Date.UTC(endYear,month,0)).getUTCDate());
 const end=`${endYear}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
 const plan=contributionPlan({startDate:today,endDate:end,amountCents:Math.round(v.monthly*100),frequency:'monthly',oneOffCents:Math.round(v.start_capital*100)});
 if(!plan)throw Error('Bitte Zeitraum und Beträge prüfen.');
 const a=policyAssumptions,result=projectPaymentPlan(plan,{insurance:v.kind==='insurance',returnPct:a.expectedReturnPct,fundCostPct:a.fundCostPct,payoutAge:v.retirement_age,contributionAdminPct:a.contributionAdminCostPct,acquisitionPct:a.acquisitionCostPct,assetMonthlyPer10000:a.assetAdminCurrentMonthlyPer10000Cents/100,taxPct:a.personalTaxRatePct});
 const last=result.series.length-1,points=result.series.filter(p=>p.month===0||p.month%12===0||p.month===last).map(p=>({age:age+p.month/12,value:p.value}));
 return {...result,plan,age,points,start_year:year,retirement_age:v.retirement_age,payout_end_age:85,monthly_available:(result.afterTax??result.nominal)/((85-v.retirement_age)*12),payout_after_tax:result.afterTax!==null};
}
