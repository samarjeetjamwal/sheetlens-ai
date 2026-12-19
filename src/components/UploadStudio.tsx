import { useRef, useState } from 'react';
import { FileSpreadsheet, Upload, ArrowRight, ShieldCheck, Layers, BarChart3 } from 'lucide-react';

interface UploadStudioProps {
  onFileSelected: (file: File) => void;
  onLoadSample: () => void;
  errorMessage: string | null;
}

export function UploadStudio({ onFileSelected, onLoadSample, errorMessage }: UploadStudioProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onFileSelected(file);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onFileSelected(file);
      e.target.value = '';
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="h-16 bg-white border-b border-slate-200 px-6 lg:px-10 flex items-center justify-between gap-8">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center">
            <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
          </div>
          <span className="font-display font-bold text-lg tracking-tight text-slate-900">
            SheetLens AI
          </span>
        </div>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600" aria-label="Workspace overview">
          <span className="whitespace-nowrap shrink-0 text-slate-500">Multi-Sheet Parser</span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className="whitespace-nowrap shrink-0 text-slate-500">Financial Reconciliation</span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className="whitespace-nowrap shrink-0 text-slate-500">Executive Briefs</span>
        </nav>

        <button
          type="button"
          onClick={onLoadSample}
          className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Load Sample Workbook
        </button>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-12 lg:py-20 flex flex-col justify-center">
        <div className="grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <p className="text-sm font-medium text-indigo-600 tracking-tight">
              Financial Intelligence for Multi-Sheet Workbooks
            </p>
            <h1 className="font-display text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 leading-[1.1] [text-wrap:balance]">
              Turn complex Excel files into board-ready financial insight.
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              Upload any multi-tab spreadsheet. Every sum, margin, ratio, and cross-sheet variance is calculated deterministically in your browser before AI classifies sheets and drafts your executive briefing.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={onLoadSample}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Load Sample Multi-Sheet Financial Workbook
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                Choose File
              </button>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800"
              >
                {errorMessage}
              </div>
            )}
          </div>

          <div className="lg:col-span-6">
            <div
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              className={`bg-white border-2 border-dashed rounded-xl p-10 lg:p-12 text-center transition-colors ${
                isDragging
                  ? 'border-indigo-500 bg-indigo-50/50'
                  : 'border-slate-300 hover:border-slate-400'
              }`}
            >
              <input
                ref={inputRef}
                id="workbook-file-input"
                type="file"
                accept=".xlsx,.xls,.xlsm,.csv"
                onChange={handleChange}
                className="sr-only"
                aria-label="Upload Excel or CSV workbook"
              />
              <div className="w-14 h-14 mx-auto mb-5 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
                <Upload className="w-6 h-6" aria-hidden="true" />
              </div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Drop your workbook here
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Automatically reads every worksheet, skips banner title rows, and normalizes mixed currencies.
              </p>
              <p className="mt-4 text-xs text-slate-500 font-mono">
                Supports .xlsx · .xls · .xlsm · .csv
              </p>
              <label
                htmlFor="workbook-file-input"
                className="mt-6 inline-flex items-center justify-center px-5 py-2.5 text-sm font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 transition-colors cursor-pointer"
              >
                Browse Local Files
              </label>
            </div>
          </div>
        </div>

        <section
          aria-label="Core capabilities"
          className="mt-16 pt-10 border-t border-slate-200 grid sm:grid-cols-3 gap-8"
        >
          <div className="space-y-2">
            <Layers className="w-5 h-5 text-slate-800" aria-hidden="true" />
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Every Worksheet Mapped
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Detects real headers, column types, missing values, text-only notes sheets, and shared keys across tabs.
            </p>
          </div>
          <div className="space-y-2">
            <BarChart3 className="w-5 h-5 text-slate-800" aria-hidden="true" />
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Deterministic Math
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              All totals, margins, liquidity ratios, IQR outliers, and budget variances are computed directly in code.
            </p>
          </div>
          <div className="space-y-2">
            <ShieldCheck className="w-5 h-5 text-slate-800" aria-hidden="true" />
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Grounded Executive Briefing
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Only compact schemas and pre-computed summaries are sent to generate structured analysis and Q&amp;A.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
