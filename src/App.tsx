import { useState } from 'react';
import {
  FileSpreadsheet,
  LayoutDashboard,
  TrendingUp,
  SlidersHorizontal,
  Table2,
  GitCompareArrows,
  MessageSquare,
  Download,
  FileDown,
  Upload,
  Columns3,
  Menu,
  X,
} from 'lucide-react';
import {
  AIAnalysisResponseSchema,
  type AIAnalysisResult,
  type AnalysisStage,
  type ChatMessage,
  type CurrencyCode,
  type NavTab,
  type ParsedWorkbook,
  type WorkbookMappingConfig,
} from './types/workbook';
import {
  buildCompactPayload,
  buildDeterministicFallbackAnalysis,
  parseWorkbookBuffer,
  reparseWorkbookWithMappings,
} from './utils/workbookParser';
import {
  clearWorkbookMapping,
  loadWorkbookMapping,
  saveWorkbookMapping,
} from './utils/mappingStorage';
import { generateSampleFinancialWorkbook } from './utils/sampleWorkbook';
import { UploadStudio } from './components/UploadStudio';
import { AnalysisLoader } from './components/AnalysisLoader';
import { ExecutiveOverview } from './components/ExecutiveOverview';
import { FinancialAnalysis } from './components/FinancialAnalysis';
import { ScenarioModeling } from './components/ScenarioModeling';
import { SheetExplorer } from './components/SheetExplorer';
import { CrossSheetInsights } from './components/CrossSheetInsights';
import { AnalystChat } from './components/AnalystChat';
import { ExportReportModal } from './components/ExportReportModal';
import { ColumnMappingModal } from './components/ColumnMappingModal';

const NAV_ITEMS: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Executive Overview', icon: LayoutDashboard },
  { id: 'financials', label: 'Financial Analysis', icon: TrendingUp },
  { id: 'scenarios', label: 'Scenario Modeling', icon: SlidersHorizontal },
  { id: 'explorer', label: 'Sheet Explorer', icon: Table2 },
  { id: 'cross-sheet', label: 'Cross-Sheet Insights', icon: GitCompareArrows },
  { id: 'chat', label: 'Ask Your Workbook', icon: MessageSquare },
];

const CURRENCY_OPTIONS: { code: CurrencyCode; label: string }[] = [
  { code: 'AUTO', label: 'Auto' },
  { code: 'USD', label: 'USD $' },
  { code: 'INR', label: 'INR ₹' },
  { code: 'EUR', label: 'EUR €' },
];

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default function App() {
  const [stage, setStage] = useState<AnalysisStage>('idle');
  const [loadingFileName, setLoadingFileName] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [workbook, setWorkbook] = useState<ParsedWorkbook | null>(null);
  const [analysis, setAnalysis] = useState<AIAnalysisResult | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [activeSheetName, setActiveSheetName] = useState<string>('');
  const [currencyPreference, setCurrencyPreference] = useState<CurrencyCode>('AUTO');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);

  const [isExportOpen, setIsExportOpen] = useState(false);
  const [autoExportPdf, setAutoExportPdf] = useState(false);
  const [isMapColumnsOpen, setIsMapColumnsOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const runAnalysisPipeline = async (buffer: ArrayBuffer, fileName: string, sizeBytes: number) => {
    setUploadError(null);
    setLoadingFileName(fileName);
    setStage('reading');
    await delay(220);

    try {
      setStage('detecting');
      await delay(220);
      let parsed = parseWorkbookBuffer(buffer, fileName, sizeBytes);

      if (parsed.sheetCount === 0) {
        throw new Error('This file does not contain any readable worksheets.');
      }

      const savedMapping = loadWorkbookMapping(
        fileName,
        parsed.sheets.map((s) => s.name)
      );
      if (savedMapping) {
        parsed = reparseWorkbookWithMappings(parsed, savedMapping);
      }

      setStage('computing');
      await delay(220);

      setStage('generating');
      const compactPayload = buildCompactPayload(parsed);
      let finalAnalysis: AIAnalysisResult;

      try {
        const res = await fetch('/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ workbook: compactPayload }),
        });

        const rawData: unknown = await res.json();
        const dataObj =
          typeof rawData === 'object' && rawData !== null
            ? (rawData as Record<string, unknown>)
            : {};
        if (!res.ok) {
          finalAnalysis = buildDeterministicFallbackAnalysis(
            parsed,
            typeof dataObj.error === 'string' && dataObj.error
              ? dataObj.error
              : 'AI service unavailable; showing deterministic financial calculations.'
          );
        } else {
          const validated = AIAnalysisResponseSchema.safeParse(rawData);
          if (!validated.success) {
            finalAnalysis = buildDeterministicFallbackAnalysis(
              parsed,
              'Received an unexpected response from the AI endpoint; showing deterministic financial calculations.'
            );
          } else {
            finalAnalysis = {
              ...validated.data,
              source: 'gemini',
            };
          }
        }
      } catch {
        finalAnalysis = buildDeterministicFallbackAnalysis(
          parsed,
          'Could not connect to AI service; showing deterministic financial calculations.'
        );
      }

      setWorkbook(parsed);
      setAnalysis(finalAnalysis);
      const firstActiveSheet =
        parsed.sheets.find((s) => !s.isIgnored && !s.isEmpty && !s.isTextOnly) ??
        parsed.sheets.find((s) => !s.isIgnored && !s.isEmpty) ??
        parsed.sheets.find((s) => !s.isIgnored) ??
        parsed.sheets[0];
      setActiveSheetName(firstActiveSheet?.name ?? '');
      setActiveTab('overview');
      setChatMessages([]);
      setStage('complete');
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Unable to parse workbook. Check that the file is a valid Excel or CSV spreadsheet.'
      );
      setStage('idle');
    }
  };

  const handleFileSelected = (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!['xlsx', 'xls', 'xlsm', 'csv'].includes(ext)) {
      setUploadError('Please upload a .xlsx, .xls, .xlsm, or .csv file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        void runAnalysisPipeline(reader.result, file.name, file.size);
      }
    };
    reader.onerror = () => {
      setUploadError('Failed to read the selected file from disk.');
    };
    reader.readAsArrayBuffer(file);
  };

  const handleLoadSample = () => {
    const sample = generateSampleFinancialWorkbook();
    void runAnalysisPipeline(sample.buffer, sample.fileName, sample.buffer.byteLength);
  };

  const handleSelectSheet = (sheetName: string) => {
    setActiveSheetName(sheetName);
    setActiveTab('explorer');
    setIsMobileMenuOpen(false);
  };

  const handleResetUpload = () => {
    setWorkbook(null);
    setAnalysis(null);
    setStage('idle');
    setChatMessages([]);
    setIsMobileMenuOpen(false);
  };

  const handleQuickPdfExport = () => {
    setAutoExportPdf(true);
    setIsExportOpen(true);
  };

  const handleApplyMappings = (config: WorkbookMappingConfig) => {
    if (!workbook) return;
    const updated = reparseWorkbookWithMappings(workbook, config);
    saveWorkbookMapping(
      updated.fileName,
      updated.sheets.map((s) => s.name),
      config
    );
    setWorkbook(updated);
    setAnalysis(
      buildDeterministicFallbackAnalysis(
        updated,
        'Recalculated immediately from your saved column and header row mappings.'
      )
    );
    const currentSheet = updated.sheets.find((s) => s.name === activeSheetName);
    if (!currentSheet || currentSheet.isIgnored) {
      const nextActive = updated.sheets.find((s) => !s.isIgnored) ?? updated.sheets[0];
      if (nextActive) setActiveSheetName(nextActive.name);
    }
    setIsMapColumnsOpen(false);
  };

  const handleResetSavedMapping = () => {
    if (!workbook) return;
    clearWorkbookMapping(
      workbook.fileName,
      workbook.sheets.map((s) => s.name)
    );
    const reset = reparseWorkbookWithMappings(workbook, {});
    setWorkbook(reset);
    setAnalysis(
      buildDeterministicFallbackAnalysis(
        reset,
        'Saved column mappings cleared; restored automatic detection.'
      )
    );
    setIsMapColumnsOpen(false);
  };

  if (stage === 'reading' || stage === 'detecting' || stage === 'computing' || stage === 'generating') {
    return <AnalysisLoader stage={stage} fileName={loadingFileName} />;
  }

  if (!workbook || !analysis || stage !== 'complete') {
    return (
      <UploadStudio
        onFileSelected={handleFileSelected}
        onLoadSample={handleLoadSample}
        errorMessage={uploadError}
      />
    );
  }

  const pageMeta: Record<NavTab, { title: string; subtitle: string }> = {
    overview: {
      title: 'Executive Overview',
      subtitle: `${workbook.sheetCount} worksheets analyzed · Average quality ${workbook.averageQualityScore}%`,
    },
    financials: {
      title: 'Financial Analysis',
      subtitle: 'Revenue vs. expense trends, profitability margins, balance sheet ratios, and cash flow',
    },
    scenarios: {
      title: 'Scenario Modeling',
      subtitle: 'Adjust growth, cost, and working-capital drivers to project net profit and cash flow',
    },
    explorer: {
      title: 'Sheet-by-Sheet Explorer',
      subtitle: `Inspecting worksheet "${activeSheetName}"`,
    },
    'cross-sheet': {
      title: 'Cross-Sheet Insights',
      subtitle: `${workbook.relationships.length} relationship links · ${workbook.reconciliationAlerts.length} discrepancy alert(s)`,
    },
    chat: {
      title: 'Ask Your Workbook',
      subtitle: 'Natural-language Q&A grounded in deterministic workbook summaries',
    },
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Mobile Sidebar Backdrop */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden no-print"
          onClick={() => setIsMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`no-print fixed lg:sticky top-0 left-0 z-50 h-screen w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 lg:translate-x-0 ${
          isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-5 border-b border-slate-200 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center">
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            </div>
            <span className="font-display font-bold text-base tracking-tight text-slate-900">
              SheetLens AI
            </span>
          </button>
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="Dashboard sections" className="flex-1 overflow-y-auto p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setIsMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}

          {/* Quick Sheet List */}
          <div className="pt-5 mt-4 border-t border-slate-100">
            <p className="px-3 mb-2 text-xs font-medium text-slate-500">
              Worksheets ({workbook.sheetCount})
            </p>
            <div className="space-y-0.5">
              {workbook.sheets.map((s) => {
                const isSelected = activeTab === 'explorer' && activeSheetName === s.name;
                return (
                  <button
                    key={s.name}
                    type="button"
                    onClick={() => handleSelectSheet(s.name)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-xs rounded-md transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-indigo-50 text-indigo-700 font-medium'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <span className={`truncate ${s.isIgnored ? 'line-through opacity-55' : ''}`}>
                      {s.name}
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                      {s.isIgnored ? 'skip' : s.rowCount}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </nav>

        <div className="p-3 border-t border-slate-200">
          <button
            type="button"
            onClick={handleResetUpload}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            Upload New Workbook
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded-md"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>

            <span className="text-sm font-medium text-slate-900 truncate max-w-[105px] sm:max-w-[220px] lg:max-w-[240px]" title={workbook.fileName}>
              {workbook.fileName}
            </span>

            <label htmlFor="global-sheet-select" className="sr-only">
              Jump to worksheet
            </label>
            <select
              id="global-sheet-select"
              value={activeSheetName}
              onChange={(e) => handleSelectSheet(e.target.value)}
              className="hidden sm:block text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-indigo-500 max-w-[180px]"
            >
              {workbook.sheets.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Currency Formatter Toggle */}
            <div
              className="hidden lg:flex items-center gap-0.5 p-0.5 bg-slate-100 border border-slate-200 rounded-lg"
              role="group"
              aria-label="Currency display format"
            >
              {CURRENCY_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setCurrencyPreference(opt.code)}
                  className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    currencyPreference === opt.code
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {(activeTab === 'overview' || activeTab === 'explorer') && (
              <button
                type="button"
                onClick={() => setIsMapColumnsOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Columns3 className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Map Columns</span>
                <span className="sm:hidden">Map</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleQuickPdfExport}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Export PDF</span>
              <span className="sm:hidden">PDF</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setAutoExportPdf(false);
                setIsExportOpen(true);
              }}
              className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden xl:inline">Export Executive Report</span>
              <span className="xl:hidden">Export Report</span>
            </button>
          </div>
        </header>

        {/* Active View Viewport */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
          <div className="mb-6">
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              {pageMeta[activeTab].title}
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">{pageMeta[activeTab].subtitle}</p>
          </div>

          {activeTab === 'overview' && (
            <ExecutiveOverview
              workbook={workbook}
              analysis={analysis}
              currencyPreference={currencyPreference}
              onSelectSheet={handleSelectSheet}
              onNavigateTab={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'financials' && (
            <FinancialAnalysis
              workbook={workbook}
              currencyPreference={currencyPreference}
            />
          )}

          {activeTab === 'scenarios' && (
            <ScenarioModeling
              workbook={workbook}
              currencyPreference={currencyPreference}
              onSelectSheet={handleSelectSheet}
            />
          )}

          {activeTab === 'explorer' && (
            <SheetExplorer
              workbook={workbook}
              activeSheetName={activeSheetName}
              onSelectSheet={(name) => setActiveSheetName(name)}
              currencyPreference={currencyPreference}
              onOpenMapColumns={() => setIsMapColumnsOpen(true)}
            />
          )}

          {activeTab === 'cross-sheet' && (
            <CrossSheetInsights
              workbook={workbook}
              currencyPreference={currencyPreference}
              onSelectSheet={handleSelectSheet}
            />
          )}

          {activeTab === 'chat' && (
            <AnalystChat
              workbook={workbook}
              messages={chatMessages}
              onMessagesChange={setChatMessages}
              onSelectSheet={handleSelectSheet}
            />
          )}
        </main>
      </div>

      <ExportReportModal
        isOpen={isExportOpen}
        autoExportPdf={autoExportPdf}
        onAutoExportComplete={() => setAutoExportPdf(false)}
        onClose={() => {
          setIsExportOpen(false);
          setAutoExportPdf(false);
        }}
        workbook={workbook}
        analysis={analysis}
        currencyPreference={currencyPreference}
      />

      <ColumnMappingModal
        key={`${workbook.fileName}-${isMapColumnsOpen}`}
        isOpen={isMapColumnsOpen}
        workbook={workbook}
        initialSheetName={activeTab === 'explorer' ? activeSheetName : workbook.sheets[0]?.name}
        onClose={() => setIsMapColumnsOpen(false)}
        onApply={handleApplyMappings}
        onResetSaved={handleResetSavedMapping}
      />
    </div>
  );
}
