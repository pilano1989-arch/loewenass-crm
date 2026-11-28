import {retirementGrant as calculateGrant} from '@/lib/retirement-depot-rules.mjs';
export {retirementDepotSource,retirementDepotRules} from '@/lib/retirement-depot-rules.mjs';
export function retirementGrant(input: { year: number; annualOwn: number; children: number; eligibility: string; bonusEligible: boolean; bonusReceived: boolean }) {
  return calculateGrant(input) as {basic:number;children:number;bonus:number;total:number}|null;
}
