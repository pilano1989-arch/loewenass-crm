// Shared by contract view and enquiry calculator. BMF / DRV verified 20 November 2026.
export const retirementDepotSource='https://www.bundesfinanzministerium.de/Content/DE/FAQ/reform-der-privaten-altersvorsorge.html';
export const retirementDepotRules=Object.freeze({asOf:'20.11.2026',firstYear:2027,minimum:120,firstBand:360,firstRate:.5,secondBand:1440,secondRate:.25,maxContribution:6840,childCap:300,bonus:200,standardCostCap:1,minPayoutAge:65,maxPayoutAge:70,minimumEndAge:85,lumpSumCap:30});
export function retirementGrant(input){
 if(input.year<2027||!Number.isFinite(input.annualOwn)||input.annualOwn<0||input.annualOwn>6840)return null;
 if(input.eligibility==='none')return {basic:0,children:0,bonus:0,total:0};
 if(input.eligibility!=='direct'||!Number.isInteger(input.children)||input.children<0||input.children>30)return null;
 const eligible=input.annualOwn>=120;
 const basic=eligible?Math.min(input.annualOwn,360)*.5+Math.min(Math.max(0,input.annualOwn-360),1440)*.25:0;
 const children=eligible?Math.min(input.annualOwn,300)*input.children:0;
 const bonus=eligible&&input.bonusEligible&&!input.bonusReceived?200:0;
 return {basic,children,bonus,total:Math.round((basic+children+bonus)*100)/100};
}
