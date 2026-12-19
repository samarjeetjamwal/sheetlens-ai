import { z } from 'zod';

export type ColumnType = 'currency' | 'number' | 'percentage' | 'date' | 'category' | 'text';

export type CurrencyCode = 'AUTO' | 'USD' | 'INR' | 'EUR';

export type SheetRole =
  | 'Income Statement / P&L'
  | 'Balance Sheet'
  | 'Cash Flow'
  | 'Sales Ledger'
  | 'Expense Detail'
  | 'Payroll'
  | 'Inventory'
  | 'Budget vs. Actual'
  | 'Notes / Text'
  | 'Empty Sheet'
  | 'General Data';

export type AnalysisStage =
  | 'idle'
  | 'reading'
  | 'detecting'
  | 'computing'
  | 'generating'
  | 'complete'
  | 'error';

export type NavTab =
  | 'overview'
  | 'financials'
  | 'scenarios'
  | 'explorer'
  | 'cross-sheet'
  | 'chat';

export interface ColumnStats {
  name: string;
  key: string;
  type: ColumnType;
  nonNullCount: number;
  nullCount: number;
  uniqueCount: number;
  sum: number | null;
  avg: number | null;
  min: number | null;
  max: number | null;
  negativeCount: number;
  outlierCount: number;
  outlierBounds: { lower: number; upper: number } | null;
  detectedCurrencySymbol: string | null;
  sampleValues: string[];
  trendPct: number | null;
}

export type CellValue = string | number | boolean | null;

export interface SheetMappingOverride {
  headerRowIndex: number; // 0-based index into rawMatrix
  ignored: boolean;
  dateColumn?: string;
  revenueColumn?: string;
  expenseColumn?: string;
  debitColumn?: string;
  creditColumn?: string;
  categoryColumn?: string;
  entityColumn?: string;
}

export type WorkbookMappingConfig = Record<string, SheetMappingOverride>;

export interface RawSheetSource {
  name: string;
  index: number;
  matrix: unknown[][];
  merges: { s: { r: number; c: number }; e: { r: number; c: number } }[];
}

export interface ParsedSheet {
  name: string;
  index: number;
  isEmpty: boolean;
  isTextOnly: boolean;
  isIgnored?: boolean;
  rawRowCount: number;
  detectedHeaderRowIndex: number;
  mergedHeaderRowsCount?: number;
  skippedTitleRows: string[];
  rowCount: number;
  columnCount: number;
  headers: string[];
  columns: ColumnStats[];
  rows: Record<string, CellValue>[];
  textNotes: string[];
  dataQualityScore: number;
  qualityIssues: string[];
  detectedCurrency: 'USD' | 'INR' | 'EUR' | null;
  role: SheetRole;
  roleConfidence: number;
  appliedOverride?: SheetMappingOverride;
}

export interface CrossSheetRelationship {
  id: string;
  sheetA: string;
  sheetB: string;
  sharedColumns: string[];
  relationshipType: 'period_alignment' | 'dimension_link' | 'entity_key' | 'metric_comparison';
  description: string;
  overlapSampleCount: number;
}

export interface ReconciliationAlert {
  id: string;
  title: string;
  sheetA: string;
  metricA: string;
  valueA: number;
  sheetB: string;
  metricB: string;
  valueB: number;
  difference: number;
  differencePct: number;
  severity: 'info' | 'warning' | 'critical';
  note: string;
}

export interface MonthlySeriesPoint {
  period: string;
  revenue: number;
  expenses: number;
  cogs: number;
  grossProfit: number;
  netProfit: number;
  budget: number;
  actual: number;
  cashFlow: number;
}

export interface CategoryBreakdownItem {
  name: string;
  value: number;
  budget?: number;
  variance?: number;
  sharePct: number;
}

export interface FinancialMetrics {
  hasFinancialData: boolean;
  totalRevenue: number | null;
  totalCogs: number | null;
  grossProfit: number | null;
  grossMarginPct: number | null;
  totalExpenses: number | null;
  operatingIncome: number | null;
  operatingMarginPct: number | null;
  netIncome: number | null;
  netMarginPct: number | null;
  totalAssets: number | null;
  currentAssets: number | null;
  totalLiabilities: number | null;
  currentLiabilities: number | null;
  totalEquity: number | null;
  currentRatio: number | null;
  debtToEquity: number | null;
  workingCapital: number | null;
  operatingCashFlow: number | null;
  investingCashFlow: number | null;
  financingCashFlow: number | null;
  netCashFlow: number | null;
  totalBudget: number | null;
  totalActual: number | null;
  budgetVariance: number | null;
  budgetVariancePct: number | null;
  monthlySeries: MonthlySeriesPoint[];
  expenseBreakdown: CategoryBreakdownItem[];
  revenueBySegment: CategoryBreakdownItem[];
  varianceByCategory: CategoryBreakdownItem[];
  cashFlowBySection: CategoryBreakdownItem[];
  balanceSheetSummary: { label: string; q1?: number; q2?: number; q3?: number; q4?: number; latest: number; section: string }[];
  sourceSheets: {
    revenue: string | null;
    expenses: string | null;
    balanceSheet: string | null;
    cashFlow: string | null;
    budget: string | null;
  };
}

export interface ExecutiveKPI {
  label: string;
  value: number;
  formattedType: 'currency' | 'percentage' | 'number' | 'ratio';
  subtitle: string;
  sentiment: 'positive' | 'negative' | 'neutral';
  sourceSheet: string;
  delta?: string;
}

export interface AIRecommendedChart {
  sheetName: string;
  chartType: 'line' | 'area' | 'bar' | 'pie';
  title: string;
  xColumn: string;
  yColumn: string;
  rationale: string;
}

export interface AIAnalysisResult {
  source: 'gemini' | 'deterministic-fallback';
  fallbackReason?: string;
  sheetClassifications: {
    sheetName: string;
    role: SheetRole;
    summary: string;
    keyMetricColumn?: string;
  }[];
  recommendedKpis: {
    label: string;
    sheetName: string;
    columnName: string;
    rationale: string;
  }[];
  recommendedCharts: AIRecommendedChart[];
  executiveSummary: {
    headline: string;
    financialHealth: string;
    healthRating: 'Strong' | 'Stable' | 'Watch' | 'Critical';
    trends: string[];
    anomalies: string[];
    reconciliationNotes: string[];
    recommendations: string[];
  };
}

export interface ParsedWorkbook {
  fileName: string;
  fileSizeBytes: number;
  parsedAt: string;
  detectedCurrency: 'USD' | 'INR' | 'EUR';
  sheetCount: number;
  totalRows: number;
  totalColumns: number;
  averageQualityScore: number;
  sheets: ParsedSheet[];
  rawSources?: RawSheetSource[];
  mappingConfig?: WorkbookMappingConfig;
  relationships: CrossSheetRelationship[];
  reconciliationAlerts: ReconciliationAlert[];
  financials: FinancialMetrics;
  kpis: ExecutiveKPI[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  referencedSheets?: string[];
  timestamp: string;
  isError?: boolean;
}

export const SheetRoleSchema = z.enum([
  'Income Statement / P&L',
  'Balance Sheet',
  'Cash Flow',
  'Sales Ledger',
  'Expense Detail',
  'Payroll',
  'Inventory',
  'Budget vs. Actual',
  'Notes / Text',
  'Empty Sheet',
  'General Data',
]);

export const AIAnalysisResponseSchema = z.object({
  sheetClassifications: z.array(
    z.object({
      sheetName: z.string(),
      role: SheetRoleSchema,
      summary: z.string(),
      keyMetricColumn: z.string().optional(),
    })
  ),
  recommendedKpis: z.array(
    z.object({
      label: z.string(),
      sheetName: z.string(),
      columnName: z.string(),
      rationale: z.string(),
    })
  ),
  recommendedCharts: z.array(
    z.object({
      sheetName: z.string(),
      chartType: z.enum(['line', 'area', 'bar', 'pie']),
      title: z.string(),
      xColumn: z.string(),
      yColumn: z.string(),
      rationale: z.string(),
    })
  ),
  executiveSummary: z.object({
    headline: z.string(),
    financialHealth: z.string(),
    healthRating: z.enum(['Strong', 'Stable', 'Watch', 'Critical']),
    trends: z.array(z.string()),
    anomalies: z.array(z.string()),
    reconciliationNotes: z.array(z.string()),
    recommendations: z.array(z.string()),
  }),
});

export interface CompactWorkbookPayload {
  fileName: string;
  detectedCurrency: 'USD' | 'INR' | 'EUR';
  sheetCount: number;
  totalRows: number;
  sheets: {
    name: string;
    rowCount: number;
    columnCount: number;
    isEmpty: boolean;
    isTextOnly: boolean;
    heuristicRole: SheetRole;
    dataQualityScore: number;
    headers: string[];
    columns: {
      name: string;
      type: ColumnType;
      sum: number | null;
      avg: number | null;
      min: number | null;
      max: number | null;
      nullCount: number;
      negativeCount: number;
      outlierCount: number;
      trendPct: number | null;
    }[];
    sampleRows: Record<string, CellValue>[];
    textNotesPreview: string[];
  }[];
  relationships: {
    sheetA: string;
    sheetB: string;
    sharedColumns: string[];
    description: string;
  }[];
  reconciliationAlerts: {
    title: string;
    sheetA: string;
    valueA: number;
    sheetB: string;
    valueB: number;
    difference: number;
    differencePct: number;
    severity: string;
  }[];
  financialHighlights: {
    totalRevenue: number | null;
    totalCogs: number | null;
    grossProfit: number | null;
    grossMarginPct: number | null;
    totalExpenses: number | null;
    operatingIncome: number | null;
    operatingMarginPct: number | null;
    netIncome: number | null;
    netMarginPct: number | null;
    currentRatio: number | null;
    debtToEquity: number | null;
    workingCapital: number | null;
    netCashFlow: number | null;
    budgetVariance: number | null;
    budgetVariancePct: number | null;
    topExpenses: { name: string; value: number; sharePct: number }[];
    topRevenueSegments: { name: string; value: number; sharePct: number }[];
  };
}
