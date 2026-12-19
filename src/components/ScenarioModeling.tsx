import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from 'recharts';
import type { CurrencyCode, ParsedWorkbook } from '../types/workbook';
import {
  DEFAULT_SCENARIO,
  SCENARIO_PRESETS,
  computeScenarioProjection,
  type ScenarioAssumptions,
} from '../utils/scenarioEngine';
import { formatCurrency, formatPercent, resolveCurrencyCode } from '../utils/formatting';

interface ScenarioModelingProps {
  workbook: ParsedWorkbook;
  currencyPreference: CurrencyCode;
  onSelectSheet: (sheetName: string) => void;
}

interface SliderControlProps {
  id: string;
  label: string;
  description: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}

function SliderControl({
  id,
  label,
  description,
  value,
  min,
  max,
  step = 1,
  onChange,
}: SliderControlProps) {
  const valueTone =
    value === 0 ? 'text-slate-600' : value > 0 ? 'text-emerald-700' : 'text-rose-700';
  return (
    <div className="py-4 first:pt-0 last:pb-0">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium text-slate-900">
          {label}
        </label>
        <span className={`font-mono tabular-nums text-sm font-semibold ${valueTone}`}>
          {value > 0 ? '+' : ''}
          {value}%
        </span>
      </div>
      <p className="text-xs text-slate-500 mt-0.5 mb-2.5">{description}</p>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1.5 bg-slate-200 rounded-full appearance-none cursor-pointer accent-indigo-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
      />
      <div className="relative h-4 text-[11px] font-mono tabular-nums text-slate-400 mt-1">
        <span className="absolute left-0">{min}%</span>
        <span
          className="absolute -translate-x-1/2"
          style={{ left: `${((0 - min) / (max - min)) * 100}%` }}
        >
          0%
        </span>
        <span className="absolute right-0">+{max}%</span>
      </div>
    </div>
  );
}

export function ScenarioModeling({
  workbook,
  currencyPreference,
  onSelectSheet,
}: ScenarioModelingProps) {
  const [assumptions, setAssumptions] = useState<ScenarioAssumptions>({ ...DEFAULT_SCENARIO });
  const [activePreset, setActivePreset] = useState<string>('base');

  const currency = resolveCurrencyCode(currencyPreference, workbook.detectedCurrency);
  const result = computeScenarioProjection(workbook, assumptions);

  const updateKey = (key: keyof ScenarioAssumptions, value: number) => {
    setActivePreset('custom');
    setAssumptions((prev) => ({ ...prev, [key]: value }));
  };

  const applyPreset = (presetId: string) => {
    const preset = SCENARIO_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePreset(preset.id);
    setAssumptions({ ...preset.assumptions });
  };

  const resetAll = () => applyPreset('base');

  const formatDelta = (delta: number, positiveIsGood = true) => {
    if (delta === 0) return <span className="text-slate-500">No change</span>;
    const isGood = positiveIsGood ? delta > 0 : delta < 0;
    return (
      <span className={isGood ? 'text-emerald-700 font-medium' : 'text-rose-700 font-medium'}>
        {delta > 0 ? '+' : ''}
        {formatCurrency(delta, currency, true)} vs. baseline
      </span>
    );
  };

  return (
    <div className="space-y-8">
      {/* Preset selector bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg" role="group" aria-label="Scenario presets">
          {SCENARIO_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activePreset === preset.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={resetAll}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          Reset to Baseline
        </button>
      </div>

      {/* Projected KPI Strip */}
      <section aria-label="Projected financial impact" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Projected Revenue</p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900">
            {formatCurrency(result.revenue.projected, currency, true)}
          </p>
          <p className="mt-1.5 text-xs tabular-nums">{formatDelta(result.revenue.delta, true)}</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Projected Net Profit</p>
          <p
            className={`mt-2 font-mono tabular-nums text-2xl font-semibold ${
              result.netProfit.projected >= 0 ? 'text-slate-900' : 'text-rose-700'
            }`}
          >
            {formatCurrency(result.netProfit.projected, currency, true)}
          </p>
          <p className="mt-1.5 text-xs tabular-nums">{formatDelta(result.netProfit.delta, true)}</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Projected Net Cash Flow</p>
          <p
            className={`mt-2 font-mono tabular-nums text-2xl font-semibold ${
              result.netCashFlow.projected >= 0 ? 'text-slate-900' : 'text-rose-700'
            }`}
          >
            {formatCurrency(result.netCashFlow.projected, currency, true)}
          </p>
          <p className="mt-1.5 text-xs tabular-nums">{formatDelta(result.netCashFlow.delta, true)}</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Projected Net Margin</p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900">
            {formatPercent(result.netMarginPct.projected)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            Baseline {formatPercent(result.netMarginPct.baseline)} ·{' '}
            <span
              className={
                result.netMarginPct.delta > 0
                  ? 'text-emerald-700 font-medium'
                  : result.netMarginPct.delta < 0
                  ? 'text-rose-700 font-medium'
                  : 'text-slate-500'
              }
            >
              {result.netMarginPct.delta > 0 ? '+' : ''}
              {result.netMarginPct.delta.toFixed(1)} pts
            </span>
          </p>
        </div>
      </section>

      {/* Main Split: Sliders + Comparison Chart */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Scenario Drivers
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-5">
            Drag sliders to stress-test assumptions across every linked worksheet.
          </p>

          <div className="divide-y divide-slate-100">
            <SliderControl
              id="slider-revenue-growth"
              label="Revenue Growth Rate"
              description="Scales top-line sales and volume-linked COGS."
              value={assumptions.revenueGrowthPct}
              min={-30}
              max={60}
              onChange={(v) => updateKey('revenueGrowthPct', v)}
            />
            <SliderControl
              id="slider-opex-change"
              label="Operating Expenses"
              description="Adjusts payroll, marketing, software, and G&A spend."
              value={assumptions.opexChangePct}
              min={-30}
              max={40}
              onChange={(v) => updateKey('opexChangePct', v)}
            />
            <SliderControl
              id="slider-cogs-change"
              label="Unit Cost / COGS Shift"
              description="Models supplier pricing or gross-margin efficiency."
              value={assumptions.cogsChangePct}
              min={-25}
              max={30}
              onChange={(v) => updateKey('cogsChangePct', v)}
            />
            <SliderControl
              id="slider-collection-efficiency"
              label="Cash Collection Efficiency"
              description="Timing impact of receivables & payment terms on cash flow."
              value={assumptions.collectionEfficiencyPct}
              min={-20}
              max={20}
              onChange={(v) => updateKey('collectionEfficiencyPct', v)}
            />
            <SliderControl
              id="slider-capex-change"
              label="CapEx / Investing Spend"
              description="Scales investing cash outflows across periods."
              value={assumptions.capexChangePct}
              min={-40}
              max={40}
              onChange={(v) => updateKey('capexChangePct', v)}
            />
          </div>
        </section>

        <div className="lg:col-span-8 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="mb-6">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Baseline vs. Projected Net Profit &amp; Cash Flow
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Period-by-period projection comparing uploaded baseline actuals against your adjusted scenario
              </p>
            </div>
            <div className="h-[340px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={result.series} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="period" tick={{ fill: '#64748B', fontSize: 12 }} axisLine={{ stroke: '#E2E8F0' }} tickLine={false} />
                  <YAxis
                    tick={{ fill: '#64748B', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) => formatCurrency(v, currency, true)}
                  />
                  <ReferenceLine y={0} stroke="#64748B" />
                  <Tooltip
                    formatter={(value: unknown) => formatCurrency(Number(value), currency, false)}
                    contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 12 }} />
                  <Bar dataKey="baselineNetProfit" name="Baseline Net Profit" fill="#CBD5E1" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="projectedNetProfit" name="Projected Net Profit" fill="#059669" radius={[3, 3, 0, 0]} />
                  <Line type="monotone" dataKey="baselineCashFlow" name="Baseline Cash Flow" stroke="#64748B" strokeWidth={2} strokeDasharray="4 4" dot={false} />
                  <Line type="monotone" dataKey="projectedCashFlow" name="Projected Cash Flow" stroke="#4F46E5" strokeWidth={2.5} dot={{ r: 3 }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="grid sm:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Projected Gross Profit</p>
              <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900">
                {formatCurrency(result.grossProfit.projected, currency, true)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {formatPercent(result.grossMarginPct.projected)} margin
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Projected Operating Expenses</p>
              <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900">
                {formatCurrency(result.opex.projected, currency, true)}
              </p>
              <p className="text-xs mt-0.5 tabular-nums">{formatDelta(result.opex.delta, false)}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Projected Operating Cash Flow</p>
              <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900">
                {formatCurrency(result.operatingCashFlow.projected, currency, true)}
              </p>
              <p className="text-xs mt-0.5 tabular-nums">{formatDelta(result.operatingCashFlow.delta, true)}</p>
            </div>
          </section>
        </div>
      </div>

      {/* Cross-Worksheet Impact Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Projected Impact Across All Worksheets
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Shows how the active assumptions propagate to every tab inside {workbook.fileName}
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                <th className="py-3 px-6">Worksheet</th>
                <th className="py-3 px-4">Key Metric</th>
                <th className="py-3 px-4 text-right">Baseline</th>
                <th className="py-3 px-4 text-right">Projected</th>
                <th className="py-3 px-4 text-right">Delta</th>
                <th className="py-3 px-6">Applied Driver</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {result.sheetImpacts.map((row) => (
                <tr key={row.sheetName} className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3 px-6">
                    <button
                      type="button"
                      onClick={() => onSelectSheet(row.sheetName)}
                      className="font-medium text-slate-900 hover:text-indigo-600 transition-colors cursor-pointer text-left"
                    >
                      {row.sheetName}
                    </button>
                    <div className="text-xs text-slate-500">{row.role}</div>
                  </td>
                  <td className="py-3 px-4 text-slate-600">{row.metricLabel}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                    {row.baseline !== null ? formatCurrency(row.baseline, currency, true) : '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                    {row.projected !== null ? formatCurrency(row.projected, currency, true) : '—'}
                  </td>
                  <td
                    className={`py-3 px-4 text-right font-mono tabular-nums ${
                      row.delta === null || row.delta === 0
                        ? 'text-slate-400'
                        : row.delta > 0
                        ? 'text-emerald-700 font-medium'
                        : 'text-rose-700 font-medium'
                    }`}
                  >
                    {row.delta !== null
                      ? `${row.delta > 0 ? '+' : ''}${formatCurrency(row.delta, currency, true)}${
                          row.deltaPct !== null ? ` (${row.deltaPct > 0 ? '+' : ''}${row.deltaPct.toFixed(1)}%)` : ''
                        }`
                      : '—'}
                  </td>
                  <td className="py-3 px-6 text-xs text-slate-500">{row.driver}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
