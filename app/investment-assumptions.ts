import {MODEL_ASSUMPTIONS} from '../lib/model-assumptions.mjs';
/** Existing policy model; product-specific costs and model tax rates are not actual tariff confirmations. */
export const policyAssumptions = {
  expectedReturnPct: MODEL_ASSUMPTIONS.gross_return_pct,
  acquisitionCostPct: 2.5,
  acquisitionCostMonths: 60,
  contributionAdminCostPct: 9.5,
  assetAdminContractualMonthlyPer10000Cents: 208,
  assetAdminCurrentMonthlyPer10000Cents: 125,
  fundCostPct: MODEL_ASSUMPTIONS.fund_cost_pct,
  effectiveCostPct: 1.88,
  insuranceInvestmentExemptionPct: 15,
  personalTaxRatePct: 30,
} as const;
