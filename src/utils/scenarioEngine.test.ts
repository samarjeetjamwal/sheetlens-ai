import test from 'node:test';
import assert from 'node:assert/strict';
import { generateSampleFinancialWorkbook } from './sampleWorkbook';
import { parseWorkbookBuffer } from './workbookParser';
import { computeScenarioProjection, DEFAULT_SCENARIO, SCENARIO_PRESETS } from './scenarioEngine';

test('computeScenarioProjection returns exact zero deltas for Base Case', () => {
  const { buffer, fileName } = generateSampleFinancialWorkbook();
  const wb = parseWorkbookBuffer(buffer, fileName, buffer.byteLength);
  const res = computeScenarioProjection(wb, DEFAULT_SCENARIO);

  assert.equal(res.revenue.delta, 0);
  assert.equal(res.opex.delta, 0);
  assert.equal(res.netProfit.delta, 0);
  assert.equal(res.netCashFlow.delta, 0);
  assert.equal(res.sheetImpacts.length, wb.sheetCount);
  assert.equal(res.isDerivedFromFallback, false);
});

test('computeScenarioProjection scales revenue, net profit, and cash flow deterministically', () => {
  const { buffer, fileName } = generateSampleFinancialWorkbook();
  const wb = parseWorkbookBuffer(buffer, fileName, buffer.byteLength);

  const upside = SCENARIO_PRESETS.find((p) => p.id === 'upside')!;
  const downside = SCENARIO_PRESETS.find((p) => p.id === 'downside')!;

  const resUp = computeScenarioProjection(wb, upside.assumptions);
  const resDown = computeScenarioProjection(wb, downside.assumptions);

  assert.ok(resUp.revenue.projected > resUp.revenue.baseline);
  assert.ok(resUp.netProfit.projected > resUp.netProfit.baseline);
  assert.ok(resUp.netCashFlow.projected > resUp.netCashFlow.baseline);

  assert.ok(resDown.revenue.projected < resDown.revenue.baseline);
  assert.ok(resDown.netProfit.projected < resDown.netProfit.baseline);
  assert.ok(resDown.netCashFlow.projected < resDown.netCashFlow.baseline);

  // Exact +15% revenue check
  assert.ok(Math.abs(resUp.revenue.deltaPct! - 15) < 0.05);
  // Every worksheet appears in impact summary
  assert.equal(resUp.sheetImpacts.length, 6);
  const salesImpact = resUp.sheetImpacts.find((s) => s.sheetName === 'Executive Sales');
  assert.ok(salesImpact && salesImpact.delta !== null && salesImpact.delta > 0);
});
