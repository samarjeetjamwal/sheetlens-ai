import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCsvString,
  parseNumericString,
  sanitizeCsvCell,
  formatCurrency,
} from './formatting';
import * as XLSX from 'xlsx';
import {
  buildFlattenedHeaderRow,
  detectHeaderRowIndex,
  extractWorksheetMatrix,
  parseSheetFromMatrix,
  parseWorkbookBuffer,
  reparseWorkbookWithMappings,
  buildCompactPayload,
  buildDeterministicFallbackAnalysis,
} from './workbookParser';
import { generateSampleFinancialWorkbook } from './sampleWorkbook';

test('parseNumericString cleans currencies, commas, accounting parens, and percentages', () => {
  assert.deepEqual(parseNumericString('$1,245,500.50'), {
    value: 1245500.5,
    currencySymbol: '$',
    isPercentage: false,
  });
  assert.deepEqual(parseNumericString('₹ 85,000'), {
    value: 85000,
    currencySymbol: '₹',
    isPercentage: false,
  });
  assert.deepEqual(parseNumericString('(42,100)'), {
    value: -42100,
    currencySymbol: null,
    isPercentage: false,
  });
  assert.deepEqual(parseNumericString('18.5%'), {
    value: 18.5,
    currencySymbol: null,
    isPercentage: true,
  });
  assert.equal(parseNumericString('N/A').value, null);
  assert.equal(parseNumericString('#DIV/0!').value, null);
});

test('detectHeaderRowIndex skips title banners and blank rows', () => {
  const matrix = [
    ['ACME CORP — Q4 REPORT'],
    ['Confidential Internal Finance'],
    [],
    ['Month', 'Department', 'Revenue', 'Expenses'],
    ['Jan', 'Sales', 100000, 45000],
    ['Feb', 'Sales', 120000, 48000],
  ];
  const { headerIndex, skippedTitleRows } = detectHeaderRowIndex(matrix);
  assert.equal(headerIndex, 3);
  assert.equal(skippedTitleRows.length, 2);
});

test('parseSheetFromMatrix handles empty and text-only sheets gracefully', () => {
  const empty = parseSheetFromMatrix('Blank Tab', 0, [[], [null, '  ']]);
  assert.equal(empty.isEmpty, true);
  assert.equal(empty.role, 'Empty Sheet');

  const notes = parseSheetFromMatrix('Notes', 1, [
    ['Analyst Notes'],
    ['Adjusted for one-time office relocation credit.'],
    ['Pending audit review on Q4 deferred revenue.'],
  ]);
  assert.equal(notes.isTextOnly, true);
  assert.equal(notes.role, 'Notes / Text');
  assert.equal(notes.textNotes.length, 3);
});

test('parseWorkbookBuffer extracts sample multi-sheet workbook with deterministic financial metrics and alerts', () => {
  const { buffer, fileName } = generateSampleFinancialWorkbook();
  const wb = parseWorkbookBuffer(buffer, fileName, buffer.byteLength);

  assert.equal(wb.sheetCount, 6);
  assert.equal(wb.detectedCurrency, 'USD');
  assert.ok(wb.totalRows > 60);
  assert.ok(wb.financials.hasFinancialData);
  assert.ok(wb.financials.totalRevenue !== null && wb.financials.totalRevenue > 9000000);
  assert.ok(wb.financials.totalExpenses !== null && wb.financials.totalExpenses > 1500000);
  assert.ok(wb.financials.grossMarginPct !== null && wb.financials.grossMarginPct > 50);
  assert.ok(wb.financials.currentRatio !== null && wb.financials.currentRatio > 2);
  assert.ok(wb.financials.netCashFlow !== null && wb.financials.netCashFlow > 0);
  assert.ok(wb.relationships.length >= 3, 'Should detect shared keys across sheets');
  assert.ok(wb.reconciliationAlerts.length >= 1, 'Should catch the Revenue vs Budget reconciliation variance');

  const payload = buildCompactPayload(wb);
  assert.equal(payload.sheets.length, 6);
  assert.ok(payload.sheets[0].sampleRows.length <= 5);

  const fallback = buildDeterministicFallbackAnalysis(wb, 'Test fallback');
  assert.equal(fallback.source, 'deterministic-fallback');
  assert.equal(fallback.sheetClassifications.length, 6);
  assert.ok(fallback.executiveSummary.trends.length > 0);
});

test('parseSheetFromMatrix computes IQR outliers on numeric columns', () => {
  const matrix = [
    ['Item', 'Amount'],
    ['A', 100],
    ['B', 102],
    ['C', 98],
    ['D', 105],
    ['E', 99],
    ['F', 101],
    ['G', 950],
  ];
  const sheet = parseSheetFromMatrix('Expenses', 0, matrix);
  const amountCol = sheet.columns.find((c) => c.name === 'Amount');
  assert.ok(amountCol);
  assert.equal(amountCol.outlierCount, 1);
  assert.equal(amountCol.max, 950);
});

test('sanitizeCsvCell prevents formula injection and quotes commas', () => {
  assert.equal(sanitizeCsvCell('=SUM(A1:A10)'), "'=SUM(A1:A10)");
  assert.equal(sanitizeCsvCell('+1+1'), "'+1+1");
  assert.equal(sanitizeCsvCell(-450), '-450');
  assert.equal(sanitizeCsvCell('Sales, North'), '"Sales, North"');
  const csv = buildCsvString(['Name', 'Note'], [{ Name: 'Alpha', Note: '=CMD()' }]);
  assert.ok(csv.includes("'=CMD()"));
});

test('formatCurrency supports INR compact formatting', () => {
  assert.equal(formatCurrency(15000000, 'INR', true), '₹1.50Cr');
  assert.equal(formatCurrency(250000, 'INR', true), '₹2.50L');
  assert.equal(formatCurrency(2500000, 'USD', true), '$2.50M');
});

test('buildFlattenedHeaderRow flattens horizontal merged super-headers into compound labels', () => {
  const matrix = [
    ['Account', 'FY 2025-26', null, 'FY 2026-27', null],
    ['Account', 'Q1', 'Q2', 'Q1', 'Q2'],
    ['Revenue', 100, 120, 140, 160],
  ];
  const merges = [
    { s: { r: 0, c: 1 }, e: { r: 0, c: 2 } },
    { s: { r: 0, c: 3 }, e: { r: 0, c: 4 } },
  ];
  const { headerRow, mergedHeaderRowsCount } = buildFlattenedHeaderRow(matrix, 1, merges);
  assert.equal(mergedHeaderRowsCount, 2);
  assert.deepEqual(headerRow, [
    'Account',
    'FY 2025-26 - Q1',
    'FY 2025-26 - Q2',
    'FY 2026-27 - Q1',
    'FY 2026-27 - Q2',
  ]);
});

test('extractWorksheetMatrix reads cached formula values and formatted fallbacks', () => {
  const ws: XLSX.WorkSheet = {
    '!ref': 'A1:B2',
    A1: { t: 's', v: 'Metric' },
    B1: { t: 's', v: 'Amount' },
    A2: { t: 's', v: 'Total Sales' },
    B2: { t: 'n', f: 'SUM(C2:D2)', v: 42500, w: '$42,500' },
  };
  const { matrix } = extractWorksheetMatrix(ws);
  assert.equal(matrix[1][1], 42500);

  // Fallback when cached numeric value `v` is empty but formatted string `w` exists
  const wsFallback: XLSX.WorkSheet = {
    '!ref': 'A1:B2',
    A1: { t: 's', v: 'Metric' },
    B1: { t: 's', v: 'Amount' },
    A2: { t: 's', v: 'Net Profit' },
    B2: { t: 's', v: '', w: '18,200' },
  };
  const extracted = extractWorksheetMatrix(wsFallback);
  assert.equal(extracted.matrix[1][1], '18,200');
});

test('reparseWorkbookWithMappings honors custom header row, ignored sheets, and Debit/Credit overrides', () => {
  const wbXlsx = XLSX.utils.book_new();
  const tallyRows = [
    ['Tally Prime Export — FY26'],
    ['Company: Acme Pvt Ltd'],
    ['Voucher Date', 'Ledger Name', 'Cost Center', 'Cr Amt', 'Dr Amt'],
    ['2026-01-15', 'Domestic Sales', 'North', 500000, 0],
    ['2026-01-20', 'Office Rent', 'North', 0, 120000],
  ];
  const notesRows = [['Cover Sheet'], ['Internal draft only']];
  XLSX.utils.book_append_sheet(wbXlsx, XLSX.utils.aoa_to_sheet(tallyRows), 'DayBook');
  XLSX.utils.book_append_sheet(wbXlsx, XLSX.utils.aoa_to_sheet(notesRows), 'Cover');
  const buf = XLSX.write(wbXlsx, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const initial = parseWorkbookBuffer(buf, 'tally.xlsx', buf.byteLength);
  const updated = reparseWorkbookWithMappings(initial, {
    DayBook: {
      headerRowIndex: 2,
      ignored: false,
      dateColumn: 'Voucher Date',
      creditColumn: 'Cr Amt',
      debitColumn: 'Dr Amt',
      categoryColumn: 'Ledger Name',
      entityColumn: 'Cost Center',
    },
    Cover: {
      headerRowIndex: 0,
      ignored: true,
    },
  });

  const cover = updated.sheets.find((s) => s.name === 'Cover');
  assert.equal(cover?.isIgnored, true);
  assert.equal(updated.financials.totalRevenue, 500000);
  assert.equal(updated.financials.totalExpenses, 120000);
  assert.equal(updated.financials.operatingIncome, 380000);
});

test('sample workbook monthlySeries consolidates into 12 aligned Jan..Dec buckets without Q1..Q4 or ISO date splits', () => {
  const { buffer, fileName } = generateSampleFinancialWorkbook();
  const wb = parseWorkbookBuffer(buffer, fileName, buffer.byteLength);
  const periods = wb.financials.monthlySeries.map((p) => p.period);
  assert.equal(periods.length, 12);
  assert.deepEqual(periods, ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
  assert.ok(wb.financials.monthlySeries.every((p) => p.revenue > 0 && p.expenses > 0));
});

test('extractWorksheetMatrix preserves exact coordinates on offset sheets without row/column shifts', () => {
  const ws: XLSX.WorkSheet = {
    '!ref': 'B5:E7',
    B5: { t: 's', v: 'Month' },
    C5: { t: 's', v: 'Dept' },
    D5: { t: 's', v: 'Revenue' },
    E5: { t: 's', v: 'Expense' },
    B6: { t: 's', v: 'Jan' },
    C6: { t: 's', v: 'Ops' },
    D6: { t: 'n', v: 1000 },
    E6: { t: 'n', v: 400 },
    B7: { t: 's', v: 'Feb' },
    C7: { t: 's', v: 'Ops' },
    D7: { t: 's', v: '', w: '1200' },
    E7: { t: 'n', v: 500 },
  };
  const wbXlsx = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wbXlsx, ws, 'OffsetSheet');
  const buf = XLSX.write(wbXlsx, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const parsed = parseWorkbookBuffer(buf, 'offset.xlsx', buf.byteLength);
  const sheet = parsed.sheets[0];
  assert.deepEqual(sheet.headers, ['Month', 'Dept', 'Revenue', 'Expense']);
  assert.equal(sheet.rowCount, 2);
  assert.equal(sheet.rows[0]['Revenue'], 1000);
  assert.equal(sheet.rows[1]['Expense'], 500);
});

test('detectHeaderRowIndex finds headers deeper than 15 rows down and buildFlattenedHeaderRow handles 150k merges', () => {
  const deepRows: unknown[][] = [];
  for (let i = 0; i < 18; i++) deepRows.push([i === 0 ? 'ACME CORPORATE MIS PACK' : '']);
  deepRows.push(['Month', 'Department', 'Revenue', 'Expense']);
  deepRows.push(['Jan', 'Sales', 120000, 40000]);
  deepRows.push(['Feb', 'Sales', 135000, 45000]);
  const { headerIndex } = detectHeaderRowIndex(deepRows);
  assert.equal(headerIndex, 18);

  const merges = Array.from({ length: 150000 }, (_, i) => ({
    s: { r: 0, c: i % 10 },
    e: { r: 0, c: (i % 10) + 1 },
  }));
  const result = buildFlattenedHeaderRow([['A', 'B'], ['C', 'D']], 1, merges);
  assert.ok(result.headerRow.length >= 2);
});
