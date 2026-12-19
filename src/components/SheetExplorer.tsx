import { useMemo, useState } from 'react';
import {
  Search,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  AlertCircle,
  FileText,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import type {
  CellValue,
  ColumnStats,
  CurrencyCode,
  ParsedSheet,
  ParsedWorkbook,
} from '../types/workbook';
import {
  buildCsvString,
  formatCurrency,
  formatNumber,
  formatPercent,
  resolveCurrencyCode,
} from '../utils/formatting';

interface SheetExplorerProps {
  workbook: ParsedWorkbook;
  activeSheetName: string;
  onSelectSheet: (name: string) => void;
  currencyPreference: CurrencyCode;
  onOpenMapColumns?: () => void;
}

const PAGE_SIZE = 50;
const COLORS = ['#0F172A', '#4F46E5', '#059669', '#D97706', '#E11D48', '#64748B', '#0891B2'];

function triggerCsvDownload(fileName: string, csv: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function SheetAutoCharts({
  sheet,
  currency,
}: {
  sheet: ParsedSheet;
  currency: 'USD' | 'INR' | 'EUR';
}) {
  const dateCol = sheet.columns.find((c) => c.type === 'date');
  const categoryCol = sheet.columns.find((c) => c.type === 'category');
  const primaryNumCol =
    sheet.columns.find((c) => c.type === 'currency' && c.sum !== null) ??
    sheet.columns.find((c) => c.type === 'number' && c.sum !== null);

  const timeSeriesData = useMemo(() => {
    if (!dateCol || !primaryNumCol) return [];
    const map = new Map<string, number>();
    for (const row of sheet.rows) {
      const key = String(row[dateCol.name] ?? '').trim();
      if (!key) continue;
      const val = typeof row[primaryNumCol.name] === 'number' ? (row[primaryNumCol.name] as number) : 0;
      map.set(key, (map.get(key) ?? 0) + val);
    }
    return Array.from(map.entries())
      .map(([period, value]) => ({ period, value: Number(value.toFixed(2)) }))
      .slice(0, 36);
  }, [sheet, dateCol, primaryNumCol]);

  const categoryData = useMemo(() => {
    if (!categoryCol || !primaryNumCol) return [];
    const map = new Map<string, number>();
    for (const row of sheet.rows) {
      const key = String(row[categoryCol.name] ?? 'Unspecified').trim() || 'Unspecified';
      const val = typeof row[primaryNumCol.name] === 'number' ? (row[primaryNumCol.name] as number) : 0;
      map.set(key, (map.get(key) ?? 0) + val);
    }
    return Array.from(map.entries())
      .map(([name, value]) => ({ name, value: Number(value.toFixed(2)) }))
      .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
      .slice(0, 8);
  }, [sheet, categoryCol, primaryNumCol]);

  if (!primaryNumCol || (timeSeriesData.length < 2 && categoryData.length === 0)) {
    return null;
  }

  const fmt = (v: number) =>
    primaryNumCol.type === 'currency' ? formatCurrency(v, currency, true) : formatNumber(v, 1);

  return (
    <div className="grid lg:grid-cols-2 gap-6">
      {timeSeriesData.length >= 2 && (
        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            {primaryNumCol.name} Over Time
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">Grouped by {dateCol?.name}</p>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={timeSeriesData} margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="period" tick={{ fill: '#64748B', fontSize: 11 }} tickLine={false} axisLine={{ stroke: '#E2E8F0' }} />
                <YAxis tick={{ fill: '#64748B', fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={fmt} />
                <Tooltip formatter={(v: unknown) => fmt(Number(v))} />
                <Line type="monotone" dataKey="value" name={primaryNumCol.name} stroke="#4F46E5" strokeWidth={2} dot={{ r: 2.5 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {categoryData.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            {primaryNumCol.name} by {categoryCol?.name}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">Top {categoryData.length} segments</p>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {categoryData.length <= 5 && categoryData.every((d) => d.value >= 0) ? (
                <PieChart>
                  <Pie
                    data={categoryData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={78}
                    paddingAngle={2}
                  >
                    {categoryData.map((_, idx) => (
                      <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v: unknown) => fmt(Number(v))} />
                </PieChart>
              ) : (
                <BarChart data={categoryData} margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: '#64748B', fontSize: 11 }} tickLine={false} axisLine={{ stroke: '#E2E8F0' }} />
                  <YAxis tick={{ fill: '#64748B', fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={fmt} />
                  <Tooltip formatter={(v: unknown) => fmt(Number(v))} />
                  <Bar dataKey="value" name={primaryNumCol.name} fill="#0F172A" radius={[4, 4, 0, 0]} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </section>
      )}
    </div>
  );
}

export function SheetExplorer({
  workbook,
  activeSheetName,
  onSelectSheet,
  currencyPreference,
  onOpenMapColumns,
}: SheetExplorerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  const currency = resolveCurrencyCode(currencyPreference, workbook.detectedCurrency);
  const sheet =
    workbook.sheets.find((s) => s.name === activeSheetName) ?? workbook.sheets[0];

  const handleSheetChange = (name: string) => {
    onSelectSheet(name);
    setSearchQuery('');
    setSortCol(null);
    setSortDir('asc');
    setPage(1);
  };

  const handleSort = (colName: string) => {
    if (sortCol === colName) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortCol(colName);
      setSortDir('asc');
    }
    setPage(1);
  };

  const filteredAndSortedRows = useMemo(() => {
    if (!sheet || sheet.isEmpty || sheet.isTextOnly) return [];
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? sheet.rows.filter((row) =>
          sheet.headers.some((h) => String(row[h] ?? '').toLowerCase().includes(q))
        )
      : sheet.rows;

    if (!sortCol) return filtered;
    return [...filtered].sort((a, b) => {
      const av = a[sortCol];
      const bv = b[sortCol];
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortDir === 'asc' ? av - bv : bv - av;
      }
      const comp = String(av).localeCompare(String(bv), undefined, { numeric: true });
      return sortDir === 'asc' ? comp : -comp;
    });
  }, [sheet, searchQuery, sortCol, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSortedRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filteredAndSortedRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const formatCell = (val: CellValue, col: ColumnStats) => {
    if (val === null || val === undefined || val === '') return '—';
    if (typeof val === 'number') {
      if (col.type === 'currency') return formatCurrency(val, currency, false);
      if (col.type === 'percentage') return formatPercent(val);
      return formatNumber(val);
    }
    return String(val);
  };

  const isOutlierCell = (val: CellValue, col: ColumnStats) => {
    if (typeof val !== 'number' || !col.outlierBounds) return false;
    return val < col.outlierBounds.lower || val > col.outlierBounds.upper;
  };

  const handleDownloadCsv = () => {
    if (!sheet) return;
    const csv = buildCsvString(sheet.headers, filteredAndSortedRows);
    const safeName = sheet.name.replace(/[^a-zA-Z0-9_-]+/g, '_');
    triggerCsvDownload(`${safeName}.csv`, csv);
  };

  if (!sheet) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
        <FileText className="w-8 h-8 text-slate-300 mx-auto mb-3" aria-hidden="true" />
        <h3 className="font-display text-base font-semibold text-slate-900">No Worksheet Selected</h3>
        <p className="mt-1 text-sm text-slate-500">
          Upload a workbook with at least one readable worksheet to explore rows and columns.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Dynamic Sheet Tabs */}
      <div
        role="tablist"
        aria-label="Workbook worksheets"
        className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-slate-200"
      >
        {workbook.sheets.map((s) => {
          const isActive = s.name === sheet.name;
          return (
            <button
              key={s.name}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleSheetChange(s.name)}
              className={`px-3.5 py-2 text-xs font-medium rounded-t-lg border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'border-indigo-600 text-indigo-700 bg-white'
                  : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
              }`}
            >
              <span className={s.isIgnored ? 'line-through opacity-55' : ''}>{s.name}</span>
              <span className="ml-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                {s.isIgnored ? 'skip' : s.rowCount}
              </span>
            </button>
          );
        })}
      </div>

      {/* Sheet Summary Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">{sheet.name}</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {sheet.role} · {formatNumber(sheet.rowCount, 0)} rows · {sheet.columnCount} columns · Quality score {sheet.dataQualityScore}%
          </p>
        </div>

        {!sheet.isIgnored && !sheet.isEmpty && !sheet.isTextOnly && (
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Download Sheet CSV
          </button>
        )}
      </div>

      {/* Quality Notices */}
      {sheet.qualityIssues.length > 0 && (
        <div className="flex items-start gap-2.5 px-4 py-3 rounded-lg bg-slate-100/80 border border-slate-200 text-xs text-slate-700">
          <AlertCircle className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-0.5">
            {sheet.qualityIssues.map((issue, idx) => (
              <p key={idx}>{issue}</p>
            ))}
          </div>
        </div>
      )}

      {/* Ignored, Empty, or Text-Only Sheet States */}
      {sheet.isIgnored ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <FileText className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">Worksheet Skipped</h3>
            <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
              This worksheet is excluded from KPIs, charts, and cross-sheet summaries via your column mapping configuration.
            </p>
          </div>
          {onOpenMapColumns && (
            <button
              type="button"
              onClick={onOpenMapColumns}
              className="px-4 py-2 text-xs font-medium text-slate-900 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer"
            >
              Manage in Map Columns
            </button>
          )}
        </div>
      ) : sheet.isEmpty ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <FileText className="w-8 h-8 text-slate-300 mx-auto mb-3" aria-hidden="true" />
          <h3 className="font-display text-base font-semibold text-slate-900">Empty Worksheet</h3>
          <p className="mt-1 text-sm text-slate-500">
            This tab contains no rows or cell values. Select another worksheet tab above.
          </p>
        </div>
      ) : sheet.isTextOnly ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Text Notes &amp; Commentary
          </h3>
          <ul className="divide-y divide-slate-100 text-sm text-slate-700 leading-relaxed">
            {sheet.textNotes.map((note, idx) => (
              <li key={idx} className="py-2.5">
                {note}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <>
          <SheetAutoCharts sheet={sheet} currency={currency} />

          {/* Data Table Card */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                <label htmlFor="sheet-search" className="sr-only">
                  Search rows in {sheet.name}
                </label>
                <input
                  id="sheet-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder={`Search ${sheet.name}...`}
                  className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:bg-white transition-colors"
                />
              </div>

              <p className="text-xs text-slate-500 tabular-nums">
                Showing {pageRows.length} of {filteredAndSortedRows.length} rows
                {searchQuery ? ' (filtered)' : ''}
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                    {sheet.columns.map((col) => {
                      const isNumeric = col.type === 'currency' || col.type === 'number' || col.type === 'percentage';
                      return (
                        <th
                          key={col.name}
                          className={`py-2.5 px-4 whitespace-nowrap ${isNumeric ? 'text-right' : 'text-left'}`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSort(col.name)}
                            className={`inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer ${
                              isNumeric ? 'flex-row-reverse' : ''
                            }`}
                          >
                            <span>{col.name}</span>
                            <ArrowUpDown
                              className={`w-3 h-3 ${
                                sortCol === col.name ? 'text-indigo-600' : 'text-slate-400'
                              }`}
                              aria-hidden="true"
                            />
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pageRows.map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-slate-50/70 transition-colors">
                      {sheet.columns.map((col) => {
                        const val = row[col.name];
                        const isNumeric =
                          col.type === 'currency' || col.type === 'number' || col.type === 'percentage';
                        const isNeg = typeof val === 'number' && val < 0;
                        const isOutlier = isOutlierCell(val, col);
                        return (
                          <td
                            key={col.name}
                            title={isOutlier ? 'Statistical outlier (IQR bounds)' : undefined}
                            className={`py-2.5 px-4 whitespace-nowrap ${
                              isNumeric ? 'text-right font-mono tabular-nums' : 'text-left text-slate-700'
                            } ${
                              isNeg
                                ? 'text-rose-700'
                                : isOutlier
                                ? 'bg-amber-50/80 text-amber-900 font-medium'
                                : isNumeric
                                ? 'text-slate-900'
                                : ''
                            }`}
                          >
                            {formatCell(val, col)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  {pageRows.length === 0 && (
                    <tr>
                      <td
                        colSpan={sheet.columns.length}
                        className="py-10 text-center text-sm text-slate-500"
                      >
                        No rows match your search filter.
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900">
                    {sheet.columns.map((col, idx) => {
                      const isNumeric = col.type === 'currency' || col.type === 'number';
                      if (idx === 0 && !isNumeric) {
                        return (
                          <td key={col.name} className="py-3 px-4 whitespace-nowrap">
                            Column Totals
                          </td>
                        );
                      }
                      if (isNumeric && col.sum !== null) {
                        return (
                          <td key={col.name} className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                            {col.type === 'currency'
                              ? formatCurrency(col.sum, currency, false)
                              : formatNumber(col.sum)}
                          </td>
                        );
                      }
                      if (col.type === 'percentage' && col.avg !== null) {
                        return (
                          <td key={col.name} className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap text-slate-600">
                            avg {formatPercent(col.avg)}
                          </td>
                        );
                      }
                      return <td key={col.name} className="py-3 px-4" />;
                    })}
                  </tr>
                </tfoot>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                <span className="tabular-nums">
                  Page {safePage} of {totalPages}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    aria-label="Previous page"
                    className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    aria-label="Next page"
                    className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
