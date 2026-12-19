import { ArrowUpRight, AlertTriangle, CheckCircle2, Info, Sparkles } from 'lucide-react';
import type { AIAnalysisResult, CurrencyCode, ParsedWorkbook } from '../types/workbook';
import { formatCurrency, formatNumber, formatPercent, formatRatio, resolveCurrencyCode } from '../utils/formatting';

interface ExecutiveOverviewProps {
  workbook: ParsedWorkbook;
  analysis: AIAnalysisResult;
  currencyPreference: CurrencyCode;
  onSelectSheet: (sheetName: string) => void;
  onNavigateTab: (tab: 'financials' | 'explorer' | 'cross-sheet' | 'chat') => void;
}

export function ExecutiveOverview({
  workbook,
  analysis,
  currencyPreference,
  onSelectSheet,
  onNavigateTab,
}: ExecutiveOverviewProps) {
  const currency = resolveCurrencyCode(currencyPreference, workbook.detectedCurrency);
  const summary = analysis.executiveSummary;

  const healthColor =
    summary.healthRating === 'Strong'
      ? 'text-emerald-700'
      : summary.healthRating === 'Stable'
      ? 'text-indigo-700'
      : summary.healthRating === 'Watch'
      ? 'text-amber-700'
      : 'text-rose-700';

  const formatKpiValue = (kpi: ParsedWorkbook['kpis'][number]) => {
    if (kpi.formattedType === 'currency') return formatCurrency(kpi.value, currency, true);
    if (kpi.formattedType === 'percentage') return formatPercent(kpi.value);
    if (kpi.formattedType === 'ratio') return formatRatio(kpi.value);
    return formatNumber(kpi.value);
  };

  return (
    <div className="space-y-8">
      {/* Fallback notice if Gemini API was unreachable or rate-limited */}
      {analysis.source === 'deterministic-fallback' && analysis.fallbackReason && (
        <div
          role="status"
          className="flex items-start gap-3 px-4 py-3 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900"
        >
          <Info className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <span className="font-medium">Deterministic Analysis Mode:</span>{' '}
            <span>{analysis.fallbackReason}</span>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <section aria-label="Key performance indicators" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {workbook.kpis.slice(0, 4).map((kpi) => {
          const sentimentColor =
            kpi.sentiment === 'positive'
              ? 'text-emerald-700'
              : kpi.sentiment === 'negative'
              ? 'text-rose-700'
              : 'text-slate-600';
          return (
            <button
              key={kpi.label}
              type="button"
              onClick={() => onSelectSheet(kpi.sourceSheet)}
              className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-300 transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">{kpi.label}</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-600 transition-colors" aria-hidden="true" />
              </div>
              <p className="mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900 tracking-tight">
                {formatKpiValue(kpi)}
              </p>
              <div className="mt-2 flex items-center gap-1.5 text-xs">
                {kpi.delta ? (
                  <span className={`font-medium tabular-nums ${sentimentColor}`}>{kpi.delta}</span>
                ) : (
                  <span className="text-slate-500 truncate">{kpi.subtitle}</span>
                )}
              </div>
            </button>
          );
        })}
      </section>

      {/* Executive Brief */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-100 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-3xl">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Sparkles className="w-3.5 h-3.5 text-indigo-600" aria-hidden="true" />
              <span>{analysis.source === 'gemini' ? 'AI Executive Brief' : 'Executive Brief (Rule-Based)'}</span>
              <span aria-hidden="true">·</span>
              <span className={`font-semibold ${healthColor}`}>Financial Health: {summary.healthRating}</span>
            </div>
            <h2 className="font-display text-lg font-semibold text-slate-900 leading-snug">
              {summary.headline}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {summary.financialHealth}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateTab('financials')}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Financial Analysis
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('chat')}
              className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Ask AI Analyst
            </button>
          </div>
        </div>

        <div className="grid md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-100">
          <div className="p-6 space-y-5">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 mb-2.5">
                Key Trends
              </h3>
              <ul className="space-y-2 text-sm text-slate-600 leading-relaxed">
                {summary.trends.map((item, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    <span className="font-mono text-xs text-slate-400 mt-0.5 tabular-nums">0{i + 1}</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-4 border-t border-slate-100">
              <h3 className="font-display text-sm font-semibold text-slate-900 mb-2.5">
                Reconciliation Notes
              </h3>
              <ul className="space-y-2 text-sm text-slate-600 leading-relaxed">
                {summary.reconciliationNotes.map((item, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-indigo-600 mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="p-6 space-y-5">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 mb-2.5">
                Anomalies &amp; Outliers
              </h3>
              <ul className="space-y-2 text-sm text-slate-600 leading-relaxed">
                {summary.anomalies.map((item, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-4 border-t border-slate-100">
              <h3 className="font-display text-sm font-semibold text-slate-900 mb-2.5">
                Recommended Actions
              </h3>
              <ul className="space-y-2 text-sm text-slate-600 leading-relaxed">
                {summary.recommendations.map((item, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    <span className="font-mono text-xs text-emerald-700 font-medium mt-0.5 tabular-nums">
                      {i + 1}.
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Workbook Map */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Workbook Map
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {workbook.sheetCount} worksheets · {formatNumber(workbook.totalRows, 0)} rows · Average data quality {workbook.averageQualityScore}%
            </p>
          </div>
          {workbook.relationships.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigateTab('cross-sheet')}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700 whitespace-nowrap cursor-pointer"
            >
              View {workbook.relationships.length} cross-sheet link{workbook.relationships.length > 1 ? 's' : ''}
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                <th className="py-3 px-6">Worksheet</th>
                <th className="py-3 px-4">Classified Role</th>
                <th className="py-3 px-4 text-right">Rows</th>
                <th className="py-3 px-4 text-right">Columns</th>
                <th className="py-3 px-4">Data Quality</th>
                <th className="py-3 px-6 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {workbook.sheets.map((sheet) => {
                const aiClass = analysis.sheetClassifications.find((c) => c.sheetName === sheet.name);
                const role = aiClass?.role ?? sheet.role;
                const barColor =
                  sheet.dataQualityScore >= 85
                    ? 'bg-emerald-600'
                    : sheet.dataQualityScore >= 60
                    ? 'bg-amber-500'
                    : 'bg-rose-600';
                return (
                  <tr
                    key={sheet.name}
                    className={`hover:bg-slate-50/60 transition-colors ${sheet.isIgnored ? 'opacity-60' : ''}`}
                  >
                    <td className="py-3.5 px-6">
                      <div className={`font-medium text-slate-900 ${sheet.isIgnored ? 'line-through' : ''}`}>
                        {sheet.name}
                      </div>
                      {sheet.isIgnored ? (
                        <div className="text-xs text-slate-500 mt-0.5">Skipped via Map Columns</div>
                      ) : (
                        <div className="flex flex-wrap gap-x-2 text-xs text-slate-500 mt-0.5">
                          {sheet.skippedTitleRows.length > 0 && (
                            <span>Header row {sheet.detectedHeaderRowIndex + 1}</span>
                          )}
                          {(sheet.mergedHeaderRowsCount ?? 1) > 1 && (
                            <span>Flattened {sheet.mergedHeaderRowsCount}-row header</span>
                          )}
                          {sheet.appliedOverride && <span>Custom mapping</span>}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700">
                      {sheet.isIgnored ? 'Skipped / Ignored' : role}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {sheet.isIgnored ? '—' : formatNumber(sheet.rowCount, 0)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {sheet.isIgnored ? '—' : sheet.columnCount}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2.5 min-w-[120px]">
                        <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${barColor}`}
                            style={{ width: `${sheet.dataQualityScore}%` }}
                          />
                        </div>
                        <span className="font-mono tabular-nums text-xs text-slate-600 w-9 text-right">
                          {sheet.dataQualityScore}%
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-6 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectSheet(sheet.name)}
                        className="text-xs font-medium text-indigo-600 hover:text-indigo-800 whitespace-nowrap cursor-pointer"
                      >
                        Explore
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
