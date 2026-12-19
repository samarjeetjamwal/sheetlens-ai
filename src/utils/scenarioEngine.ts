import type { ParsedWorkbook } from '../types/workbook';

export interface ScenarioAssumptions {
  revenueGrowthPct: number;
  cogsChangePct: number;
  opexChangePct: number;
  collectionEfficiencyPct: number;
  capexChangePct: number;
}

export interface ScenarioPreset {
  id: string;
  label: string;
  description: string;
  assumptions: ScenarioAssumptions;
}

export const DEFAULT_SCENARIO: ScenarioAssumptions = {
  revenueGrowthPct: 0,
  cogsChangePct: 0,
  opexChangePct: 0,
  collectionEfficiencyPct: 0,
  capexChangePct: 0,
};

export const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: 'base',
    label: 'Base Case',
    description: 'Current actuals from the uploaded workbook',
    assumptions: { ...DEFAULT_SCENARIO },
  },
  {
    id: 'upside',
    label: 'Upside Growth',
    description: 'Strong top-line expansion with modest operating investment',
    assumptions: {
      revenueGrowthPct: 15,
      cogsChangePct: -2,
      opexChangePct: 5,
      collectionEfficiencyPct: 4,
      capexChangePct: 10,
    },
  },
  {
    id: 'efficiency',
    label: 'Cost Discipline',
    description: 'Margin defense via procurement savings and lower OpEx',
    assumptions: {
      revenueGrowthPct: 4,
      cogsChangePct: -6,
      opexChangePct: -12,
      collectionEfficiencyPct: 3,
      capexChangePct: -10,
    },
  },
  {
    id: 'downside',
    label: 'Downside Stress',
    description: 'Revenue contraction with tighter collections pressure',
    assumptions: {
      revenueGrowthPct: -15,
      cogsChangePct: 5,
      opexChangePct: 2,
      collectionEfficiencyPct: -8,
      capexChangePct: -20,
    },
  },
];

export interface ScenarioMetricDelta {
  baseline: number;
  projected: number;
  delta: number;
  deltaPct: number | null;
}

export interface ScenarioSeriesPoint {
  period: string;
  baselineRevenue: number;
  projectedRevenue: number;
  baselineNetProfit: number;
  projectedNetProfit: number;
  baselineCashFlow: number;
  projectedCashFlow: number;
}

export interface SheetImpactRow {
  sheetName: string;
  role: string;
  metricLabel: string;
  baseline: number | null;
  projected: number | null;
  delta: number | null;
  deltaPct: number | null;
  driver: string;
}

export interface ScenarioResult {
  revenue: ScenarioMetricDelta;
  cogs: ScenarioMetricDelta;
  grossProfit: ScenarioMetricDelta;
  grossMarginPct: ScenarioMetricDelta;
  opex: ScenarioMetricDelta;
  netProfit: ScenarioMetricDelta;
  netMarginPct: ScenarioMetricDelta;
  operatingCashFlow: ScenarioMetricDelta;
  netCashFlow: ScenarioMetricDelta;
  workingCapital: ScenarioMetricDelta | null;
  series: ScenarioSeriesPoint[];
  sheetImpacts: SheetImpactRow[];
  isDerivedFromFallback: boolean;
}

function makeDelta(baseline: number, projected: number): ScenarioMetricDelta {
  const delta = projected - baseline;
  const deltaPct = baseline !== 0 ? (delta / Math.abs(baseline)) * 100 : null;
  return {
    baseline: Number(baseline.toFixed(2)),
    projected: Number(projected.toFixed(2)),
    delta: Number(delta.toFixed(2)),
    deltaPct: deltaPct !== null ? Number(deltaPct.toFixed(2)) : null,
  };
}

/**
 * Computes deterministic scenario projections across financial metrics,
 * period series, and every worksheet in the workbook.
 */
export function computeScenarioProjection(
  workbook: ParsedWorkbook,
  assumptions: ScenarioAssumptions
): ScenarioResult {
  const f = workbook.financials;
  const revMult = 1 + assumptions.revenueGrowthPct / 100;
  const cogsMult = 1 + assumptions.cogsChangePct / 100;
  const opexMult = 1 + assumptions.opexChangePct / 100;
  const collFactor = assumptions.collectionEfficiencyPct / 100;
  const capexMult = 1 + assumptions.capexChangePct / 100;

  let baseRevenue = f.totalRevenue ?? 0;
  let baseCogs = f.totalCogs ?? 0;
  let baseOpex = f.totalExpenses ?? 0;
  let isDerivedFromFallback = false;

  // Fallback for non-standard workbooks without explicit Revenue/Expense sheets
  if (!f.hasFinancialData || (baseRevenue === 0 && baseOpex === 0)) {
    isDerivedFromFallback = true;
    const numericSums = workbook.sheets
      .filter((s) => !s.isEmpty && !s.isTextOnly)
      .flatMap((s) =>
        s.columns
          .filter((c) => (c.type === 'currency' || c.type === 'number') && c.sum !== null)
          .map((c) => Math.abs(c.sum as number))
      )
      .sort((a, b) => b - a);
    baseRevenue = numericSums[0] ?? 0;
    baseOpex = numericSums[1] ?? baseRevenue * 0.45;
  }

  const projRevenue = baseRevenue * revMult;
  // COGS scales with revenue volume plus direct unit-cost change %
  const projCogs = baseCogs * revMult * cogsMult;
  const baseGross = baseRevenue - baseCogs;
  const projGross = projRevenue - projCogs;
  const baseGrossMargin = baseRevenue !== 0 ? (baseGross / baseRevenue) * 100 : 0;
  const projGrossMargin = projRevenue !== 0 ? (projGross / projRevenue) * 100 : 0;

  const projOpex = baseOpex * opexMult;
  const baseNet = baseGross - baseOpex;
  const projNet = projGross - projOpex;
  const baseNetMargin = baseRevenue !== 0 ? (baseNet / baseRevenue) * 100 : 0;
  const projNetMargin = projRevenue !== 0 ? (projNet / projRevenue) * 100 : 0;

  // Cash flow projection links net profit change, AR/collection efficiency, and CapEx shifts
  const baseOpCF = f.operatingCashFlow ?? baseNet;
  const netProfitShift = projNet - baseNet;
  const collectionCashImpact = projRevenue * collFactor * 0.12;
  const projOpCF = baseOpCF + netProfitShift + collectionCashImpact;

  const baseInvCF = f.investingCashFlow ?? 0;
  const projInvCF = baseInvCF < 0 ? baseInvCF * capexMult : baseInvCF;
  const baseFinCF = f.financingCashFlow ?? 0;

  const baseNetCF = f.netCashFlow ?? baseOpCF + baseInvCF + baseFinCF;
  const invShift = projInvCF - baseInvCF;
  const projNetCF = baseNetCF + (projOpCF - baseOpCF) + invShift;

  // Working capital impact if Balance Sheet exists
  const workingCapital =
    f.workingCapital !== null
      ? makeDelta(
          f.workingCapital,
          f.workingCapital + (projNetCF - baseNetCF) - collectionCashImpact * 0.25
        )
      : null;

  // Build period-by-period baseline vs projected series
  const periodCount = Math.max(1, f.monthlySeries.length);
  const series: ScenarioSeriesPoint[] =
    f.monthlySeries.length > 0
      ? f.monthlySeries.map((pt) => {
          const pBaseRev = pt.revenue;
          const pProjRev = pBaseRev * revMult;
          const pBaseCogs = pt.cogs;
          const pProjCogs = pBaseCogs * revMult * cogsMult;
          const pBaseOpex = pt.expenses;
          const pProjOpex = pBaseOpex * opexMult;
          const pBaseNet = pBaseRev - pBaseCogs - pBaseOpex;
          const pProjNet = pProjRev - pProjCogs - pProjOpex;
          const pBaseCF = pt.cashFlow !== 0 ? pt.cashFlow : pBaseNet;
          const pNetShift = pProjNet - pBaseNet;
          const pCollImpact = pProjRev * collFactor * 0.12;
          const pCapexShift = invShift / periodCount;
          const pProjCF = pBaseCF + pNetShift + pCollImpact + pCapexShift;

          return {
            period: pt.period,
            baselineRevenue: Number(pBaseRev.toFixed(2)),
            projectedRevenue: Number(pProjRev.toFixed(2)),
            baselineNetProfit: Number(pBaseNet.toFixed(2)),
            projectedNetProfit: Number(pProjNet.toFixed(2)),
            baselineCashFlow: Number(pBaseCF.toFixed(2)),
            projectedCashFlow: Number(pProjCF.toFixed(2)),
          };
        })
      : [
          {
            period: 'Total',
            baselineRevenue: Number(baseRevenue.toFixed(2)),
            projectedRevenue: Number(projRevenue.toFixed(2)),
            baselineNetProfit: Number(baseNet.toFixed(2)),
            projectedNetProfit: Number(projNet.toFixed(2)),
            baselineCashFlow: Number(baseNetCF.toFixed(2)),
            projectedCashFlow: Number(projNetCF.toFixed(2)),
          },
        ];

  // Cross-worksheet impact table covering EVERY worksheet in the workbook
  const sheetImpacts: SheetImpactRow[] = workbook.sheets.map((sheet) => {
    if (sheet.isEmpty || sheet.isTextOnly) {
      return {
        sheetName: sheet.name,
        role: sheet.role,
        metricLabel: '—',
        baseline: null,
        projected: null,
        delta: null,
        deltaPct: null,
        driver: sheet.isEmpty ? 'No numeric data' : 'Qualitative context (no numeric impact)',
      };
    }

    if (sheet.name === f.sourceSheets.revenue || sheet.role === 'Sales Ledger' || sheet.role === 'Income Statement / P&L') {
      const b = f.totalRevenue ?? sheet.columns.find((c) => c.sum !== null)?.sum ?? 0;
      const p = b * revMult;
      const d = p - b;
      return {
        sheetName: sheet.name,
        role: sheet.role,
        metricLabel: 'Revenue Total',
        baseline: Number(b.toFixed(2)),
        projected: Number(p.toFixed(2)),
        delta: Number(d.toFixed(2)),
        deltaPct: b !== 0 ? Number(((d / Math.abs(b)) * 100).toFixed(2)) : null,
        driver: `Revenue growth (${assumptions.revenueGrowthPct >= 0 ? '+' : ''}${assumptions.revenueGrowthPct}%)`,
      };
    }

    if (sheet.name === f.sourceSheets.expenses || sheet.role === 'Expense Detail' || sheet.role === 'Payroll') {
      const b = f.totalExpenses ?? sheet.columns.find((c) => c.sum !== null)?.sum ?? 0;
      const p = b * opexMult;
      const d = p - b;
      return {
        sheetName: sheet.name,
        role: sheet.role,
        metricLabel: 'Total Expenses',
        baseline: Number(b.toFixed(2)),
        projected: Number(p.toFixed(2)),
        delta: Number(d.toFixed(2)),
        deltaPct: b !== 0 ? Number(((d / Math.abs(b)) * 100).toFixed(2)) : null,
        driver: `Operating expense adjustment (${assumptions.opexChangePct >= 0 ? '+' : ''}${assumptions.opexChangePct}%)`,
      };
    }

    if (sheet.name === f.sourceSheets.cashFlow || sheet.role === 'Cash Flow') {
      const b = baseNetCF;
      const p = projNetCF;
      const d = p - b;
      return {
        sheetName: sheet.name,
        role: sheet.role,
        metricLabel: 'Net Cash Flow',
        baseline: Number(b.toFixed(2)),
        projected: Number(p.toFixed(2)),
        delta: Number(d.toFixed(2)),
        deltaPct: b !== 0 ? Number(((d / Math.abs(b)) * 100).toFixed(2)) : null,
        driver: 'Net profit flow-through, collections & CapEx',
      };
    }

    if (sheet.name === f.sourceSheets.balanceSheet || sheet.role === 'Balance Sheet') {
      const b = f.totalAssets ?? 0;
      const cashDelta = projNetCF - baseNetCF;
      const p = b + cashDelta;
      return {
        sheetName: sheet.name,
        role: sheet.role,
        metricLabel: 'Total Assets (est.)',
        baseline: Number(b.toFixed(2)),
        projected: Number(p.toFixed(2)),
        delta: Number(cashDelta.toFixed(2)),
        deltaPct: b !== 0 ? Number(((cashDelta / Math.abs(b)) * 100).toFixed(2)) : null,
        driver: 'Ending cash & retained earnings impact',
      };
    }

    if (sheet.name === f.sourceSheets.budget || sheet.role === 'Budget vs. Actual') {
      const b = f.totalBudget ?? f.totalActual ?? sheet.columns.find((c) => c.sum !== null)?.sum ?? 0;
      // Blend net top-line + opex variance effect against budget baseline
      const blendedProj = b + (projNet - baseNet);
      const d = blendedProj - b;
      return {
        sheetName: sheet.name,
        role: sheet.role,
        metricLabel: 'Budget / Plan Net Shift',
        baseline: Number(b.toFixed(2)),
        projected: Number(blendedProj.toFixed(2)),
        delta: Number(d.toFixed(2)),
        deltaPct: b !== 0 ? Number(((d / Math.abs(b)) * 100).toFixed(2)) : null,
        driver: 'Combined revenue & OpEx variance vs. baseline',
      };
    }

    // Any other custom numeric worksheet scales against revenue activity
    const numCol = sheet.columns.find((c) => (c.type === 'currency' || c.type === 'number') && c.sum !== null);
    if (numCol && numCol.sum !== null) {
      const b = numCol.sum;
      const p = b * (sheet.role === 'Inventory' ? revMult * cogsMult : revMult);
      const d = p - b;
      return {
        sheetName: sheet.name,
        role: sheet.role,
        metricLabel: numCol.name,
        baseline: Number(b.toFixed(2)),
        projected: Number(p.toFixed(2)),
        delta: Number(d.toFixed(2)),
        deltaPct: b !== 0 ? Number(((d / Math.abs(b)) * 100).toFixed(2)) : null,
        driver: sheet.role === 'Inventory' ? 'Demand volume & unit cost factor' : 'Revenue growth activity link',
      };
    }

    return {
      sheetName: sheet.name,
      role: sheet.role,
      metricLabel: '—',
      baseline: null,
      projected: null,
      delta: null,
      deltaPct: null,
      driver: 'No numeric metric column detected',
    };
  });

  return {
    revenue: makeDelta(baseRevenue, projRevenue),
    cogs: makeDelta(baseCogs, projCogs),
    grossProfit: makeDelta(baseGross, projGross),
    grossMarginPct: makeDelta(baseGrossMargin, projGrossMargin),
    opex: makeDelta(baseOpex, projOpex),
    netProfit: makeDelta(baseNet, projNet),
    netMarginPct: makeDelta(baseNetMargin, projNetMargin),
    operatingCashFlow: makeDelta(baseOpCF, projOpCF),
    netCashFlow: makeDelta(baseNetCF, projNetCF),
    workingCapital,
    series,
    sheetImpacts,
    isDerivedFromFallback,
  };
}
