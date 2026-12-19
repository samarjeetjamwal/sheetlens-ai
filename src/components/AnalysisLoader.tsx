import { Check, Loader2 } from 'lucide-react';
import type { AnalysisStage } from '../types/workbook';

interface AnalysisLoaderProps {
  stage: AnalysisStage;
  fileName: string;
}

const STEPS: { key: Exclude<AnalysisStage, 'idle' | 'complete' | 'error'>; label: string; detail: string }[] = [
  { key: 'reading', label: 'Reading workbook...', detail: 'Decoding spreadsheet tabs and raw cell matrices' },
  { key: 'detecting', label: 'Detecting worksheets & schemas...', detail: 'Finding header rows, currencies, and column types' },
  { key: 'computing', label: 'Computing financial metrics...', detail: 'Calculating totals, margins, ratios, outliers, and links' },
  { key: 'generating', label: 'Generating AI executive insights...', detail: 'Classifying business roles and drafting board summary' },
];

export function AnalysisLoader({ stage, fileName }: AnalysisLoaderProps) {
  const activeIdx = Math.max(0, STEPS.findIndex((s) => s.key === stage));

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-8">
        <p className="text-xs font-mono text-slate-500 truncate">{fileName}</p>
        <h2 className="mt-1 font-display text-xl font-semibold text-slate-900">
          Analyzing Workbook
        </h2>

        <div className="mt-6 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-indigo-600 rounded-full transition-all duration-300"
            style={{ width: `${Math.min(100, ((activeIdx + 1) / STEPS.length) * 100)}%` }}
          />
        </div>

        <ol className="mt-6 divide-y divide-slate-100">
          {STEPS.map((step, idx) => {
            const isDone = idx < activeIdx;
            const isActive = idx === activeIdx;
            return (
              <li key={step.key} className="py-3.5 flex items-start gap-3">
                <div
                  className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                    isDone
                      ? 'bg-emerald-600 text-white'
                      : isActive
                      ? 'bg-indigo-50 text-indigo-600 border border-indigo-200'
                      : 'bg-slate-100 text-slate-400'
                  }`}
                >
                  {isDone ? (
                    <Check className="w-3 h-3" aria-hidden="true" />
                  ) : isActive ? (
                    <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <span className="text-[10px] font-mono">{idx + 1}</span>
                  )}
                </div>
                <div className="min-w-0">
                  <p
                    className={`text-sm font-medium ${
                      isDone
                        ? 'text-slate-900'
                        : isActive
                        ? 'text-indigo-700'
                        : 'text-slate-400'
                    }`}
                  >
                    {step.label}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">{step.detail}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
