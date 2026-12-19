import { useMemo, useState } from 'react';
import { X, RotateCcw, Check } from 'lucide-react';
import type {
  ParsedWorkbook,
  SheetMappingOverride,
  WorkbookMappingConfig,
} from '../types/workbook';
import { buildFlattenedHeaderRow } from '../utils/workbookParser';

interface ColumnMappingModalProps {
  isOpen: boolean;
  workbook: ParsedWorkbook;
  initialSheetName?: string;
  onClose: () => void;
  onApply: (config: WorkbookMappingConfig) => void;
  onResetSaved: () => void;
}

const ROLE_FIELDS: {
  key: Exclude<keyof SheetMappingOverride, 'headerRowIndex' | 'ignored'>;
  label: string;
  hint: string;
}[] = [
  { key: 'dateColumn', label: 'Date / Period', hint: 'Month, Date, or Quarter axis' },
  { key: 'revenueColumn', label: 'Revenue / Income', hint: 'Sales, turnover, or income total' },
  { key: 'expenseColumn', label: 'Cost / Expense', hint: 'OpEx, spend, or cost total' },
  { key: 'debitColumn', label: 'Debit (Tally / SAP)', hint: 'Debit ledger column' },
  { key: 'creditColumn', label: 'Credit (Tally / SAP)', hint: 'Credit ledger column' },
  { key: 'categoryColumn', label: 'Category / Account', hint: 'Account head or expense bucket' },
  { key: 'entityColumn', label: 'Entity / Department', hint: 'Cost center, dept, or region' },
];

export function ColumnMappingModal({
  isOpen,
  workbook,
  initialSheetName,
  onClose,
  onApply,
  onResetSaved,
}: ColumnMappingModalProps) {
  const buildInitialConfig = (): WorkbookMappingConfig => {
    const cfg: WorkbookMappingConfig = {};
    for (const s of workbook.sheets) {
      cfg[s.name] = s.appliedOverride
        ? { ...s.appliedOverride }
        : {
            headerRowIndex: s.detectedHeaderRowIndex,
            ignored: Boolean(s.isIgnored),
          };
    }
    return cfg;
  };

  const [draftConfig, setDraftConfig] = useState<WorkbookMappingConfig>(buildInitialConfig);
  const [selectedSheetName, setSelectedSheetName] = useState<string>(
    initialSheetName && workbook.sheets.some((s) => s.name === initialSheetName)
      ? initialSheetName
      : workbook.sheets[0]?.name ?? ''
  );

  const rawSource = workbook.rawSources?.find((r) => r.name === selectedSheetName);
  const currentDraft = draftConfig[selectedSheetName] ?? {
    headerRowIndex: 0,
    ignored: false,
  };

  const maxRowIndex = Math.max(0, (rawSource?.matrix.length ?? 1) - 1);

  const previewData = useMemo(() => {
    if (!isOpen || !rawSource) return { headers: [] as string[], rows: [] as unknown[][], mergedRows: 1 };
    const safeIdx = Math.max(0, Math.min(currentDraft.headerRowIndex, Math.max(0, rawSource.matrix.length - 1)));
    const { headerRow, mergedHeaderRowsCount } = buildFlattenedHeaderRow(
      rawSource.matrix,
      safeIdx,
      rawSource.merges
    );
    const cleanedHeaders = headerRow.map((h, i) => (h.trim() ? h.trim() : `Column ${i + 1}`));
    const previewRows = rawSource.matrix
      .slice(safeIdx + 1)
      .filter((r) => (r ?? []).some((c) => c !== null && c !== undefined && String(c).trim() !== ''))
      .slice(0, 5);
    return {
      headers: cleanedHeaders.slice(0, 12),
      rows: previewRows.map((r) => (r ?? []).slice(0, 12)),
      mergedRows: mergedHeaderRowsCount,
    };
  }, [isOpen, rawSource, currentDraft.headerRowIndex]);

  if (!isOpen) return null;

  const updateCurrentSheet = (patch: Partial<SheetMappingOverride>) => {
    setDraftConfig((prev) => ({
      ...prev,
      [selectedSheetName]: {
        ...(prev[selectedSheetName] ?? { headerRowIndex: 0, ignored: false }),
        ...patch,
      },
    }));
  };

  const ignoredCount = Object.values(draftConfig).filter((c) => c.ignored).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="map-columns-title"
    >
      <div className="w-full max-w-5xl max-h-[90vh] bg-white rounded-xl shadow-xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 id="map-columns-title" className="font-display text-base font-semibold text-slate-900">
              Map Columns &amp; Header Rows
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Override auto-detected headers, assign SAP/Tally Debit &amp; Credit or MIS columns, and save templates for {workbook.fileName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close column mapping modal"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-hidden grid md:grid-cols-12 min-h-0">
          {/* Sheet List */}
          <div className="md:col-span-3 border-b md:border-b-0 md:border-r border-slate-200 bg-slate-50/70 overflow-y-auto p-3 space-y-1">
            <p className="px-2.5 pb-1.5 text-xs font-medium text-slate-500">
              Worksheets ({workbook.sheets.length})
              {ignoredCount > 0 ? ` · ${ignoredCount} skipped` : ''}
            </p>
            {workbook.sheets.map((sheet) => {
              const cfg = draftConfig[sheet.name];
              const isSelected = sheet.name === selectedSheetName;
              return (
                <button
                  key={sheet.name}
                  type="button"
                  onClick={() => setSelectedSheetName(sheet.name)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-200/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-medium truncate ${cfg?.ignored ? 'line-through opacity-60' : ''}`}>
                      {sheet.name}
                    </span>
                    <span className={`font-mono text-[10px] shrink-0 ${isSelected ? 'text-slate-300' : 'text-slate-400'}`}>
                      R{(cfg?.headerRowIndex ?? 0) + 1}
                    </span>
                  </div>
                  <p className={`mt-0.5 text-[11px] truncate ${isSelected ? 'text-slate-300' : 'text-slate-500'}`}>
                    {cfg?.ignored ? 'Skipped / Ignored' : sheet.role}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Right Configuration Panel */}
          <div className="md:col-span-9 overflow-y-auto p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  {selectedSheetName}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {rawSource ? `${rawSource.matrix.length} raw rows` : 'Raw matrix unavailable'}
                  {previewData.mergedRows > 1 ? ` · Flattened ${previewData.mergedRows}-row merged header` : ''}
                </p>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={currentDraft.ignored}
                  onChange={(e) => updateCurrentSheet({ ignored: e.target.checked })}
                  className="w-4 h-4 rounded border-slate-300 accent-slate-900 cursor-pointer"
                />
                Skip / Ignore Sheet
              </label>
            </div>

            {!currentDraft.ignored && (
              <>
                {/* Header Row Picker */}
                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex items-center gap-3">
                    <label htmlFor="header-row-number" className="text-sm font-medium text-slate-900 whitespace-nowrap">
                      Header Row Index
                    </label>
                    <input
                      id="header-row-number"
                      type="number"
                      min={1}
                      max={maxRowIndex + 1}
                      value={currentDraft.headerRowIndex + 1}
                      onChange={(e) => {
                        const rowNum = Number(e.target.value);
                        if (!Number.isNaN(rowNum)) {
                          const clamped = Math.max(0, Math.min(rowNum - 1, maxRowIndex));
                          updateCurrentSheet({ headerRowIndex: clamped });
                        }
                      }}
                      className="w-20 px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-indigo-500"
                    />
                    <span className="text-xs text-slate-500">
                      (1-based row number in Excel)
                    </span>
                  </div>
                </div>

                {/* Live 5-Row Preview Table */}
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-slate-700">
                    Live Preview (Detected Header + First 5 Data Rows)
                  </h4>
                  <div className="border border-slate-200 rounded-lg overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-slate-100 border-b border-slate-200 text-left text-slate-700">
                          {previewData.headers.map((h, i) => (
                            <th key={i} className="py-2 px-3 font-semibold whitespace-nowrap">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {previewData.rows.map((row, rIdx) => (
                          <tr key={rIdx}>
                            {previewData.headers.map((_, cIdx) => {
                              const cell = row[cIdx];
                              return (
                                <td key={cIdx} className="py-2 px-3 whitespace-nowrap text-slate-600 font-mono">
                                  {cell === null || cell === undefined || String(cell).trim() === ''
                                    ? '—'
                                    : String(cell).slice(0, 32)}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                        {previewData.rows.length === 0 && (
                          <tr>
                            <td colSpan={Math.max(1, previewData.headers.length)} className="py-4 px-3 text-center text-slate-400">
                              No data rows found below row {currentDraft.headerRowIndex + 1}.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Semantic Column Role Overrides */}
                <div className="space-y-3">
                  <div>
                    <h4 className="text-xs font-semibold text-slate-700">
                      Column Role Overrides
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Leave as Auto-detect unless this export uses non-standard corporate MIS or Tally/SAP column labels.
                    </p>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-4">
                    {ROLE_FIELDS.map((field) => (
                      <div key={field.key} className="space-y-1">
                        <label
                          htmlFor={`map-col-${field.key}`}
                          className="block text-xs font-medium text-slate-800"
                        >
                          {field.label}
                        </label>
                        <select
                          id={`map-col-${field.key}`}
                          value={currentDraft[field.key] ?? ''}
                          onChange={(e) =>
                            updateCurrentSheet({
                              [field.key]: e.target.value || undefined,
                            })
                          }
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:border-indigo-500"
                        >
                          <option value="">Auto-detect</option>
                          {previewData.headers.map((h, i) => (
                            <option key={`${h}-${i}`} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                        <p className="text-[11px] text-slate-400">{field.hint}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onResetSaved}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset Saved Mapping
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onApply(draftConfig)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              Apply &amp; Recalculate
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
