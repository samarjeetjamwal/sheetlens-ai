import { useEffect, useRef, useState } from 'react';
import { X, Download, FileJson, FileSpreadsheet, Printer, Loader2 } from 'lucide-react';
import {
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
  Legend,
} from 'recharts';
import type { AIAnalysisResult, CurrencyCode, ParsedWorkbook } from '../types/workbook';
import {
  buildCsvString,
  formatCurrency,
  formatNumber,
  formatPercent,
  formatRatio,
  resolveCurrencyCode,
} from '../utils/formatting';
import { exportMultiPagePdf } from '../utils/pdfExporter';

interface ExportReportModalProps {
  isOpen: boolean;
  autoExportPdf?: boolean;
  onAutoExportComplete?: () => void;
  onClose: () => void;
  workbook: ParsedWorkbook;
  analysis: AIAnalysisResult;
  currencyPreference: CurrencyCode;
}

const CHART_COLORS = ['#0F172A', '#4F46E5', '#059669', '#D97706', '#E11D48', '#64748B'];

function triggerDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Multi-page executive report preview and jsPDF + html2canvas capture container.
 * Uses explicit hex/rgb colors on report pages so html2canvas never encounters
 * unsupported Tailwind v4 oklch() color syntax during PDF rasterization.
 */
export function ExportReportModal({
  isOpen,
  autoExportPdf = false,
  onAutoExportComplete,
  onClose,
  workbook,
  analysis,
  currencyPreference,
}: ExportReportModalProps) {
  const page1Ref = useRef<HTMLDivElement>(null);
  const page2Ref = useRef<HTMLDivElement>(null);
  const page3Ref = useRef<HTMLDivElement>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const hasTriggeredAutoRef = useRef(false);

  const currency = resolveCurrencyCode(currencyPreference, workbook.detectedCurrency);
  const f = workbook.financials;
  const summary = analysis.executiveSummary;
  const hasMonthlyRevExp = f.monthlySeries.some((p) => p.revenue > 0 || p.expenses > 0);
  const safeBase = workbook.fileName.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_');

  const handleDownloadPdf = async () => {
    const pages = [page1Ref.current, page2Ref.current, page3Ref.current].filter(
      (el): el is HTMLDivElement => el !== null
    );
    if (pages.length === 0 || isExporting) return;
    setIsExporting(true);
    setExportError(null);
    setExportStatus('Preparing multi-page PDF...');

    try {
      await exportMultiPagePdf({
        fileName: workbook.fileName,
        pageElements: pages,
        onProgress: (curr, total) => setExportStatus(`Rendering page ${curr} of ${total}...`),
      });
      setExportStatus('PDF downloaded successfully.');
      setTimeout(() => setExportStatus(null), 3000);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Unable to generate PDF report.'
      );
      setExportStatus(null);
    } finally {
      setIsExporting(false);
    }
  };

  useEffect(() => {
    if (isOpen && autoExportPdf && !hasTriggeredAutoRef.current) {
      hasTriggeredAutoRef.current = true;
      const timer = setTimeout(() => {
        void handleDownloadPdf().finally(() => {
          onAutoExportComplete?.();
        });
      }, 350);
      return () => clearTimeout(timer);
    }
    if (!isOpen) {
      hasTriggeredAutoRef.current = false;
    }
  }, [isOpen, autoExportPdf]);

  if (!isOpen) return null;

  const handleDownloadJson = () => {
    const payload = {
      fileName: workbook.fileName,
      generatedAt: new Date().toISOString(),
      currency,
      kpis: workbook.kpis,
      financials: workbook.financials,
      reconciliationAlerts: workbook.reconciliationAlerts,
      executiveSummary: analysis.executiveSummary,
      sheets: workbook.sheets.map((s) => ({
        name: s.name,
        role: s.role,
        rowCount: s.rowCount,
        columnCount: s.columnCount,
        dataQualityScore: s.dataQualityScore,
      })),
    };
    triggerDownload(
      `${safeBase}_Summary.json`,
      JSON.stringify(payload, null, 2),
      'application/json'
    );
  };

  const handleDownloadCsv = () => {
    const headers = ['Worksheet', 'Classified Role', 'Rows', 'Columns', 'Data Quality %', 'Detected Currency'];
    const rows = workbook.sheets.map((s) => ({
      Worksheet: s.name,
      'Classified Role': s.role,
      Rows: s.rowCount,
      Columns: s.columnCount,
      'Data Quality %': s.dataQualityScore,
      'Detected Currency': s.detectedCurrency ?? currency,
    }));
    triggerDownload(
      `${safeBase}_Workbook_Summary.csv`,
      buildCsvString(headers, rows),
      'text/csv;charset=utf-8;'
    );
  };

  const pageCardStyle: React.CSSProperties = {
    backgroundColor: '#FFFFFF',
    color: '#0F172A',
    border: '1px solid #E2E8F0',
    padding: '32px',
    width: '100%',
    maxWidth: '794px',
    margin: '0 auto',
    fontFamily: '"DM Sans", ui-sans-serif, system-ui, sans-serif',
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 print-only-full"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-report-title"
    >
      <div className="w-full max-w-4xl max-h-[92vh] bg-slate-100 rounded-xl shadow-xl flex flex-col overflow-hidden print-only-full">
        {/* Modal Toolbar */}
        <div className="no-print bg-white border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="export-report-title" className="font-display text-base font-semibold text-slate-900">
              Export Executive Report
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Multi-page PDF preview covering executive summary, financial charts, and worksheet inventory
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isExporting}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              {isExporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {isExporting ? 'Generating PDF...' : 'Download PDF'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              Print
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileJson className="w-3.5 h-3.5" aria-hidden="true" />
              JSON
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
              CSV
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close export modal"
              className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {(exportStatus || exportError) && (
          <div
            className="no-print px-6 py-2.5 text-xs font-medium border-b"
            style={{
              backgroundColor: exportError ? '#FFF1F2' : '#EEF2FF',
              color: exportError ? '#BE123C' : '#3730A3',
              borderColor: exportError ? '#FECDD3' : '#C7D2FE',
            }}
          >
            {exportError ?? exportStatus}
          </div>
        )}

        {/* Scrollable Multi-Page Report Canvas (explicit hex colors for html2canvas) */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* PAGE 1: Executive Summary & KPIs */}
          <div ref={page1Ref} style={pageCardStyle}>
            <div
              style={{
                borderBottom: '2px solid #0F172A',
                paddingBottom: '16px',
                marginBottom: '24px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-end',
              }}
            >
              <div>
                <p style={{ fontSize: '11px', color: '#4F46E5', fontWeight: 600, margin: 0 }}>
                  SheetLens AI · Executive Financial Report
                </p>
                <h1 style={{ fontSize: '24px', fontWeight: 700, color: '#0F172A', margin: '6px 0 4px 0' }}>
                  {workbook.fileName}
                </h1>
                <p style={{ fontSize: '12px', color: '#64748B', margin: 0 }}>
                  Generated {new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })} · Currency: {currency} · {workbook.sheetCount} Worksheets · {formatNumber(workbook.totalRows, 0)} Rows
                </p>
              </div>
              <div style={{ textAlign: 'right' }}>
                <p style={{ fontSize: '11px', color: '#64748B', margin: 0 }}>Financial Health</p>
                <p
                  style={{
                    fontSize: '16px',
                    fontWeight: 700,
                    margin: '2px 0 0 0',
                    color:
                      summary.healthRating === 'Strong'
                        ? '#059669'
                        : summary.healthRating === 'Critical'
                        ? '#E11D48'
                        : '#4F46E5',
                  }}
                >
                  {summary.healthRating}
                </p>
              </div>
            </div>

            {/* KPI Grid */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                gap: '12px',
                marginBottom: '24px',
              }}
            >
              {workbook.kpis.slice(0, 4).map((kpi) => (
                <div
                  key={kpi.label}
                  style={{
                    border: '1px solid #E2E8F0',
                    borderRadius: '8px',
                    padding: '14px',
                    backgroundColor: '#F8FAFC',
                  }}
                >
                  <p style={{ fontSize: '11px', color: '#64748B', margin: 0 }}>{kpi.label}</p>
                  <p
                    style={{
                      fontSize: '20px',
                      fontWeight: 700,
                      color: '#0F172A',
                      margin: '6px 0 2px 0',
                      fontFamily: '"IBM Plex Mono", monospace',
                    }}
                  >
                    {kpi.formattedType === 'currency'
                      ? formatCurrency(kpi.value, currency, true)
                      : kpi.formattedType === 'percentage'
                      ? formatPercent(kpi.value)
                      : kpi.formattedType === 'ratio'
                      ? formatRatio(kpi.value)
                      : formatNumber(kpi.value)}
                  </p>
                  <p style={{ fontSize: '10px', color: '#64748B', margin: 0 }}>
                    {kpi.delta ?? kpi.sourceSheet}
                  </p>
                </div>
              ))}
            </div>

            {/* Executive Brief */}
            <div style={{ marginBottom: '20px' }}>
              <h2 style={{ fontSize: '15px', fontWeight: 700, color: '#0F172A', margin: '0 0 8px 0' }}>
                Executive Summary
              </h2>
              <p style={{ fontSize: '13px', fontWeight: 600, color: '#0F172A', margin: '0 0 6px 0', lineHeight: 1.5 }}>
                {summary.headline}
              </p>
              <p style={{ fontSize: '12px', color: '#475569', margin: 0, lineHeight: 1.6 }}>
                {summary.financialHealth}
              </p>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
              <div style={{ borderTop: '1px solid #E2E8F0', paddingTop: '14px' }}>
                <h3 style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A', margin: '0 0 8px 0' }}>
                  Key Performance Trends
                </h3>
                <ul style={{ margin: 0, paddingLeft: '16px', fontSize: '11.5px', color: '#334155', lineHeight: 1.6 }}>
                  {summary.trends.map((t, i) => (
                    <li key={i} style={{ marginBottom: '6px' }}>{t}</li>
                  ))}
                </ul>
              </div>
              <div style={{ borderTop: '1px solid #E2E8F0', paddingTop: '14px' }}>
                <h3 style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A', margin: '0 0 8px 0' }}>
                  Anomalies &amp; Risk Signals
                </h3>
                <ul style={{ margin: 0, paddingLeft: '16px', fontSize: '11.5px', color: '#334155', lineHeight: 1.6 }}>
                  {summary.anomalies.map((t, i) => (
                    <li key={i} style={{ marginBottom: '6px' }}>{t}</li>
                  ))}
                </ul>
              </div>
              <div style={{ borderTop: '1px solid #E2E8F0', paddingTop: '14px' }}>
                <h3 style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A', margin: '0 0 8px 0' }}>
                  Reconciliation Notes
                </h3>
                <ul style={{ margin: 0, paddingLeft: '16px', fontSize: '11.5px', color: '#334155', lineHeight: 1.6 }}>
                  {summary.reconciliationNotes.map((t, i) => (
                    <li key={i} style={{ marginBottom: '6px' }}>{t}</li>
                  ))}
                </ul>
              </div>
              <div style={{ borderTop: '1px solid #E2E8F0', paddingTop: '14px' }}>
                <h3 style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A', margin: '0 0 8px 0' }}>
                  Strategic Recommendations
                </h3>
                <ul style={{ margin: 0, paddingLeft: '16px', fontSize: '11.5px', color: '#334155', lineHeight: 1.6 }}>
                  {summary.recommendations.map((t, i) => (
                    <li key={i} style={{ marginBottom: '6px' }}>{t}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* PAGE 2: Financial Analysis Charts */}
          <div ref={page2Ref} style={pageCardStyle}>
            <div style={{ borderBottom: '1px solid #E2E8F0', paddingBottom: '12px', marginBottom: '20px' }}>
              <p style={{ fontSize: '11px', color: '#4F46E5', fontWeight: 600, margin: 0 }}>
                Financial Analysis &amp; Key Charts
              </p>
              <h2 style={{ fontSize: '20px', fontWeight: 700, color: '#0F172A', margin: '4px 0 0 0' }}>
                Profitability, Expense Mix &amp; Budget Performance
              </h2>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '12px', marginBottom: '24px' }}>
              {[
                { label: 'Gross Margin', val: formatPercent(f.grossMarginPct), sub: formatCurrency(f.grossProfit, currency, true) },
                { label: 'Operating Margin', val: formatPercent(f.operatingMarginPct), sub: formatCurrency(f.operatingIncome, currency, true) },
                { label: 'Current Ratio', val: formatRatio(f.currentRatio), sub: `WC: ${formatCurrency(f.workingCapital, currency, true)}` },
                { label: 'Debt-to-Equity', val: formatRatio(f.debtToEquity), sub: `Cash Flow: ${formatCurrency(f.netCashFlow, currency, true)}` },
              ].map((item) => (
                <div key={item.label} style={{ border: '1px solid #E2E8F0', borderRadius: '8px', padding: '12px', backgroundColor: '#F8FAFC' }}>
                  <p style={{ fontSize: '11px', color: '#64748B', margin: 0 }}>{item.label}</p>
                  <p style={{ fontSize: '18px', fontWeight: 700, color: '#0F172A', margin: '4px 0 2px 0', fontFamily: '"IBM Plex Mono", monospace' }}>
                    {item.val}
                  </p>
                  <p style={{ fontSize: '10px', color: '#64748B', margin: 0 }}>{item.sub}</p>
                </div>
              ))}
            </div>

            {hasMonthlyRevExp && (
              <div style={{ marginBottom: '24px', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '16px' }}>
                <h3 style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A', margin: '0 0 12px 0' }}>
                  Revenue vs. Operating Expenses &amp; Net Profit
                </h3>
                <AreaChart width={690} height={240} data={f.monthlySeries} margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="period" tick={{ fill: '#475569', fontSize: 10 }} />
                  <YAxis tick={{ fill: '#475569', fontSize: 10 }} tickFormatter={(v: number) => formatCurrency(v, currency, true)} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area type="monotone" dataKey="revenue" name="Revenue" stroke="#0F172A" strokeWidth={2} fill="#E2E8F0" isAnimationActive={false} />
                  <Area type="monotone" dataKey="expenses" name="Expenses" stroke="#E11D48" strokeWidth={2} fill="transparent" isAnimationActive={false} />
                  <Area type="monotone" dataKey="netProfit" name="Net Profit" stroke="#059669" strokeWidth={2} fill="#D1FAE5" isAnimationActive={false} />
                </AreaChart>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              {f.expenseBreakdown.length > 0 && (
                <div style={{ border: '1px solid #E2E8F0', borderRadius: '8px', padding: '16px' }}>
                  <h3 style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A', margin: '0 0 8px 0' }}>
                    Expense Mix by Category
                  </h3>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <PieChart width={150} height={150}>
                      <Pie
                        data={f.expenseBreakdown.slice(0, 6)}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={38}
                        outerRadius={64}
                        isAnimationActive={false}
                      >
                        {f.expenseBreakdown.slice(0, 6).map((_, idx) => (
                          <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                    </PieChart>
                    <div style={{ fontSize: '10.5px', color: '#334155', flex: 1 }}>
                      {f.expenseBreakdown.slice(0, 5).map((item, idx) => (
                        <div key={item.name} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '5px' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                            <span style={{ width: '8px', height: '8px', backgroundColor: CHART_COLORS[idx % CHART_COLORS.length], display: 'inline-block', borderRadius: '2px' }} />
                            {item.name}
                          </span>
                          <span style={{ fontFamily: '"IBM Plex Mono", monospace', fontWeight: 600 }}>{item.sharePct}%</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {f.varianceByCategory.length > 0 && (
                <div style={{ border: '1px solid #E2E8F0', borderRadius: '8px', padding: '16px' }}>
                  <h3 style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A', margin: '0 0 8px 0' }}>
                    Budget vs. Actual
                  </h3>
                  <BarChart width={310} height={160} data={f.varianceByCategory.slice(0, 5)} margin={{ top: 4, right: 6, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="name" tick={{ fill: '#475569', fontSize: 9 }} />
                    <YAxis tick={{ fill: '#475569', fontSize: 9 }} tickFormatter={(v: number) => formatCurrency(v, currency, true)} />
                    <Bar dataKey="budget" name="Budget" fill="#94A3B8" isAnimationActive={false} />
                    <Bar dataKey="value" name="Actual" fill="#4F46E5" isAnimationActive={false} />
                  </BarChart>
                </div>
              )}
            </div>
          </div>

          {/* PAGE 3: Worksheet Inventory & Reconciliation */}
          <div ref={page3Ref} style={pageCardStyle}>
            <div style={{ borderBottom: '1px solid #E2E8F0', paddingBottom: '12px', marginBottom: '20px' }}>
              <p style={{ fontSize: '11px', color: '#4F46E5', fontWeight: 600, margin: 0 }}>
                Data Audit &amp; Cross-Sheet Reconciliation
              </p>
              <h2 style={{ fontSize: '20px', fontWeight: 700, color: '#0F172A', margin: '4px 0 0 0' }}>
                Worksheet Inventory &amp; Variance Summary
              </h2>
            </div>

            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11.5px', marginBottom: '24px' }}>
              <thead>
                <tr style={{ backgroundColor: '#F8FAFC', borderBottom: '1px solid #CBD5E1', textAlign: 'left', color: '#475569' }}>
                  <th style={{ padding: '8px 10px' }}>Worksheet</th>
                  <th style={{ padding: '8px 10px' }}>Classified Role</th>
                  <th style={{ padding: '8px 10px', textAlign: 'right' }}>Rows</th>
                  <th style={{ padding: '8px 10px', textAlign: 'right' }}>Cols</th>
                  <th style={{ padding: '8px 10px', textAlign: 'right' }}>Quality Score</th>
                </tr>
              </thead>
              <tbody>
                {workbook.sheets.map((s) => (
                  <tr key={s.name} style={{ borderBottom: '1px solid #E2E8F0' }}>
                    <td style={{ padding: '8px 10px', fontWeight: 600, color: '#0F172A' }}>{s.name}</td>
                    <td style={{ padding: '8px 10px', color: '#334155' }}>{s.role}</td>
                    <td style={{ padding: '8px 10px', textAlign: 'right', fontFamily: '"IBM Plex Mono", monospace' }}>{formatNumber(s.rowCount, 0)}</td>
                    <td style={{ padding: '8px 10px', textAlign: 'right', fontFamily: '"IBM Plex Mono", monospace' }}>{s.columnCount}</td>
                    <td style={{ padding: '8px 10px', textAlign: 'right', fontFamily: '"IBM Plex Mono", monospace', color: s.dataQualityScore >= 85 ? '#059669' : '#B45309' }}>
                      {s.dataQualityScore}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <h3 style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A', margin: '0 0 10px 0' }}>
              Cross-Sheet Reconciliation Checks
            </h3>
            {workbook.reconciliationAlerts.length === 0 ? (
              <p style={{ fontSize: '12px', color: '#059669', backgroundColor: '#ECFDF5', padding: '12px', borderRadius: '6px', margin: 0 }}>
                All comparable totals across worksheets reconciled with zero material variance.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {workbook.reconciliationAlerts.map((alert) => (
                  <div
                    key={alert.id}
                    style={{
                      border: '1px solid #FECDD3',
                      backgroundColor: '#FFF1F2',
                      borderRadius: '6px',
                      padding: '12px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 600, color: '#9F1239' }}>
                      <span>{alert.title}</span>
                      <span style={{ fontFamily: '"IBM Plex Mono", monospace' }}>
                        Δ {formatCurrency(alert.difference, currency, false)} ({alert.differencePct.toFixed(2)}%)
                      </span>
                    </div>
                    <p style={{ fontSize: '11px', color: '#475569', margin: '4px 0 0 0' }}>
                      {alert.sheetA}: {formatCurrency(alert.valueA, currency, false)} vs. {alert.sheetB}: {formatCurrency(alert.valueB, currency, false)} — {alert.note}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
