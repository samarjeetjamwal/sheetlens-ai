import { AlertTriangle, CheckCircle2, Link2 } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import type { CurrencyCode, ParsedWorkbook } from '../types/workbook';
import { formatCurrency, formatNumber, resolveCurrencyCode } from '../utils/formatting';

interface CrossSheetInsightsProps {
  workbook: ParsedWorkbook;
  currencyPreference: CurrencyCode;
  onSelectSheet: (name: string) => void;
}

export function CrossSheetInsights({
  workbook,
  currencyPreference,
  onSelectSheet,
}: CrossSheetInsightsProps) {
  const currency = resolveCurrencyCode(currencyPreference, workbook.detectedCurrency);
  const dataSheets = workbook.sheets.filter((s) => !s.isEmpty && !s.isTextOnly);

  // Build matrix lookup for pairs
  const getSharedCols = (aName: string, bName: string): string[] => {
    if (aName === bName) return [];
    const rel = workbook.relationships.find(
      (r) =>
        (r.sheetA === aName && r.sheetB === bName) ||
        (r.sheetA === bName && r.sheetB === aName)
    );
    return rel?.sharedColumns ?? [];
  };

  // Side-by-side numeric totals comparison across sheets
  const comparisonData = dataSheets
    .map((s) => {
      const currencyCol = s.columns.find((c) => c.type === 'currency' && c.sum !== null);
      const numCol = currencyCol ?? s.columns.find((c) => c.type === 'number' && c.sum !== null);
      return {
        sheet: s.name,
        metric: numCol?.name ?? 'N/A',
        total: numCol?.sum ? Math.abs(numCol.sum) : 0,
        rowCount: s.rowCount,
        quality: s.dataQualityScore,
      };
    })
    .filter((d) => d.total > 0);

  return (
    <div className="space-y-8">
      {/* Reconciliation & Discrepancy Alerts */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Reconciliation &amp; Discrepancy Alerts
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Automated checks comparing matching financial totals across worksheets
          </p>
        </div>

        {workbook.reconciliationAlerts.length === 0 ? (
          <div className="p-8 flex items-center gap-3 text-sm text-emerald-800 bg-emerald-50/40">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>
              No material discrepancies were detected across comparable sheet totals.
            </span>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {workbook.reconciliationAlerts.map((alert) => {
              const severityText =
                alert.severity === 'critical'
                  ? 'text-rose-700'
                  : alert.severity === 'warning'
                  ? 'text-amber-700'
                  : 'text-indigo-700';
              return (
                <div key={alert.id} className="p-6 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle
                        className={`w-4 h-4 mt-0.5 shrink-0 ${severityText}`}
                        aria-hidden="true"
                      />
                      <div>
                        <h3 className="font-display text-sm font-semibold text-slate-900">
                          {alert.title}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          <span className={`font-medium capitalize ${severityText}`}>
                            {alert.severity}
                          </span>{' '}
                          · {alert.sheetA} vs. {alert.sheetB}
                        </p>
                      </div>
                    </div>
                    <span className={`font-mono tabular-nums text-sm font-semibold ${severityText}`}>
                      Δ {alert.difference > 0 ? '+' : ''}
                      {formatCurrency(alert.difference, currency, false)} ({alert.differencePct.toFixed(2)}%)
                    </span>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4 bg-slate-50 rounded-lg p-3.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">
                        {alert.sheetA} ({alert.metricA})
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatCurrency(alert.valueA, currency, false)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">
                        {alert.sheetB} ({alert.metricB})
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatCurrency(alert.valueB, currency, false)}
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{alert.note}</p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Relationship Matrix */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Cross-Sheet Relationship Matrix
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Shared columns linking worksheets (Date, Month, Department, Account, Category, SKU, ID)
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-600">
                <th className="py-3 px-4 text-left font-medium">Worksheet</th>
                {dataSheets.map((colSheet) => (
                  <th key={colSheet.name} className="py-3 px-3 text-center font-medium whitespace-nowrap">
                    {colSheet.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {dataSheets.map((rowSheet) => (
                <tr key={rowSheet.name}>
                  <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onSelectSheet(rowSheet.name)}
                      className="hover:text-indigo-600 cursor-pointer"
                    >
                      {rowSheet.name}
                    </button>
                  </td>
                  {dataSheets.map((colSheet) => {
                    if (rowSheet.name === colSheet.name) {
                      return (
                        <td key={colSheet.name} className="py-3 px-3 text-center bg-slate-50 text-slate-400">
                          —
                        </td>
                      );
                    }
                    const shared = getSharedCols(rowSheet.name, colSheet.name);
                    return (
                      <td
                        key={colSheet.name}
                        className={`py-3 px-3 text-center ${
                          shared.length > 0 ? 'bg-indigo-50/60 text-indigo-800' : 'text-slate-300'
                        }`}
                        title={shared.length > 0 ? `Shared: ${shared.join(', ')}` : 'No shared key detected'}
                      >
                        {shared.length > 0 ? (
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums font-medium">
                            <Link2 className="w-3 h-3" aria-hidden="true" />
                            {shared.length}
                          </span>
                        ) : (
                          '·'
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Side-by-Side Comparison Chart & Detected Links */}
      <div className="grid lg:grid-cols-2 gap-6">
        {comparisonData.length > 0 && (
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Primary Total Scale by Worksheet
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 mb-5">
              Absolute sum of the primary numeric/currency column per sheet
            </p>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={comparisonData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="sheet" tick={{ fill: '#64748B', fontSize: 11 }} tickLine={false} axisLine={{ stroke: '#E2E8F0' }} />
                  <YAxis
                    tick={{ fill: '#64748B', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v: number) => formatCurrency(v, currency, true)}
                  />
                  <Tooltip formatter={(value: unknown) => formatCurrency(Number(value), currency, false)} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="total" name="Primary Column Total" fill="#0F172A" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        )}

        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Detected Cross-Sheet Relationships
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            {workbook.relationships.length} structural join path{workbook.relationships.length !== 1 ? 's' : ''} found
          </p>
          {workbook.relationships.length === 0 ? (
            <p className="text-sm text-slate-500">
              No overlapping key columns were detected across worksheets.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {workbook.relationships.map((rel) => (
                <li key={rel.id} className="py-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-900">
                      {rel.sheetA} ↔ {rel.sheetB}
                    </span>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {formatNumber(rel.overlapSampleCount, 0)} matches
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">{rel.description}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
