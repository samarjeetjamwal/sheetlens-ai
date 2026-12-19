import * as XLSX from 'xlsx';
import type {
  AIAnalysisResult,
  CategoryBreakdownItem,
  CellValue,
  ColumnStats,
  ColumnType,
  CompactWorkbookPayload,
  CrossSheetRelationship,
  ExecutiveKPI,
  FinancialMetrics,
  MonthlySeriesPoint,
  ParsedSheet,
  ParsedWorkbook,
  RawSheetSource,
  ReconciliationAlert,
  SheetMappingOverride,
  SheetRole,
  WorkbookMappingConfig,
} from '../types/workbook';
import { formatCurrency, formatPercent, parseNumericString } from './formatting';

const MONTH_ORDER = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const SHARED_KEY_CANDIDATES = [
  'date',
  'month',
  'period',
  'quarter',
  'year',
  'account',
  'account code',
  'sku',
  'department',
  'dept',
  'entity',
  'id',
  'category',
  'region',
  'product',
  'product line',
  'vendor',
  'channel',
  'cost center',
];

function normalizeHeader(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();
}

function excelSerialToIsoDate(serial: number): string | null {
  if (serial < 25569 || serial > 65000) return null;
  const utcDays = Math.floor(serial - 25569);
  const date = new Date(utcDays * 86400 * 1000);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

function isLikelyDateString(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(trimmed)) return true;
  if (/^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$/.test(trimmed)) return true;
  if (/^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s'-]*(\d{2,4})?$/i.test(trimmed)) return true;
  if (/^q[1-4][\s'-]*\d{2,4}$/i.test(trimmed)) return true;
  return false;
}

function computePercentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lower = Math.floor(idx);
  const upper = Math.ceil(idx);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (idx - lower);
}

function periodSortKey(label: string): number {
  const lower = label.toLowerCase().trim();
  const qMatch = lower.match(/q([1-4])/);
  const yMatch = lower.match(/(20\d{2})/);
  const yearOffset = yMatch ? (Number(yMatch[1]) - 2000) * 100 : 0;
  if (qMatch) return yearOffset + Number(qMatch[1]) * 3;
  for (let i = 0; i < MONTH_ORDER.length; i++) {
    if (lower.startsWith(MONTH_ORDER[i])) {
      return yearOffset + i + 1;
    }
  }
  const isoDate = Date.parse(label);
  if (!Number.isNaN(isoDate)) return isoDate;
  return 999999;
}

/**
 * Normalizes ISO dates (e.g. "2026-01-31") and month names ("January", "Jan-26")
 * into consistent short month labels ("Jan".."Dec") so cross-sheet time series align.
 * Returns null for quarterly rollup labels ("Q1".."Q4") so they don't break monthly lines.
 */
function normalizeMonthBucket(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^q[1-4](\s*[-' ]?\s*\d{2,4})?$/i.test(trimmed)) return null;

  const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    const m = Number(isoMatch[2]);
    if (m >= 1 && m <= 12) return MONTH_LABELS[m - 1];
  }

  const lower = trimmed.toLowerCase();
  for (let i = 0; i < MONTH_ORDER.length; i++) {
    if (lower.startsWith(MONTH_ORDER[i])) {
      return MONTH_LABELS[i];
    }
  }

  return trimmed;
}

/**
 * Extracts a worksheet matrix reading cached calculated values (cellFormula: false)
 * with fallback to formatted evaluated text (`w`) when raw `v` is empty/missing.
 */
export function extractWorksheetMatrix(ws: XLSX.WorkSheet): {
  matrix: unknown[][];
  merges: { s: { r: number; c: number }; e: { r: number; c: number } }[];
} {
  const MAX_ROWS = 20000;
  const MAX_COLS = 120;

  const merges = (ws['!merges'] ?? []).map((m) => ({
    s: { r: m.s.r, c: m.s.c },
    e: { r: m.e.r, c: m.e.c },
  }));

  // Iterate populated cell keys directly so offset sheets (e.g. B5:E20) and
  // oversized Excel !ref bounds (e.g. A1:XFD1048576) never misalign or hang.
  const populatedCells: { r: number; c: number; val: unknown }[] = [];
  let maxR = -1;
  let maxC = -1;

  for (const key of Object.keys(ws)) {
    if (key.startsWith('!')) continue;
    const cell = ws[key] as XLSX.CellObject | undefined;
    if (!cell) continue;
    let decoded: { r: number; c: number };
    try {
      decoded = XLSX.utils.decode_cell(key);
    } catch {
      continue;
    }
    if (decoded.r < 0 || decoded.c < 0 || decoded.r >= MAX_ROWS || decoded.c >= MAX_COLS) {
      continue;
    }

    let val: unknown = null;
    if (cell.v !== undefined && cell.v !== null && cell.v !== '') {
      val = cell.v;
    } else if (cell.w !== undefined && cell.w !== null && String(cell.w).trim() !== '') {
      val = String(cell.w).trim();
    } else if (cell.t && cell.t !== 'z') {
      const formatted = XLSX.utils.format_cell(cell);
      if (formatted && formatted.trim() !== '') {
        val = formatted.trim();
      }
    }

    if (val === null) continue;
    populatedCells.push({ r: decoded.r, c: decoded.c, val });
    if (decoded.r > maxR) maxR = decoded.r;
    if (decoded.c > maxC) maxC = decoded.c;
  }

  if (maxR < 0 || maxC < 0) {
    return { matrix: [], merges };
  }

  const rowCount = maxR + 1;
  const colCount = maxC + 1;
  const matrix: unknown[][] = Array.from({ length: rowCount }, () => new Array(colCount).fill(null));
  for (const entry of populatedCells) {
    matrix[entry.r][entry.c] = entry.val;
  }

  return { matrix, merges };
}

/**
 * Flattens multi-row merged headers (common in corporate MIS packs and SAP/Tally exports)
 * into clean compound column labels such as "FY 2025-26 - Q1".
 */
export function buildFlattenedHeaderRow(
  matrix: unknown[][],
  headerIndex: number,
  merges: { s: { r: number; c: number }; e: { r: number; c: number } }[] = []
): { headerRow: string[]; mergedHeaderRowsCount: number } {
  const baseRow = matrix[headerIndex] ?? [];
  let maxCols = baseRow.length;
  for (const m of merges) {
    if (m.s.r <= headerIndex && m.e.r >= headerIndex - 1 && m.e.c + 1 > maxCols) {
      maxCols = Math.min(m.e.c + 1, 200);
    }
  }

  // Check whether the row immediately above headerIndex contains horizontal group merges
  const groupRowIdx = headerIndex - 1;
  const horizontalGroupMerges =
    groupRowIdx >= 0
      ? merges.filter(
          (m) => m.s.r <= groupRowIdx && m.e.r >= groupRowIdx && m.e.c > m.s.c
        )
      : [];

  // Only treat the row above as a super-header if it has horizontal merges that cover table columns
  // and does NOT span the entire table width (which would be a title banner!)
  const meaningfulGroupMerges = horizontalGroupMerges.filter(
    (m) => m.e.c - m.s.c + 1 < Math.max(3, maxCols - 1)
  );

  const superLabels: string[] = new Array(maxCols).fill('');
  if (meaningfulGroupMerges.length > 0 && groupRowIdx >= 0) {
    const gRow = matrix[groupRowIdx] ?? [];
    for (const m of meaningfulGroupMerges) {
      const val = gRow[m.s.c];
      const text = val === null || val === undefined ? '' : String(val).trim();
      if (!text) continue;
      for (let c = m.s.c; c <= Math.min(m.e.c, maxCols - 1); c++) {
        superLabels[c] = text;
      }
    }
  }

  // Also propagate any horizontal merges on headerIndex itself
  const ownHeaderValues: string[] = new Array(maxCols).fill('');
  for (let c = 0; c < maxCols; c++) {
    const v = baseRow[c];
    ownHeaderValues[c] = v === null || v === undefined ? '' : String(v).trim();
  }
  for (const m of merges) {
    if (m.s.r <= headerIndex && m.e.r >= headerIndex && m.e.c > m.s.c) {
      const val = (matrix[m.s.r] ?? [])[m.s.c];
      const text = val === null || val === undefined ? '' : String(val).trim();
      if (text) {
        for (let c = m.s.c; c <= Math.min(m.e.c, maxCols - 1); c++) {
          if (!ownHeaderValues[c]) ownHeaderValues[c] = text;
        }
      }
    }
  }

  const headerRow = ownHeaderValues.map((child, c) => {
    const parent = superLabels[c];
    if (parent && child && parent.toLowerCase() !== child.toLowerCase()) {
      return `${parent} - ${child}`;
    }
    return child || parent || '';
  });

  return {
    headerRow,
    mergedHeaderRowsCount: meaningfulGroupMerges.length > 0 ? 2 : 1,
  };
}

/**
 * Detects the real header row by skipping blank rows and merged/banner title rows.
 */
export function detectHeaderRowIndex(matrix: unknown[][]): { headerIndex: number; skippedTitleRows: string[] } {
  const scanLimit = Math.min(matrix.length, 40);
  let bestIdx = 0;
  let bestScore = -1;

  for (let i = 0; i < scanLimit; i++) {
    const row = matrix[i] ?? [];
    const nonEmpty = row
      .map((cell) => (cell === null || cell === undefined ? '' : String(cell).trim()))
      .filter((s) => s.length > 0);

    if (nonEmpty.length === 0) continue;

    // Single-cell rows are usually sheet banners or subtitles
    if (nonEmpty.length === 1 && matrix.length > i + 1) continue;

    const stringCells = nonEmpty.filter((s) => {
      const num = parseNumericString(s);
      return num.value === null && !isLikelyDateString(s);
    }).length;
    const uniqueCount = new Set(nonEmpty.map((s) => s.toLowerCase())).size;

    // Score prefers rows with many non-empty text labels and distinct header names
    const densityBonus = nonEmpty.length >= 2 ? nonEmpty.length * 3 : 0;
    const textRatio = nonEmpty.length > 0 ? stringCells / nonEmpty.length : 0;
    const score = densityBonus + stringCells * 2 + uniqueCount + textRatio * 4 - i * 0.15;

    // Look ahead: header rows are typically followed by rows of equal/similar width
    const nextRow = matrix[i + 1] ?? [];
    const nextNonEmpty = nextRow.filter((c) => c !== null && c !== undefined && String(c).trim() !== '').length;
    const continuityBonus = nextNonEmpty >= Math.max(2, Math.floor(nonEmpty.length * 0.6)) ? 5 : 0;

    if (score + continuityBonus > bestScore) {
      bestScore = score + continuityBonus;
      bestIdx = i;
    }
  }

  const skippedTitleRows: string[] = [];
  for (let i = 0; i < bestIdx; i++) {
    const row = matrix[i] ?? [];
    const text = row
      .map((c) => (c === null || c === undefined ? '' : String(c).trim()))
      .filter(Boolean)
      .join(' — ');
    if (text) skippedTitleRows.push(text);
  }

  return { headerIndex: bestIdx, skippedTitleRows };
}

function makeUniqueHeaders(rawHeaders: unknown[]): string[] {
  const seen = new Map<string, number>();
  return rawHeaders.map((cell, idx) => {
    const base = cell === null || cell === undefined ? '' : String(cell).trim().replace(/\s+/g, ' ');
    const name = base || `Column ${idx + 1}`;
    const count = seen.get(name) ?? 0;
    seen.set(name, count + 1);
    return count === 0 ? name : `${name} (${count + 1})`;
  });
}

function detectColumnType(
  headerName: string,
  rawValues: unknown[]
): {
  type: ColumnType;
  normalizedValues: CellValue[];
  currencySymbol: string | null;
} {
  const headerLower = normalizeHeader(headerName);
  const nonNull = rawValues.filter((v) => v !== null && v !== undefined && String(v).trim() !== '');

  if (nonNull.length === 0) {
    return {
      type: 'text',
      normalizedValues: rawValues.map(() => null),
      currencySymbol: null,
    };
  }

  const isDateHeader = /\b(date|month|period|quarter|year|week|day|timestamp)\b/.test(headerLower);
  const isPctHeader = /(%|pct|percent|margin|rate|yield|growth|share|ratio)/.test(headerLower);
  const isCurrencyHeader = /\b(revenue|sales|cost|cogs|expense|budget|actual|variance|profit|income|asset|liability|equity|cash|amount|price|total|balance|salary|payroll|spend|debt|capex|ebitda|ar|ap|inventory value|q[1-4])\b/.test(headerLower);
  const isIdHeader = /\b(id|code|sku|zip|phone|account code|invoice)\b/.test(headerLower) || headerLower === 'account';

  let numericCount = 0;
  let pctSignCount = 0;
  let dateCount = 0;
  const symbolCounts: Record<string, number> = {};

  const parsedNumeric = rawValues.map((v) => {
    if (v === null || v === undefined || String(v).trim() === '') return null;
    if (isDateHeader && typeof v === 'number' && v > 25569 && v < 65000) {
      return null;
    }
    const p = parseNumericString(v);
    if (p.value !== null) {
      numericCount++;
      if (p.isPercentage) pctSignCount++;
      if (p.currencySymbol) {
        symbolCounts[p.currencySymbol] = (symbolCounts[p.currencySymbol] ?? 0) + 1;
      }
      return p;
    }
    return null;
  });

  if (isDateHeader || numericCount / nonNull.length < 0.5) {
    for (const v of nonNull) {
      if (v instanceof Date && !Number.isNaN(v.getTime())) {
        dateCount++;
      } else if (typeof v === 'number' && isDateHeader && v > 25569 && v < 65000) {
        dateCount++;
      } else if (typeof v === 'string' && isLikelyDateString(v)) {
        dateCount++;
      }
    }
  }

  let dominantSymbol: string | null = null;
  let maxSymCount = 0;
  for (const [sym, cnt] of Object.entries(symbolCounts)) {
    if (cnt > maxSymCount) {
      maxSymCount = cnt;
      dominantSymbol = sym;
    }
  }

  if (dateCount / nonNull.length >= 0.7 && !isCurrencyHeader && !isPctHeader) {
    const normalizedValues: CellValue[] = rawValues.map((v) => {
      if (v === null || v === undefined || String(v).trim() === '') return null;
      if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
      if (typeof v === 'number' && v > 25569 && v < 65000) return excelSerialToIsoDate(v) ?? String(v);
      return String(v).trim();
    });
    return { type: 'date', normalizedValues, currencySymbol: null };
  }

  if (numericCount / nonNull.length >= 0.7 && !isIdHeader) {
    const isPct = pctSignCount / Math.max(1, numericCount) >= 0.4 || (isPctHeader && !dominantSymbol);
    const isCurr = !isPct && (dominantSymbol !== null || isCurrencyHeader);
    const normalizedValues: CellValue[] = rawValues.map((_, i) => {
      const p = parsedNumeric[i];
      if (!p || p.value === null) return null;
      if (isPct && !p.isPercentage && Math.abs(p.value) > 0 && Math.abs(p.value) <= 1 && isPctHeader) {
        // Normalize Excel decimal percentages (e.g. 0.24 -> 24.0)
        return Number((p.value * 100).toFixed(4));
      }
      return Number(p.value.toFixed(4));
    });
    return {
      type: isPct ? 'percentage' : isCurr ? 'currency' : 'number',
      normalizedValues,
      currencySymbol: dominantSymbol,
    };
  }

  const normalizedValues: CellValue[] = rawValues.map((v) => {
    if (v === null || v === undefined) return null;
    const str = String(v).trim();
    return str === '' ? null : str;
  });

  const uniqueStr = new Set(normalizedValues.filter((v): v is string => typeof v === 'string'));
  const type: ColumnType =
    !isIdHeader && uniqueStr.size > 0 && uniqueStr.size <= Math.max(12, Math.floor(nonNull.length * 0.45))
      ? 'category'
      : 'text';

  return { type, normalizedValues, currencySymbol: null };
}

function classifySheetHeuristic(
  name: string,
  headers: string[],
  isEmpty: boolean,
  isTextOnly: boolean
): { role: SheetRole; confidence: number } {
  if (isEmpty) return { role: 'Empty Sheet', confidence: 0.99 };
  if (isTextOnly) return { role: 'Notes / Text', confidence: 0.95 };

  const nameLower = name.toLowerCase();
  const text = `${name} ${headers.join(' ')}`.toLowerCase();

  // Sheet name takes priority over overlapping column keywords (e.g. Variance/Budget inside Expense Detail)
  if (/balance\s*sheet/.test(nameLower)) return { role: 'Balance Sheet', confidence: 0.96 };
  if (/cash\s*flow/.test(nameLower)) return { role: 'Cash Flow', confidence: 0.96 };
  if (/budget|bva|variance/.test(nameLower)) return { role: 'Budget vs. Actual', confidence: 0.95 };
  if (/income\s*statement|p&l|profit\s*(and|&)\s*loss/.test(nameLower)) return { role: 'Income Statement / P&L', confidence: 0.95 };
  if (/payroll|salary|salaries|wages/.test(nameLower)) return { role: 'Payroll', confidence: 0.94 };
  if (/inventory|stock/.test(nameLower)) return { role: 'Inventory', confidence: 0.94 };
  if (/expense|opex|spending/.test(nameLower)) return { role: 'Expense Detail', confidence: 0.94 };
  if (/sales|revenue|orders?/.test(nameLower)) return { role: 'Sales Ledger', confidence: 0.93 };

  if (/balance\s*sheet|\bassets?\b.*\bliabilit|\bequity\b/.test(text)) {
    return { role: 'Balance Sheet', confidence: 0.9 };
  }
  if (/cash\s*flow|operating activities|investing activities|financing activities/.test(text)) {
    return { role: 'Cash Flow', confidence: 0.9 };
  }
  if (/budget.*actual|variance|bva|forecast.*actual/.test(text) || (text.includes('budget') && text.includes('actual') && text.includes('variance'))) {
    return { role: 'Budget vs. Actual', confidence: 0.87 };
  }
  if (/income\s*statement|p&l|profit\s*(and|&)\s*loss|ebitda/.test(text)) {
    return { role: 'Income Statement / P&L', confidence: 0.88 };
  }
  if (/payroll|salary|salaries|wages|headcount|employee/.test(text)) {
    return { role: 'Payroll', confidence: 0.86 };
  }
  if (/inventory|stock|sku|warehouse|reorder/.test(text)) {
    return { role: 'Inventory', confidence: 0.86 };
  }
  if (/expense|opex|spending|vendor|disbursement/.test(text)) {
    return { role: 'Expense Detail', confidence: 0.85 };
  }
  if (/sales|revenue|orders?|invoice|bookings|customer/.test(text)) {
    return { role: 'Sales Ledger', confidence: 0.85 };
  }
  return { role: 'General Data', confidence: 0.55 };
}

function symbolToCurrencyCode(symbol: string | null): 'USD' | 'INR' | 'EUR' | null {
  if (symbol === '₹') return 'INR';
  if (symbol === '€') return 'EUR';
  if (symbol === '$') return 'USD';
  return null;
}

export function parseSheetFromMatrix(
  name: string,
  index: number,
  matrix: unknown[][],
  merges: { s: { r: number; c: number }; e: { r: number; c: number } }[] = [],
  override?: SheetMappingOverride
): ParsedSheet {
  if (override?.ignored) {
    return {
      name,
      index,
      isEmpty: false,
      isTextOnly: false,
      isIgnored: true,
      rawRowCount: matrix.length,
      detectedHeaderRowIndex: override.headerRowIndex ?? 0,
      mergedHeaderRowsCount: 1,
      skippedTitleRows: [],
      rowCount: 0,
      columnCount: 0,
      headers: [],
      columns: [],
      rows: [],
      textNotes: [],
      dataQualityScore: 100,
      qualityIssues: ['Sheet skipped via manual column mapping.'],
      detectedCurrency: null,
      role: 'Notes / Text',
      roleConfidence: 1,
      appliedOverride: override,
    };
  }

  const nonBlankRows = matrix.filter((row) =>
    (row ?? []).some((cell) => cell !== null && cell !== undefined && String(cell).trim() !== '')
  );

  if (nonBlankRows.length === 0) {
    return {
      name,
      index,
      isEmpty: true,
      isTextOnly: false,
      isIgnored: false,
      rawRowCount: 0,
      detectedHeaderRowIndex: 0,
      mergedHeaderRowsCount: 1,
      skippedTitleRows: [],
      rowCount: 0,
      columnCount: 0,
      headers: [],
      columns: [],
      rows: [],
      textNotes: [],
      dataQualityScore: 0,
      qualityIssues: ['Worksheet contains no data.'],
      detectedCurrency: null,
      role: 'Empty Sheet',
      roleConfidence: 0.99,
      appliedOverride: override,
    };
  }

  // Detect text-only notes sheet only when user hasn't forced a custom header row
  let maxCols = 0;
  let numericCellCount = 0;
  for (const r of nonBlankRows) {
    const row = r ?? [];
    let count = 0;
    for (const c of row) {
      if (c !== null && c !== undefined && String(c).trim() !== '') {
        count++;
        if (parseNumericString(c).value !== null) numericCellCount++;
      }
    }
    if (count > maxCols) maxCols = count;
  }

  // Keep genuine 1-column or pure-prose notes sheets as text-only, but avoid
  // hiding 2-column tables whose values are uncached formulas.
  const firstRowCount = (nonBlankRows[0] ?? []).filter(
    (c) => c !== null && c !== undefined && String(c).trim() !== ''
  ).length;
  const looksLikeTwoColTable = maxCols === 2 && firstRowCount === 2 && nonBlankRows.length >= 2;
  if (!override && maxCols <= 2 && numericCellCount === 0 && nonBlankRows.length >= 1 && !looksLikeTwoColTable) {
    const notes = nonBlankRows
      .map((r) => (r ?? []).map((c) => (c === null || c === undefined ? '' : String(c).trim())).filter(Boolean).join(' — '))
      .filter(Boolean);
    return {
      name,
      index,
      isEmpty: false,
      isTextOnly: true,
      isIgnored: false,
      rawRowCount: nonBlankRows.length,
      detectedHeaderRowIndex: 0,
      mergedHeaderRowsCount: 1,
      skippedTitleRows: [],
      rowCount: notes.length,
      columnCount: maxCols,
      headers: [],
      columns: [],
      rows: [],
      textNotes: notes,
      dataQualityScore: 100,
      qualityIssues: [],
      detectedCurrency: null,
      role: 'Notes / Text',
      roleConfidence: 0.95,
    };
  }

  const auto = detectHeaderRowIndex(matrix);
  const headerIndex =
    override && typeof override.headerRowIndex === 'number'
      ? Math.max(0, Math.min(override.headerRowIndex, Math.max(0, matrix.length - 1)))
      : auto.headerIndex;

  const skippedTitleRows: string[] = [];
  for (let i = 0; i < headerIndex; i++) {
    const row = matrix[i] ?? [];
    const text = row
      .map((c) => (c === null || c === undefined ? '' : String(c).trim()))
      .filter(Boolean)
      .join(' — ');
    if (text) skippedTitleRows.push(text);
  }

  const { headerRow: rawHeaderRow, mergedHeaderRowsCount } = buildFlattenedHeaderRow(
    matrix,
    headerIndex,
    merges
  );

  // Trim trailing empty header columns while keeping columns that have data below
  const dataCandidates = matrix.slice(headerIndex + 1).filter((row) =>
    (row ?? []).some((c) => c !== null && c !== undefined && String(c).trim() !== '')
  );

  // Exclude summary/total rows at the very bottom if first column explicitly says "Total" or "Grand Total"
  const filteredDataRows = dataCandidates.filter((row, idx) => {
    const firstNonEmpty = (row ?? []).find((c) => c !== null && c !== undefined && String(c).trim() !== '');
    if (typeof firstNonEmpty === 'string' && idx >= dataCandidates.length - 2) {
      if (/^(grand\s+)?total\b/i.test(firstNonEmpty.trim())) return false;
    }
    return true;
  });

  let maxColIdx = rawHeaderRow.length;
  for (const row of filteredDataRows) {
    if (row.length > maxColIdx) maxColIdx = row.length;
  }

  // Keep only columns with either a non-empty header or at least one non-empty value
  const activeColIndices: number[] = [];
  for (let c = 0; c < maxColIdx; c++) {
    const hasHeader = rawHeaderRow[c] !== null && rawHeaderRow[c] !== undefined && String(rawHeaderRow[c]).trim() !== '';
    const hasData = filteredDataRows.some(
      (r) => r[c] !== null && r[c] !== undefined && String(r[c]).trim() !== ''
    );
    if (hasHeader || hasData) activeColIndices.push(c);
  }

  const headers = makeUniqueHeaders(activeColIndices.map((c) => rawHeaderRow[c]));
  const columns: ColumnStats[] = [];
  const columnNormalizedArrays: CellValue[][] = [];
  const currencyVotes: Record<'USD' | 'INR' | 'EUR', number> = { USD: 0, INR: 0, EUR: 0 };

  let totalCells = 0;
  let nonNullCells = 0;

  for (let i = 0; i < activeColIndices.length; i++) {
    const colIdx = activeColIndices[i];
    const header = headers[i];
    const rawValues = filteredDataRows.map((row) => (row ?? [])[colIdx]);
    const { type, normalizedValues, currencySymbol } = detectColumnType(header, rawValues);
    columnNormalizedArrays.push(normalizedValues);

    const voteCode = symbolToCurrencyCode(currencySymbol);
    if (voteCode) currencyVotes[voteCode]++;

    const nonNullValues = normalizedValues.filter((v) => v !== null && v !== undefined && v !== '');
    const nullCount = normalizedValues.length - nonNullValues.length;
    totalCells += normalizedValues.length;
    nonNullCells += nonNullValues.length;

    const uniqueCount = new Set(nonNullValues.map((v) => String(v))).size;
    const sampleValues = Array.from(new Set(nonNullValues.map((v) => String(v)))).slice(0, 4);

    let sum: number | null = null;
    let avg: number | null = null;
    let min: number | null = null;
    let max: number | null = null;
    let negativeCount = 0;
    let outlierCount = 0;
    let outlierBounds: { lower: number; upper: number } | null = null;
    let trendPct: number | null = null;

    if (type === 'currency' || type === 'number' || type === 'percentage') {
      const nums = nonNullValues.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      if (nums.length > 0) {
        sum = nums.reduce((acc, n) => acc + n, 0);
        avg = sum / nums.length;
        const sorted = [...nums].sort((a, b) => a - b);
        min = sorted[0];
        max = sorted[sorted.length - 1];
        negativeCount = nums.filter((n) => n < 0).length;

        if (nums.length >= 6) {
          const q1 = computePercentile(sorted, 0.25);
          const q3 = computePercentile(sorted, 0.75);
          const iqr = q3 - q1;
          if (iqr > 0) {
            const lower = q1 - 1.5 * iqr;
            const upper = q3 + 1.5 * iqr;
            outlierBounds = { lower, upper };
            outlierCount = nums.filter((n) => n < lower || n > upper).length;
          }
        }

        if (nums.length >= 2 && nums[0] !== 0) {
          trendPct = ((nums[nums.length - 1] - nums[0]) / Math.abs(nums[0])) * 100;
        }
      }
    }

    columns.push({
      name: header,
      key: normalizeHeader(header),
      type,
      nonNullCount: nonNullValues.length,
      nullCount,
      uniqueCount,
      sum,
      avg,
      min,
      max,
      negativeCount,
      outlierCount,
      outlierBounds,
      detectedCurrencySymbol: currencySymbol,
      sampleValues,
      trendPct,
    });
  }

  const rows: Record<string, CellValue>[] = filteredDataRows.map((_, rowIdx) => {
    const obj: Record<string, CellValue> = {};
    for (let colIdx = 0; colIdx < headers.length; colIdx++) {
      obj[headers[colIdx]] = columnNormalizedArrays[colIdx][rowIdx] ?? null;
    }
    return obj;
  });

  const completeness = totalCells > 0 ? (nonNullCells / totalCells) * 100 : 100;
  const unnamedColumns = headers.filter((h) => /^Column \d+$/.test(h)).length;
  const totalOutliers = columns.reduce((acc, c) => acc + c.outlierCount, 0);
  const qualityPenalty = unnamedColumns * 6 + Math.min(12, totalOutliers * 1.5) + (skippedTitleRows.length > 0 ? 0 : 0);
  const dataQualityScore = Math.max(25, Math.min(100, Math.round(completeness - qualityPenalty)));

  const qualityIssues: string[] = [];
  if (skippedTitleRows.length > 0) {
    qualityIssues.push(`Skipped ${skippedTitleRows.length} title banner row${skippedTitleRows.length > 1 ? 's' : ''} above the table header.`);
  }
  const missingCols = columns.filter((c) => c.nullCount > 0);
  if (missingCols.length > 0) {
    qualityIssues.push(`${missingCols.reduce((a, c) => a + c.nullCount, 0)} missing value(s) across ${missingCols.length} column(s).`);
  }
  if (unnamedColumns > 0) {
    qualityIssues.push(`${unnamedColumns} column header(s) were blank and auto-labeled.`);
  }
  if (totalOutliers > 0) {
    qualityIssues.push(`${totalOutliers} statistical outlier(s) flagged via IQR bounds.`);
  }

  let detectedCurrency: 'USD' | 'INR' | 'EUR' | null = null;
  if (currencyVotes.INR > currencyVotes.USD && currencyVotes.INR >= currencyVotes.EUR && currencyVotes.INR > 0) {
    detectedCurrency = 'INR';
  } else if (currencyVotes.EUR > currencyVotes.USD && currencyVotes.EUR > 0) {
    detectedCurrency = 'EUR';
  } else if (currencyVotes.USD > 0) {
    detectedCurrency = 'USD';
  }

  const { role, confidence } = classifySheetHeuristic(name, headers, false, false);

  return {
    name,
    index,
    isEmpty: false,
    isTextOnly: false,
    isIgnored: false,
    rawRowCount: matrix.length,
    detectedHeaderRowIndex: headerIndex,
    mergedHeaderRowsCount,
    skippedTitleRows,
    rowCount: rows.length,
    columnCount: headers.length,
    headers,
    columns,
    rows,
    textNotes: [],
    dataQualityScore,
    qualityIssues:
      mergedHeaderRowsCount > 1
        ? [`Flattened ${mergedHeaderRowsCount}-row merged headers into compound column labels.`, ...qualityIssues]
        : qualityIssues,
    detectedCurrency,
    role,
    roleConfidence: confidence,
    appliedOverride: override,
  };
}

export function detectCrossSheetRelationships(sheets: ParsedSheet[]): CrossSheetRelationship[] {
  const dataSheets = sheets.filter((s) => !s.isEmpty && !s.isTextOnly && !s.isIgnored);
  const relationships: CrossSheetRelationship[] = [];

  for (let i = 0; i < dataSheets.length; i++) {
    for (let j = i + 1; j < dataSheets.length; j++) {
      const a = dataSheets[i];
      const b = dataSheets[j];

      const sharedCols: string[] = [];
      let overlapSampleCount = 0;

      for (const colA of a.columns) {
        const matchB = b.columns.find((cb) => cb.key === colA.key);
        if (!matchB) continue;
        const isInteresting =
          SHARED_KEY_CANDIDATES.includes(colA.key) ||
          colA.type === 'date' ||
          colA.type === 'category' ||
          /id|code|sku|month|period|dept|department|account|category|region/.test(colA.key);
        if (isInteresting) {
          sharedCols.push(colA.name);
          const valsA = new Set(a.rows.map((r) => String(r[colA.name] ?? '')).filter(Boolean));
          const valsB = new Set(b.rows.map((r) => String(r[matchB.name] ?? '')).filter(Boolean));
          let localOverlap = 0;
          valsA.forEach((v) => {
            if (valsB.has(v)) localOverlap++;
          });
          overlapSampleCount = Math.max(overlapSampleCount, localOverlap);
        }
      }

      if (sharedCols.length > 0) {
        const hasPeriod = sharedCols.some((c) => /date|month|period|quarter|year/i.test(c));
        const hasMetric = sharedCols.some((c) => /actual|budget|variance|amount|revenue|total/i.test(c));
        const hasEntity = sharedCols.some((c) => /account|sku|id|code|entity/i.test(c));

        const relationshipType: CrossSheetRelationship['relationshipType'] = hasMetric
          ? 'metric_comparison'
          : hasPeriod
          ? 'period_alignment'
          : hasEntity
          ? 'entity_key'
          : 'dimension_link';

        relationships.push({
          id: `${a.name}__${b.name}`,
          sheetA: a.name,
          sheetB: b.name,
          sharedColumns: sharedCols,
          relationshipType,
          description: `Linked via ${sharedCols.join(', ')}${overlapSampleCount > 0 ? ` (${overlapSampleCount} matching values)` : ''}.`,
          overlapSampleCount,
        });
      }
    }
  }

  return relationships;
}

function findColumn(sheet: ParsedSheet | undefined, pattern: RegExp): ColumnStats | undefined {
  if (!sheet) return undefined;
  return sheet.columns.find((c) => pattern.test(c.key) && (c.type === 'currency' || c.type === 'number'));
}

function findDimensionColumn(sheet: ParsedSheet | undefined, pattern: RegExp): ColumnStats | undefined {
  if (!sheet) return undefined;
  return sheet.columns.find((c) => pattern.test(c.key) && (c.type === 'category' || c.type === 'text' || c.type === 'date'));
}

function aggregateByCategory(
  sheet: ParsedSheet | undefined,
  categoryCol: string | undefined,
  valueCol: string | undefined,
  budgetCol?: string | undefined
): CategoryBreakdownItem[] {
  if (!sheet || !categoryCol || !valueCol) return [];
  const totals = new Map<string, { value: number; budget: number }>();

  for (const row of sheet.rows) {
    const label = String(row[categoryCol] ?? 'Unspecified').trim() || 'Unspecified';
    const rawVal = row[valueCol];
    const val = typeof rawVal === 'number' && Number.isFinite(rawVal) ? rawVal : 0;
    const rawBud = budgetCol ? row[budgetCol] : null;
    const bud = typeof rawBud === 'number' && Number.isFinite(rawBud) ? rawBud : 0;
    const curr = totals.get(label) ?? { value: 0, budget: 0 };
    totals.set(label, { value: curr.value + val, budget: curr.budget + bud });
  }

  const grandTotal = Array.from(totals.values()).reduce((a, b) => a + Math.abs(b.value), 0);

  return Array.from(totals.entries())
    .map(([name, entry]) => ({
      name,
      value: Number(entry.value.toFixed(2)),
      budget: budgetCol ? Number(entry.budget.toFixed(2)) : undefined,
      variance: budgetCol ? Number((entry.value - entry.budget).toFixed(2)) : undefined,
      sharePct: grandTotal > 0 ? Number(((Math.abs(entry.value) / grandTotal) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
}

export function computeFinancialMetrics(sheets: ParsedSheet[]): {
  financials: FinancialMetrics;
  reconciliationAlerts: ReconciliationAlert[];
  kpis: ExecutiveKPI[];
} {
  const dataSheets = sheets.filter((s) => !s.isEmpty && !s.isTextOnly && !s.isIgnored);

  const revenueSheet =
    dataSheets.find((s) => Boolean(s.appliedOverride?.revenueColumn || s.appliedOverride?.creditColumn)) ??
    dataSheets.find((s) => s.role === 'Sales Ledger' || s.role === 'Income Statement / P&L') ??
    dataSheets.find((s) => s.columns.some((c) => /revenue|sales/.test(c.key) && c.sum !== null));

  const expenseSheet =
    dataSheets.find((s) => Boolean(s.appliedOverride?.expenseColumn || s.appliedOverride?.debitColumn)) ??
    dataSheets.find((s) => s.role === 'Expense Detail') ??
    dataSheets.find((s) => s.role === 'Income Statement / P&L' && s !== revenueSheet) ??
    dataSheets.find((s) => s.columns.some((c) => /expense|opex|spend/.test(c.key) && c.sum !== null));

  const balanceSheet =
    dataSheets.find((s) => s.role === 'Balance Sheet') ??
    dataSheets.find((s) => s.name.toLowerCase().includes('balance'));

  const cashFlowSheet =
    dataSheets.find((s) => s.role === 'Cash Flow') ??
    dataSheets.find((s) => s.name.toLowerCase().includes('cash'));

  const budgetSheet =
    dataSheets.find((s) => /budget|bva/i.test(s.name)) ??
    dataSheets.find((s) => s.role === 'Budget vs. Actual');

  const pickByName = (sheet: ParsedSheet | undefined, colName: string | undefined): ColumnStats | undefined =>
    sheet && colName ? sheet.columns.find((c) => c.name === colName && (c.type === 'currency' || c.type === 'number')) : undefined;

  const pickDimByName = (sheet: ParsedSheet | undefined, colName: string | undefined): ColumnStats | undefined =>
    sheet && colName ? sheet.columns.find((c) => c.name === colName) : undefined;

  // Revenue / COGS / Gross Profit (honoring manual Revenue or Credit column overrides)
  const revCol =
    pickByName(revenueSheet, revenueSheet?.appliedOverride?.revenueColumn) ??
    pickByName(revenueSheet, revenueSheet?.appliedOverride?.creditColumn) ??
    findColumn(revenueSheet, /\b(revenue|sales|total sales|turnover|credit)\b/);
  const cogsCol = findColumn(revenueSheet, /\b(cogs|cost of goods|direct cost|cost)\b/);
  const grossProfitCol = findColumn(revenueSheet, /\b(gross profit)\b/);

  const totalRevenue = revCol?.sum ?? null;
  const totalCogs = cogsCol?.sum ?? null;
  const grossProfit =
    grossProfitCol?.sum ??
    (totalRevenue !== null && totalCogs !== null ? totalRevenue - totalCogs : null);
  const grossMarginPct =
    totalRevenue !== null && totalRevenue !== 0 && grossProfit !== null
      ? (grossProfit / totalRevenue) * 100
      : null;

  // Expenses (honoring manual Expense or Debit column overrides)
  const expActualCol =
    pickByName(expenseSheet, expenseSheet?.appliedOverride?.expenseColumn) ??
    pickByName(expenseSheet, expenseSheet?.appliedOverride?.debitColumn) ??
    findColumn(expenseSheet, /\b(actual|expense|amount|spend|cost|debit|total)\b/) ??
    findColumn(revenueSheet, /\b(opex|operating expense|expenses?)\b/);
  const totalExpenses = expActualCol?.sum ?? null;

  const operatingIncome =
    grossProfit !== null && totalExpenses !== null
      ? grossProfit - totalExpenses
      : totalRevenue !== null && totalExpenses !== null
      ? totalRevenue - totalExpenses
      : null;
  const operatingMarginPct =
    totalRevenue !== null && totalRevenue !== 0 && operatingIncome !== null
      ? (operatingIncome / totalRevenue) * 100
      : null;

  const netIncome = operatingIncome;
  const netMarginPct = operatingMarginPct;

  // Balance Sheet ratios
  let totalAssets: number | null = null;
  let currentAssets: number | null = null;
  let totalLiabilities: number | null = null;
  let currentLiabilities: number | null = null;
  let totalEquity: number | null = null;
  const balanceSheetSummary: FinancialMetrics['balanceSheetSummary'] = [];

  if (balanceSheet) {
    const labelCol =
      findDimensionColumn(balanceSheet, /\b(account|item|line item|description|name)\b/) ??
      balanceSheet.columns.find((c) => c.type === 'text' || c.type === 'category');
    const sectionCol = findDimensionColumn(balanceSheet, /\b(section|type|group|classification)\b/);
    const categoryCol = findDimensionColumn(balanceSheet, /\b(category|sub.?category|class)\b/);
    const periodCols = balanceSheet.columns.filter((c) => c.type === 'currency' || c.type === 'number');
    const latestCol = periodCols[periodCols.length - 1];

    if (labelCol && latestCol) {
      let aSum = 0;
      let caSum = 0;
      let lSum = 0;
      let clSum = 0;
      let eSum = 0;

      for (const row of balanceSheet.rows) {
        const label = String(row[labelCol.name] ?? '').trim();
        const section = sectionCol ? String(row[sectionCol.name] ?? '').trim() : '';
        const cat = categoryCol ? String(row[categoryCol.name] ?? '').trim() : '';
        const latestVal = typeof row[latestCol.name] === 'number' ? (row[latestCol.name] as number) : 0;

        if (!label) continue;
        const combined = `${section} ${cat} ${label}`.toLowerCase();

        if (/\basset/.test(combined)) {
          aSum += latestVal;
          if (/current/.test(combined) && !/non.?current/.test(combined)) {
            caSum += latestVal;
          }
        } else if (/\bliabilit|\bdebt|\bpayable/.test(combined)) {
          lSum += latestVal;
          if (/current/.test(combined) && !/non.?current/.test(combined)) {
            clSum += latestVal;
          }
        } else if (/\bequity|\bretained|\bcapital/.test(combined)) {
          eSum += latestVal;
        }

        const q1 = periodCols[0] && typeof row[periodCols[0].name] === 'number' ? (row[periodCols[0].name] as number) : undefined;
        const q2 = periodCols[1] && typeof row[periodCols[1].name] === 'number' ? (row[periodCols[1].name] as number) : undefined;
        const q3 = periodCols[2] && typeof row[periodCols[2].name] === 'number' ? (row[periodCols[2].name] as number) : undefined;
        const q4 = periodCols[3] && typeof row[periodCols[3].name] === 'number' ? (row[periodCols[3].name] as number) : undefined;

        balanceSheetSummary.push({
          label,
          q1,
          q2,
          q3,
          q4,
          latest: latestVal,
          section: section || cat || 'Other',
        });
      }

      if (aSum !== 0) totalAssets = aSum;
      if (caSum !== 0) currentAssets = caSum;
      if (lSum !== 0) totalLiabilities = lSum;
      if (clSum !== 0) currentLiabilities = clSum;
      if (eSum !== 0) totalEquity = eSum;
    }
  }

  const currentRatio =
    currentAssets !== null && currentLiabilities !== null && currentLiabilities > 0
      ? currentAssets / currentLiabilities
      : null;
  const debtToEquity =
    totalLiabilities !== null && totalEquity !== null && totalEquity !== 0
      ? totalLiabilities / totalEquity
      : null;
  const workingCapital =
    currentAssets !== null && currentLiabilities !== null
      ? currentAssets - currentLiabilities
      : null;

  // Cash Flow
  let operatingCashFlow: number | null = null;
  let investingCashFlow: number | null = null;
  let financingCashFlow: number | null = null;
  let netCashFlow: number | null = null;
  let cashFlowBySection: CategoryBreakdownItem[] = [];

  if (cashFlowSheet) {
    const cfAmtCol = findColumn(cashFlowSheet, /\b(amount|cash flow|net cash|value|actual)\b/);
    const cfSecCol = findDimensionColumn(cashFlowSheet, /\b(section|activity|activities|category|type)\b/);
    if (cfAmtCol) {
      netCashFlow = cfAmtCol.sum;
      if (cfSecCol) {
        cashFlowBySection = aggregateByCategory(cashFlowSheet, cfSecCol.name, cfAmtCol.name);
        for (const item of cashFlowBySection) {
          const lower = item.name.toLowerCase();
          if (lower.includes('operat')) operatingCashFlow = (operatingCashFlow ?? 0) + item.value;
          else if (lower.includes('invest')) investingCashFlow = (investingCashFlow ?? 0) + item.value;
          else if (lower.includes('financ')) financingCashFlow = (financingCashFlow ?? 0) + item.value;
        }
      }
    }
  }

  // Budget vs Actual
  let totalBudget: number | null = null;
  let totalActual: number | null = null;
  let varianceByCategory: CategoryBreakdownItem[] = [];

  if (budgetSheet) {
    const budCol = findColumn(budgetSheet, /\b(budget|plan|target|forecast)\b/);
    const actCol = findColumn(budgetSheet, /\b(actual|realized|achieved)\b/);
    const catCol =
      findDimensionColumn(budgetSheet, /\b(department|category|metric|line item|account)\b/) ??
      budgetSheet.columns.find((c) => c.type === 'category');

    totalBudget = budCol?.sum ?? null;
    totalActual = actCol?.sum ?? null;
    if (catCol && actCol && budCol) {
      varianceByCategory = aggregateByCategory(budgetSheet, catCol.name, actCol.name, budCol.name);
    }
  } else if (expenseSheet) {
    const budCol = findColumn(expenseSheet, /\b(budget|plan|target)\b/);
    const actCol = findColumn(expenseSheet, /\b(actual|amount|spend|expense)\b/);
    const catCol = findDimensionColumn(expenseSheet, /\b(category|department|vendor)\b/);
    totalBudget = budCol?.sum ?? null;
    totalActual = actCol?.sum ?? null;
    if (catCol && actCol && budCol) {
      varianceByCategory = aggregateByCategory(expenseSheet, catCol.name, actCol.name, budCol.name);
    }
  }

  const budgetVariance =
    totalActual !== null && totalBudget !== null ? totalActual - totalBudget : null;
  const budgetVariancePct =
    budgetVariance !== null && totalBudget !== null && totalBudget !== 0
      ? (budgetVariance / Math.abs(totalBudget)) * 100
      : null;

  // Expense Breakdown & Revenue Segmentation (honoring manual Category/Entity overrides)
  const expCatCol =
    pickDimByName(expenseSheet, expenseSheet?.appliedOverride?.categoryColumn) ??
    pickDimByName(expenseSheet, expenseSheet?.appliedOverride?.entityColumn) ??
    findDimensionColumn(expenseSheet, /\b(category|department|vendor|type|account)\b/) ??
    expenseSheet?.columns.find((c) => c.type === 'category');
  const expBudCol = findColumn(expenseSheet, /\b(budget|plan)\b/);
  const expenseBreakdown = aggregateByCategory(expenseSheet, expCatCol?.name, expActualCol?.name, expBudCol?.name);

  const revSegCol =
    pickDimByName(revenueSheet, revenueSheet?.appliedOverride?.entityColumn) ??
    pickDimByName(revenueSheet, revenueSheet?.appliedOverride?.categoryColumn) ??
    findDimensionColumn(revenueSheet, /\b(product line|product|region|channel|department|category|segment)\b/) ??
    revenueSheet?.columns.find((c) => c.type === 'category');
  const revenueBySegment = aggregateByCategory(revenueSheet, revSegCol?.name, revCol?.name);

  // Unified Monthly Time Series across sheets (preferring Month over raw ISO Date and merging Jan..Dec)
  const seriesMap = new Map<string, MonthlySeriesPoint>();
  const ensurePeriod = (rawLabel: string): MonthlySeriesPoint | null => {
    const key = normalizeMonthBucket(rawLabel);
    if (!key) return null;
    let entry = seriesMap.get(key);
    if (!entry) {
      entry = {
        period: key,
        revenue: 0,
        expenses: 0,
        cogs: 0,
        grossProfit: 0,
        netProfit: 0,
        budget: 0,
        actual: 0,
        cashFlow: 0,
      };
      seriesMap.set(key, entry);
    }
    return entry;
  };

  const findBestPeriodCol = (sheet: ParsedSheet | undefined): ColumnStats | undefined => {
    if (!sheet) return undefined;
    return (
      pickDimByName(sheet, sheet.appliedOverride?.dateColumn) ??
      findDimensionColumn(sheet, /\bmonth\b/) ??
      findDimensionColumn(sheet, /\bperiod\b/) ??
      findDimensionColumn(sheet, /\bdate\b/) ??
      findDimensionColumn(sheet, /\bquarter\b/)
    );
  };

  if (revenueSheet && revCol) {
    const pCol = findBestPeriodCol(revenueSheet);
    if (pCol) {
      for (const row of revenueSheet.rows) {
        const p = String(row[pCol.name] ?? '').trim();
        const entry = ensurePeriod(p);
        if (!entry) continue;
        entry.revenue += typeof row[revCol.name] === 'number' ? (row[revCol.name] as number) : 0;
        if (cogsCol) entry.cogs += typeof row[cogsCol.name] === 'number' ? (row[cogsCol.name] as number) : 0;
      }
    }
  }

  if (expenseSheet && expActualCol) {
    const pCol = findBestPeriodCol(expenseSheet);
    if (pCol) {
      for (const row of expenseSheet.rows) {
        const p = String(row[pCol.name] ?? '').trim();
        const entry = ensurePeriod(p);
        if (!entry) continue;
        entry.expenses += typeof row[expActualCol.name] === 'number' ? (row[expActualCol.name] as number) : 0;
      }
    }
  }

  if (budgetSheet) {
    const pCol = findBestPeriodCol(budgetSheet);
    const budCol = findColumn(budgetSheet, /\b(budget|plan|target)\b/);
    const actCol = findColumn(budgetSheet, /\b(actual|realized)\b/);
    if (pCol) {
      for (const row of budgetSheet.rows) {
        const p = String(row[pCol.name] ?? '').trim();
        const entry = ensurePeriod(p);
        if (!entry) continue;
        if (budCol) entry.budget += typeof row[budCol.name] === 'number' ? (row[budCol.name] as number) : 0;
        if (actCol) entry.actual += typeof row[actCol.name] === 'number' ? (row[actCol.name] as number) : 0;
      }
    }
  }

  if (cashFlowSheet) {
    const pCol = findBestPeriodCol(cashFlowSheet);
    const cfAmtCol = findColumn(cashFlowSheet, /\b(amount|cash flow|net cash|value)\b/);
    if (pCol && cfAmtCol) {
      for (const row of cashFlowSheet.rows) {
        const p = String(row[pCol.name] ?? '').trim();
        const entry = ensurePeriod(p);
        if (!entry) continue;
        entry.cashFlow += typeof row[cfAmtCol.name] === 'number' ? (row[cfAmtCol.name] as number) : 0;
      }
    }
  }

  const monthlySeries = Array.from(seriesMap.values())
    .map((pt) => ({
      ...pt,
      revenue: Number(pt.revenue.toFixed(2)),
      expenses: Number(pt.expenses.toFixed(2)),
      cogs: Number(pt.cogs.toFixed(2)),
      grossProfit: Number((pt.revenue - pt.cogs).toFixed(2)),
      netProfit: Number((pt.revenue - pt.cogs - pt.expenses).toFixed(2)),
      budget: Number(pt.budget.toFixed(2)),
      actual: Number(pt.actual.toFixed(2)),
      cashFlow: Number(pt.cashFlow.toFixed(2)),
    }))
    .sort((a, b) => periodSortKey(a.period) - periodSortKey(b.period));

  // Cross-sheet reconciliation checks
  const reconciliationAlerts: ReconciliationAlert[] = [];

  if (revenueSheet && budgetSheet && totalRevenue !== null) {
    const metricCol =
      findDimensionColumn(budgetSheet, /\bmetric\b/) ??
      findDimensionColumn(budgetSheet, /\b(line item|account|category)\b/);
    const actCol = findColumn(budgetSheet, /\b(actual|realized)\b/);
    if (metricCol && actCol) {
      const budgetRevSum = budgetSheet.rows
        .filter((r) => /revenue|sales/i.test(String(r[metricCol.name] ?? '')))
        .reduce((acc, r) => acc + (typeof r[actCol.name] === 'number' ? (r[actCol.name] as number) : 0), 0);
      if (budgetRevSum > 0) {
        const diff = totalRevenue - budgetRevSum;
        const diffPct = (diff / budgetRevSum) * 100;
        if (Math.abs(diffPct) >= 0.25) {
          reconciliationAlerts.push({
            id: 'rev-vs-budget-actual',
            title: 'Revenue Total Variance Between Ledger & Budget Sheet',
            sheetA: revenueSheet.name,
            metricA: revCol?.name ?? 'Revenue',
            valueA: totalRevenue,
            sheetB: budgetSheet.name,
            metricB: 'Actual (Revenue rows)',
            valueB: budgetRevSum,
            difference: diff,
            differencePct: diffPct,
            severity: Math.abs(diffPct) > 5 ? 'critical' : 'warning',
            note: `Reported revenue differs by ${diffPct.toFixed(2)}% across worksheets. Verify timing cutoffs, refunds, or intercompany adjustments.`,
          });
        }
      }
    }
  }

  if (expenseSheet && budgetSheet && totalExpenses !== null) {
    const metricCol =
      findDimensionColumn(budgetSheet, /\bmetric\b/) ??
      findDimensionColumn(budgetSheet, /\b(line item|account|category)\b/);
    const actCol = findColumn(budgetSheet, /\b(actual|realized)\b/);
    if (metricCol && actCol) {
      const budgetExpSum = budgetSheet.rows
        .filter((r) => /expense|opex|operating/i.test(String(r[metricCol.name] ?? '')))
        .reduce((acc, r) => acc + (typeof r[actCol.name] === 'number' ? (r[actCol.name] as number) : 0), 0);
      if (budgetExpSum > 0) {
        const diff = totalExpenses - budgetExpSum;
        const diffPct = (diff / budgetExpSum) * 100;
        if (Math.abs(diffPct) >= 0.25) {
          reconciliationAlerts.push({
            id: 'exp-vs-budget-actual',
            title: 'Expense Total Mismatch Between Detail & Budget Sheet',
            sheetA: expenseSheet.name,
            metricA: expActualCol?.name ?? 'Actual Expenses',
            valueA: totalExpenses,
            sheetB: budgetSheet.name,
            metricB: 'Actual (Expense rows)',
            valueB: budgetExpSum,
            difference: diff,
            differencePct: diffPct,
            severity: Math.abs(diffPct) > 5 ? 'critical' : 'warning',
            note: `Expense detail sheet differs from budget actuals by ${diffPct.toFixed(2)}%. Check accrued expenses or unposted invoices.`,
          });
        }
      }
    }
  }

  if (totalAssets !== null && totalLiabilities !== null && totalEquity !== null) {
    const rhs = totalLiabilities + totalEquity;
    const diff = totalAssets - rhs;
    const diffPct = totalAssets !== 0 ? (diff / totalAssets) * 100 : 0;
    if (Math.abs(diffPct) >= 0.1) {
      reconciliationAlerts.push({
        id: 'bs-accounting-identity',
        title: 'Balance Sheet Equation Check (Assets vs. Liabilities + Equity)',
        sheetA: balanceSheet?.name ?? 'Balance Sheet',
        metricA: 'Total Assets',
        valueA: totalAssets,
        sheetB: balanceSheet?.name ?? 'Balance Sheet',
        metricB: 'Liabilities + Equity',
        valueB: rhs,
        difference: diff,
        differencePct: diffPct,
        severity: Math.abs(diffPct) > 1 ? 'critical' : 'info',
        note: 'Assets should equal Liabilities plus Equity. Review classification tags or missing retained earnings rows.',
      });
    }
  }

  const hasFinancialData =
    totalRevenue !== null ||
    totalExpenses !== null ||
    totalAssets !== null ||
    netCashFlow !== null ||
    totalBudget !== null;

  // Build top KPIs deterministically
  const kpis: ExecutiveKPI[] = [];
  if (totalRevenue !== null && revenueSheet) {
    kpis.push({
      label: 'Total Revenue',
      value: totalRevenue,
      formattedType: 'currency',
      subtitle: `${revenueSheet.name} · ${revenueSheet.rowCount} rows`,
      sentiment: 'positive',
      sourceSheet: revenueSheet.name,
      delta: grossMarginPct !== null ? `${grossMarginPct.toFixed(1)}% gross margin` : undefined,
    });
  }
  if (totalExpenses !== null && expenseSheet) {
    kpis.push({
      label: 'Operating Expenses',
      value: totalExpenses,
      formattedType: 'currency',
      subtitle: `${expenseSheet.name} · ${expenseSheet.rowCount} rows`,
      sentiment: 'negative',
      sourceSheet: expenseSheet.name,
      delta: totalRevenue && totalRevenue > 0 ? `${((totalExpenses / totalRevenue) * 100).toFixed(1)}% of revenue` : undefined,
    });
  }
  if (netIncome !== null) {
    kpis.push({
      label: 'Operating / Net Profit',
      value: netIncome,
      formattedType: 'currency',
      subtitle: netMarginPct !== null ? `${netMarginPct.toFixed(1)}% operating margin` : 'Derived P&L metric',
      sentiment: netIncome >= 0 ? 'positive' : 'negative',
      sourceSheet: revenueSheet?.name ?? expenseSheet?.name ?? 'Combined',
    });
  }
  if (netCashFlow !== null && cashFlowSheet) {
    kpis.push({
      label: 'Net Cash Flow',
      value: netCashFlow,
      formattedType: 'currency',
      subtitle: `${cashFlowSheet.name} · Net change`,
      sentiment: netCashFlow >= 0 ? 'positive' : 'negative',
      sourceSheet: cashFlowSheet.name,
    });
  }
  if (currentRatio !== null && balanceSheet && kpis.length < 4) {
    kpis.push({
      label: 'Current Ratio',
      value: currentRatio,
      formattedType: 'ratio',
      subtitle: `${balanceSheet.name} · Liquidity`,
      sentiment: currentRatio >= 1.5 ? 'positive' : currentRatio >= 1 ? 'neutral' : 'negative',
      sourceSheet: balanceSheet.name,
    });
  }

  // Fallback KPIs for arbitrary non-financial workbooks
  if (kpis.length === 0) {
    for (const s of dataSheets) {
      const firstNum = s.columns.find((c) => c.sum !== null && (c.type === 'currency' || c.type === 'number'));
      if (firstNum && firstNum.sum !== null) {
        kpis.push({
          label: firstNum.name,
          value: firstNum.sum,
          formattedType: firstNum.type === 'currency' ? 'currency' : 'number',
          subtitle: `${s.name} · Total across ${s.rowCount} rows`,
          sentiment: firstNum.sum >= 0 ? 'neutral' : 'negative',
          sourceSheet: s.name,
        });
      }
      if (kpis.length >= 4) break;
    }
  }

  return {
    financials: {
      hasFinancialData,
      totalRevenue,
      totalCogs,
      grossProfit,
      grossMarginPct,
      totalExpenses,
      operatingIncome,
      operatingMarginPct,
      netIncome,
      netMarginPct,
      totalAssets,
      currentAssets,
      totalLiabilities,
      currentLiabilities,
      totalEquity,
      currentRatio,
      debtToEquity,
      workingCapital,
      operatingCashFlow,
      investingCashFlow,
      financingCashFlow,
      netCashFlow,
      totalBudget,
      totalActual,
      budgetVariance,
      budgetVariancePct,
      monthlySeries,
      expenseBreakdown,
      revenueBySegment,
      varianceByCategory,
      cashFlowBySection,
      balanceSheetSummary,
      sourceSheets: {
        revenue: revenueSheet?.name ?? null,
        expenses: expenseSheet?.name ?? null,
        balanceSheet: balanceSheet?.name ?? null,
        cashFlow: cashFlowSheet?.name ?? null,
        budget: budgetSheet?.name ?? null,
      },
    },
    reconciliationAlerts,
    kpis,
  };
}

function assembleWorkbook(
  rawSources: RawSheetSource[],
  fileName: string,
  fileSizeBytes: number,
  mappingConfig?: WorkbookMappingConfig
): ParsedWorkbook {
  const sheets: ParsedSheet[] = rawSources.map((src) =>
    parseSheetFromMatrix(
      src.name,
      src.index,
      src.matrix,
      src.merges,
      mappingConfig?.[src.name]
    )
  );

  const activeSheets = sheets.filter((s) => !s.isIgnored);
  const currencyTallies: Record<'USD' | 'INR' | 'EUR', number> = { USD: 0, INR: 0, EUR: 0 };
  for (const s of activeSheets) {
    if (s.detectedCurrency) currencyTallies[s.detectedCurrency]++;
  }
  const detectedCurrency: 'USD' | 'INR' | 'EUR' =
    currencyTallies.INR > currencyTallies.USD && currencyTallies.INR >= currencyTallies.EUR
      ? 'INR'
      : currencyTallies.EUR > currencyTallies.USD
      ? 'EUR'
      : 'USD';

  const relationships = detectCrossSheetRelationships(activeSheets);
  const { financials, reconciliationAlerts, kpis } = computeFinancialMetrics(activeSheets);

  const nonEmptySheets = activeSheets.filter((s) => !s.isEmpty);
  const totalRows = activeSheets.reduce((acc, s) => acc + s.rowCount, 0);
  const totalColumns = activeSheets.reduce((acc, s) => acc + s.columnCount, 0);
  const averageQualityScore =
    nonEmptySheets.length > 0
      ? Math.round(nonEmptySheets.reduce((acc, s) => acc + s.dataQualityScore, 0) / nonEmptySheets.length)
      : 0;

  return {
    fileName,
    fileSizeBytes,
    parsedAt: new Date().toISOString(),
    detectedCurrency,
    sheetCount: sheets.length,
    totalRows,
    totalColumns,
    averageQualityScore,
    sheets,
    rawSources,
    mappingConfig,
    relationships,
    reconciliationAlerts,
    financials,
    kpis,
  };
}

export function parseWorkbookBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  fileSizeBytes = 0,
  mappingConfig?: WorkbookMappingConfig
): ParsedWorkbook {
  const wb = XLSX.read(buffer, {
    type: 'array',
    cellDates: false,
    cellFormula: false, // Read cached calculated values rather than raw formula strings
    cellNF: true,
    cellText: true,
  });

  const rawSources: RawSheetSource[] = wb.SheetNames.map((sheetName, idx) => {
    const ws = wb.Sheets[sheetName];
    const { matrix, merges } = extractWorksheetMatrix(ws);
    return { name: sheetName, index: idx, matrix, merges };
  });

  return assembleWorkbook(rawSources, fileName, fileSizeBytes, mappingConfig);
}

/**
 * Re-runs deterministic parsing, KPIs, charts, and cross-sheet summaries immediately
 * using updated manual header rows, column assignments, and ignored-sheet toggles.
 */
export function reparseWorkbookWithMappings(
  workbook: ParsedWorkbook,
  mappingConfig: WorkbookMappingConfig
): ParsedWorkbook {
  if (!workbook.rawSources) return workbook;
  return assembleWorkbook(
    workbook.rawSources,
    workbook.fileName,
    workbook.fileSizeBytes,
    mappingConfig
  );
}

export function buildCompactPayload(workbook: ParsedWorkbook): CompactWorkbookPayload {
  return {
    fileName: workbook.fileName,
    detectedCurrency: workbook.detectedCurrency,
    sheetCount: workbook.sheetCount,
    totalRows: workbook.totalRows,
    sheets: workbook.sheets.map((s) => ({
      name: s.name,
      rowCount: s.rowCount,
      columnCount: s.columnCount,
      isEmpty: s.isEmpty,
      isTextOnly: s.isTextOnly,
      heuristicRole: s.role,
      dataQualityScore: s.dataQualityScore,
      headers: s.headers.slice(0, 30),
      columns: s.columns.slice(0, 25).map((c) => ({
        name: c.name,
        type: c.type,
        sum: c.sum !== null ? Number(c.sum.toFixed(2)) : null,
        avg: c.avg !== null ? Number(c.avg.toFixed(2)) : null,
        min: c.min !== null ? Number(c.min.toFixed(2)) : null,
        max: c.max !== null ? Number(c.max.toFixed(2)) : null,
        nullCount: c.nullCount,
        negativeCount: c.negativeCount,
        outlierCount: c.outlierCount,
        trendPct: c.trendPct !== null ? Number(c.trendPct.toFixed(1)) : null,
      })),
      sampleRows: s.rows.slice(0, 5),
      textNotesPreview: s.textNotes.slice(0, 5),
    })),
    relationships: workbook.relationships.slice(0, 12).map((r) => ({
      sheetA: r.sheetA,
      sheetB: r.sheetB,
      sharedColumns: r.sharedColumns,
      description: r.description,
    })),
    reconciliationAlerts: workbook.reconciliationAlerts.map((a) => ({
      title: a.title,
      sheetA: a.sheetA,
      valueA: Number(a.valueA.toFixed(2)),
      sheetB: a.sheetB,
      valueB: Number(a.valueB.toFixed(2)),
      difference: Number(a.difference.toFixed(2)),
      differencePct: Number(a.differencePct.toFixed(2)),
      severity: a.severity,
    })),
    financialHighlights: {
      totalRevenue: workbook.financials.totalRevenue,
      totalCogs: workbook.financials.totalCogs,
      grossProfit: workbook.financials.grossProfit,
      grossMarginPct: workbook.financials.grossMarginPct,
      totalExpenses: workbook.financials.totalExpenses,
      operatingIncome: workbook.financials.operatingIncome,
      operatingMarginPct: workbook.financials.operatingMarginPct,
      netIncome: workbook.financials.netIncome,
      netMarginPct: workbook.financials.netMarginPct,
      currentRatio: workbook.financials.currentRatio,
      debtToEquity: workbook.financials.debtToEquity,
      workingCapital: workbook.financials.workingCapital,
      netCashFlow: workbook.financials.netCashFlow,
      budgetVariance: workbook.financials.budgetVariance,
      budgetVariancePct: workbook.financials.budgetVariancePct,
      topExpenses: workbook.financials.expenseBreakdown.slice(0, 5).map((e) => ({
        name: e.name,
        value: e.value,
        sharePct: e.sharePct,
      })),
      topRevenueSegments: workbook.financials.revenueBySegment.slice(0, 5).map((e) => ({
        name: e.name,
        value: e.value,
        sharePct: e.sharePct,
      })),
    },
  };
}

export function buildDeterministicFallbackAnalysis(
  workbook: ParsedWorkbook,
  reason?: string
): AIAnalysisResult {
  const f = workbook.financials;
  const curr = workbook.detectedCurrency;

  const healthRating: AIAnalysisResult['executiveSummary']['healthRating'] =
    f.netMarginPct !== null
      ? f.netMarginPct >= 15
        ? 'Strong'
        : f.netMarginPct >= 5
        ? 'Stable'
        : f.netMarginPct >= 0
        ? 'Watch'
        : 'Critical'
      : workbook.reconciliationAlerts.some((a) => a.severity === 'critical')
      ? 'Watch'
      : 'Stable';

  const trends: string[] = [];
  if (f.totalRevenue !== null) {
    trends.push(
      `Total revenue across ${f.sourceSheets.revenue ?? 'sales data'} reached ${formatCurrency(f.totalRevenue, curr, true)}${
        f.grossMarginPct !== null ? ` with a ${formatPercent(f.grossMarginPct)} gross margin` : ''
      }.`
    );
  }
  if (f.revenueBySegment.length > 0) {
    const top = f.revenueBySegment[0];
    trends.push(`Top revenue contributor is "${top.name}" at ${formatCurrency(top.value, curr, true)} (${top.sharePct}% share).`);
  }
  if (f.expenseBreakdown.length > 0) {
    const topExp = f.expenseBreakdown[0];
    trends.push(`Largest expense driver is "${topExp.name}" at ${formatCurrency(topExp.value, curr, true)} (${topExp.sharePct}% of total spend).`);
  }
  if (trends.length === 0) {
    trends.push(`Parsed ${workbook.sheetCount} worksheets totaling ${workbook.totalRows} data rows with an average quality score of ${workbook.averageQualityScore}%.`);
  }

  const anomalies: string[] = [];
  for (const s of workbook.sheets) {
    const outlierCols = s.columns.filter((c) => c.outlierCount > 0);
    if (outlierCols.length > 0) {
      anomalies.push(
        `${s.name}: ${outlierCols.map((c) => `${c.name} (${c.outlierCount})`).join(', ')} contain statistical outliers.`
      );
    }
    const nullCols = s.columns.filter((c) => c.nullCount > 0);
    if (nullCols.length > 0) {
      anomalies.push(`${s.name}: ${nullCols.reduce((a, c) => a + c.nullCount, 0)} missing value(s) detected.`);
    }
  }
  if (anomalies.length === 0) {
    anomalies.push('No major statistical outliers or missing-data clusters detected across numeric columns.');
  }

  const reconciliationNotes =
    workbook.reconciliationAlerts.length > 0
      ? workbook.reconciliationAlerts.map(
          (a) => `${a.title}: ${a.sheetA} (${formatCurrency(a.valueA, curr, true)}) vs. ${a.sheetB} (${formatCurrency(a.valueB, curr, true)}), delta ${formatCurrency(a.difference, curr, true)} (${a.differencePct.toFixed(2)}%).`
        )
      : workbook.relationships.length > 0
      ? [`Detected ${workbook.relationships.length} cross-sheet link(s) with no material total discrepancies.`]
      : ['No shared primary keys detected for automated cross-sheet balance reconciliation.'];

  const recommendations: string[] = [];
  if (workbook.reconciliationAlerts.length > 0) {
    recommendations.push('Audit the flagged cross-sheet variances in the Cross-Sheet Insights tab before board distribution.');
  }
  if (f.expenseBreakdown.length > 0) {
    recommendations.push(`Review vendor terms and allocation efficiency for "${f.expenseBreakdown[0].name}", which accounts for ${f.expenseBreakdown[0].sharePct}% of expenses.`);
  }
  if (f.currentRatio !== null) {
    recommendations.push(
      f.currentRatio >= 1.5
        ? `Maintain liquidity discipline — current ratio stands at ${f.currentRatio.toFixed(2)}x with ${formatCurrency(f.workingCapital, curr, true)} in working capital.`
        : `Prioritize short-term liquidity — current ratio is ${f.currentRatio.toFixed(2)}x, below the 1.50x comfort threshold.`
    );
  }
  recommendations.push('Use the Sheet Explorer to filter outlier rows and inspect underlying line items.');

  return {
    source: 'deterministic-fallback',
    fallbackReason: reason,
    sheetClassifications: workbook.sheets.map((s) => ({
      sheetName: s.name,
      role: s.role,
      summary: s.isEmpty
        ? 'Empty worksheet detected.'
        : s.isTextOnly
        ? `Contains ${s.textNotes.length} text note row(s).`
        : `${s.rowCount} rows × ${s.columnCount} columns classified as ${s.role}.`,
      keyMetricColumn: s.columns.find((c) => c.type === 'currency' || c.type === 'number')?.name,
    })),
    recommendedKpis: workbook.kpis.slice(0, 4).map((k) => ({
      label: k.label,
      sheetName: k.sourceSheet,
      columnName: k.label,
      rationale: k.subtitle,
    })),
    recommendedCharts: [],
    executiveSummary: {
      headline:
        f.totalRevenue !== null && f.operatingIncome !== null
          ? `${workbook.fileName} shows ${formatCurrency(f.totalRevenue, curr, true)} in revenue and ${formatCurrency(f.operatingIncome, curr, true)} operating profit (${formatPercent(f.operatingMarginPct)} margin).`
          : `Automated deterministic summary generated across ${workbook.sheetCount} worksheets (${workbook.totalRows} rows).`,
      financialHealth:
        f.hasFinancialData
          ? `Financial profile is rated ${healthRating} based on computed margins, balance sheet ratios, and cash flow coverage.`
          : 'This workbook appears operational or general-purpose; review per-sheet metrics for detailed performance trends.',
      healthRating,
      trends: trends.slice(0, 4),
      anomalies: anomalies.slice(0, 4),
      reconciliationNotes,
      recommendations: recommendations.slice(0, 4),
    },
  };
}
