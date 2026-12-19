import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from 'recharts';
import type { CurrencyCode, ParsedWorkbook } from '../types/workbook';
import { formatCurrency, formatPercent, formatRatio, resolveCurrencyCode } from '../utils/formatting';

interface FinancialAnalysisProps {
  workbook: ParsedWorkbook;
  currencyPreference: CurrencyCode;
}

const CHART_COLORS = ['#0F172A', '#4F46E5', '#059669', '#D97706', '#E11D48', '#64748B', '#0891B2'];

export function FinancialAnalysis({ workbook, currencyPreference }: FinancialAnalysisProps) {
  const currency = resolveCurrencyCode(currencyPreference, workbook.detectedCurrency);
  const f = workbook.financials;

  if (!f.hasFinancialData) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
        <h2 className="font-display text-lg font-semibold text-slate-900">
          No Standard Financial Statement Columns Detected
        </h2>
        <p className="mt-2 text-sm text-slate-600 max-w-md mx-auto">
          Use the Sheet Explorer tab to inspect custom charts, numeric summaries, and row-level data for each worksheet in this file.
        </p>
      </div>
    );
  }

  const hasMonthlyRevExp = f.monthlySeries.some((p) => p.revenue > 0 || p.expenses > 0);
  const hasBalanceSheet = f.totalAssets !== null || f.totalLiabilities !== null || f.balanceSheetSummary.length > 0;
  const hasVariance = f.varianceByCategory.length > 0;

  return (
    <div className="space-y-8">
      {/* Margin & Efficiency KPI Row */}
      <section aria-label="Profitability and liquidity metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Gross Margin</p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900">
            {formatPercent(f.grossMarginPct)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            Gross Profit: {formatCurrency(f.grossProfit, currency, true)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Operating / Net Margin</p>
          <p
            className={`mt-2 font-mono tabular-nums text-2xl font-semibold ${
              (f.operatingMarginPct ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {formatPercent(f.operatingMarginPct)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            Net Income: {formatCurrency(f.netIncome, currency, true)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Current Ratio</p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900">
            {formatRatio(f.currentRatio)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            Working Capital: {formatCurrency(f.workingCapital, currency, true)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Debt-to-Equity</p>
          <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900">
            {formatRatio(f.debtToEquity)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            Budget Variance:{' '}
            <span className={(f.budgetVariance ?? 0) > 0 ? 'text-emerald-700' : 'text-rose-700'}>
              {formatPercent(f.budgetVariancePct)}
            </span>
          </p>
        </div>
      </section>

      {/* Revenue vs Expense Trend */}
      {hasMonthlyRevExp && (
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-6">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Revenue vs. Operating Expenses &amp; Net Profit
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Aggregated by period from {f.sourceSheets.revenue ?? 'revenue sheet'} and {f.sourceSheets.expenses ?? 'expense sheet'}
              </p>
            </div>
          </div>
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={f.monthlySeries} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="revFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0F172A" stopOpacity={0.14} />
                    <stop offset="95%" stopColor="#0F172A" stopOpacity={0.01} />
                  </linearGradient>
                  <linearGradient id="profitFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="period" tick={{ fill: '#64748B', fontSize: 12 }} axisLine={{ stroke: '#E2E8F0' }} tickLine={false} />
                <YAxis
                  tick={{ fill: '#64748B', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => formatCurrency(v, currency, true)}
                />
                <Tooltip
                  formatter={(value: unknown) => formatCurrency(Number(value), currency, false)}
                  contentStyle={{ borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 12 }}
                />
                <Legend wrapperStyle={{ fontSize: 12, paddingTop: 12 }} />
                <Area type="monotone" dataKey="revenue" name="Revenue" stroke="#0F172A" strokeWidth={2} fill="url(#revFill)" />
                <Area type="monotone" dataKey="expenses" name="Operating Expenses" stroke="#E11D48" strokeWidth={2} fill="transparent" />
                <Area type="monotone" dataKey="netProfit" name="Net Profit" stroke="#059669" strokeWidth={2} fill="url(#profitFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Expense Breakdown & Budget vs Actual */}
      <div className="grid lg:grid-cols-2 gap-6">
        {f.expenseBreakdown.length > 0 && (
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Expense Breakdown by Category
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 mb-5">
              Source: {f.sourceSheets.expenses ?? 'Expense sheet'} · Total {formatCurrency(f.totalExpenses, currency, true)}
            </p>
            <div className="grid sm:grid-cols-12 gap-4 items-center">
              <div className="sm:col-span-6 h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={f.expenseBreakdown.slice(0, 7)}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={2}
                    >
                      {f.expenseBreakdown.slice(0, 7).map((_, idx) => (
                        <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value: unknown) => formatCurrency(Number(value), currency, false)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="sm:col-span-6 divide-y divide-slate-100 text-xs">
                {f.expenseBreakdown.slice(0, 6).map((item, idx) => (
                  <li key={item.name} className="py-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                        aria-hidden="true"
                      />
                      <span className="text-slate-700 truncate">{item.name}</span>
                    </div>
                    <span className="font-mono tabular-nums text-slate-900 shrink-0">
                      {item.sharePct}%
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {hasVariance && (
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Budget vs. Actual Comparison
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 mb-5">
              Source: {f.sourceSheets.budget ?? f.sourceSheets.expenses} · Net variance {formatCurrency(f.budgetVariance, currency, true)}
            </p>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={f.varianceByCategory.slice(0, 6)} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: '#64748B', fontSize: 11 }} axisLine={{ stroke: '#E2E8F0' }} tickLine={false} />
                  <YAxis
                    tick={{ fill: '#64748B', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) => formatCurrency(v, currency, true)}
                  />
                  <Tooltip formatter={(value: unknown) => formatCurrency(Number(value), currency, false)} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="budget" name="Budget" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="value" name="Actual" fill="#4F46E5" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        )}
      </div>

      {/* Cash Flow & Balance Sheet Snapshot */}
      <div className="grid lg:grid-cols-2 gap-6">
        {f.cashFlowBySection.length > 0 && (
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Cash Flow by Activity
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 mb-5">
              Source: {f.sourceSheets.cashFlow} · Net Cash Flow {formatCurrency(f.netCashFlow, currency, true)}
            </p>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={f.cashFlowBySection} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: '#64748B', fontSize: 11 }} axisLine={{ stroke: '#E2E8F0' }} tickLine={false} />
                  <YAxis
                    tick={{ fill: '#64748B', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) => formatCurrency(v, currency, true)}
                  />
                  <ReferenceLine y={0} stroke="#64748B" />
                  <Tooltip formatter={(value: unknown) => formatCurrency(Number(value), currency, false)} />
                  <Bar dataKey="value" name="Net Cash Flow" radius={[4, 4, 0, 0]}>
                    {f.cashFlowBySection.map((entry, idx) => (
                      <Cell key={idx} fill={entry.value >= 0 ? '#059669' : '#E11D48'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        )}

        {hasBalanceSheet && (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-5 border-b border-slate-100">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Balance Sheet Snapshot
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Assets {formatCurrency(f.totalAssets, currency, true)} · Liabilities {formatCurrency(f.totalLiabilities, currency, true)} · Equity {formatCurrency(f.totalEquity, currency, true)}
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-6">Account</th>
                    <th className="py-2.5 px-4">Section</th>
                    <th className="py-2.5 px-6 text-right">Latest Period</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {f.balanceSheetSummary.slice(0, 8).map((row) => (
                    <tr key={row.label} className="hover:bg-slate-50/60">
                      <td className="py-2.5 px-6 text-slate-800">{row.label}</td>
                      <td className="py-2.5 px-4 text-xs text-slate-500">{row.section}</td>
                      <td className="py-2.5 px-6 text-right font-mono tabular-nums text-slate-900">
                        {formatCurrency(row.latest, currency, false)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
