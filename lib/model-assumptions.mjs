/** Central definitions. These are model assumptions, never a verified tariff or an actual tax calculation. */
export const MODEL_ASSUMPTIONS=Object.freeze({gross_return_pct:6,inflation_pct:2,fund_cost_pct:.77,capital_tax_pct:26.375});
export function annualReturnBreakdown(gross,cost,tax){
 const afterCosts=gross-cost,modelTax=Math.max(0,afterCosts)*tax/100;
 return {gross_pct:gross,cost_pct:cost,tax_drag_pct:modelTax,net_pct:afterCosts-modelTax};
}
