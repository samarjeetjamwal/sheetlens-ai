import * as XLSX from 'xlsx';

/**
 * Generates a realistic multi-sheet financial workbook in memory as an ArrayBuffer.
 * Includes banner title rows above headers, mixed currency strings, a subtle
 * reconciliation discrepancy between Sales Ledger and Budget vs Actual, and a
 * text-only notes sheet to showcase real-world messy spreadsheet resilience.
 */
export function generateSampleFinancialWorkbook(): { buffer: ArrayBuffer; fileName: string } {
  const wb = XLSX.utils.book_new();

  // 1. Executive Sales (with banner rows before real header)
  const salesData: unknown[][] = [
    ['NORTHSTAR INDUSTRIAL TECHNOLOGIES — FY2026 SALES LEDGER'],
    ['Currency: USD ($) | Prepared by Commercial Finance'],
    [],
    ['Date', 'Month', 'Region', 'Department', 'Product Line', 'Channel', 'Units Sold', 'Revenue', 'COGS', 'Gross Profit', 'Margin %'],
    ['2026-01-31', 'Jan', 'North America', 'Enterprise', 'Cloud Platform', 'Direct', 42, '$420,000', '$117,600', '$302,400', '72.0%'],
    ['2026-01-31', 'Jan', 'EMEA', 'Mid-Market', 'Analytics Suite', 'Partner', 28, '$168,000', '$58,800', '$109,200', '65.0%'],
    ['2026-02-28', 'Feb', 'North America', 'Enterprise', 'Cloud Platform', 'Direct', 46, '$455,000', '$127,400', '$327,600', '72.0%'],
    ['2026-02-28', 'Feb', 'APAC', 'SMB', 'Edge Connectors', 'Online', 95, '$142,500', '$64,125', '$78,375', '55.0%'],
    ['2026-03-31', 'Mar', 'North America', 'Enterprise', 'Cloud Platform', 'Direct', 54, '$540,000', '$145,800', '$394,200', '73.0%'],
    ['2026-03-31', 'Mar', 'EMEA', 'Enterprise', 'Analytics Suite', 'Direct', 33, '$231,000', '$78,540', '$152,460', '66.0%'],
    ['2026-04-30', 'Apr', 'North America', 'Mid-Market', 'Edge Connectors', 'Partner', 110, '$176,000', '$79,200', '$96,800', '55.0%'],
    ['2026-04-30', 'Apr', 'EMEA', 'Enterprise', 'Cloud Platform', 'Direct', 48, '$468,000', '$131,040', '$336,960', '72.0%'],
    ['2026-05-31', 'May', 'APAC', 'Mid-Market', 'Analytics Suite', 'Partner', 39, '$234,000', '$81,900', '$152,100', '65.0%'],
    ['2026-05-31', 'May', 'North America', 'Enterprise', 'Cloud Platform', 'Direct', 58, '$592,000', '$159,840', '$432,160', '73.0%'],
    ['2026-06-30', 'Jun', 'North America', 'Enterprise', 'Cloud Platform', 'Direct', 66, '$678,000', '$176,280', '$501,720', '74.0%'],
    ['2026-06-30', 'Jun', 'EMEA', 'Mid-Market', 'Analytics Suite', 'Partner', 41, '$246,000', '$86,100', '$159,900', '65.0%'],
    ['2026-07-31', 'Jul', 'APAC', 'SMB', 'Edge Connectors', 'Online', 118, '$188,800', '$84,960', '$103,840', '55.0%'],
    ['2026-07-31', 'Jul', 'North America', 'Enterprise', 'Cloud Platform', 'Direct', 61, '$610,000', '$164,700', '$445,300', '73.0%'],
    ['2026-08-31', 'Aug', 'EMEA', 'Enterprise', 'Cloud Platform', 'Direct', 52, '$512,000', '$143,360', '$368,640', '72.0%'],
    ['2026-08-31', 'Aug', 'North America', 'Mid-Market', 'Analytics Suite', 'Partner', 45, '$279,000', '$94,860', '$184,140', '66.0%'],
    ['2026-09-30', 'Sep', 'North America', 'Enterprise', 'Cloud Platform', 'Direct', 72, '$748,000', '$194,480', '$553,520', '74.0%'],
    ['2026-09-30', 'Sep', 'APAC', 'Enterprise', 'Analytics Suite', 'Direct', 36, '$252,000', '$85,680', '$166,320', '66.0%'],
    ['2026-10-31', 'Oct', 'North America', 'Enterprise', 'Cloud Platform', 'Direct', 69, '$704,000', '$183,040', '$520,960', '74.0%'],
    ['2026-10-31', 'Oct', 'EMEA', 'SMB', 'Edge Connectors', 'Online', 102, '$163,200', '$75,072', '$88,128', '54.0%'],
    ['2026-11-30', 'Nov', 'North America', 'Enterprise', 'Cloud Platform', 'Direct', 78, '$812,000', '$203,000', '$609,000', '75.0%'],
    ['2026-11-30', 'Nov', 'EMEA', 'Enterprise', 'Analytics Suite', 'Direct', 44, '$316,800', '$107,712', '$209,088', '66.0%'],
    ['2026-12-31', 'Dec', 'North America', 'Enterprise', 'Cloud Platform', 'Direct', 92, '$985,000', '$236,400', '$748,600', '76.0%'],
    ['2026-12-31', 'Dec', 'APAC', 'Enterprise', 'Analytics Suite', 'Partner', 49, '$343,000', '$113,190', '$229,810', '67.0%'],
  ];
  const wsSales = XLSX.utils.aoa_to_sheet(salesData);
  XLSX.utils.book_append_sheet(wb, wsSales, 'Executive Sales');

  // 2. Operating Expenses
  const expenseData: unknown[][] = [
    ['OPERATING EXPENSE DETAIL — FY2026'],
    [],
    ['Date', 'Month', 'Department', 'Category', 'Vendor', 'Budget', 'Actual', 'Variance'],
    ['2026-01-31', 'Jan', 'Engineering', 'Payroll & Benefits', 'Internal Payroll', 180000, 178500, -1500],
    ['2026-01-31', 'Jan', 'Engineering', 'Cloud Infrastructure', 'AWS Cloud', 42000, 44800, 2800],
    ['2026-02-28', 'Feb', 'Engineering', 'Payroll & Benefits', 'Internal Payroll', 182000, 184200, 2200],
    ['2026-02-28', 'Feb', 'Marketing', 'Demand Generation', 'Paid Media Co', 65000, 71500, 6500],
    ['2026-03-31', 'Mar', 'Sales', 'Commissions & Travel', 'Field Sales', 58000, 64200, 6200],
    ['2026-03-31', 'Mar', 'G&A', 'Legal & Audit', 'Harbor LLP', 24000, 28900, 4900],
    ['2026-04-30', 'Apr', 'Engineering', 'Payroll & Benefits', 'Internal Payroll', 188000, 186000, -2000],
    ['2026-04-30', 'Apr', 'Engineering', 'Cloud Infrastructure', 'AWS Cloud', 45000, 47900, 2900],
    ['2026-05-31', 'May', 'Marketing', 'Events & Sponsorships', 'Global Tech Expo', 52000, 68500, 16500],
    ['2026-05-31', 'May', 'Sales', 'Payroll & Benefits', 'Internal Payroll', 135000, 134000, -1000],
    ['2026-06-30', 'Jun', 'Engineering', 'Payroll & Benefits', 'Internal Payroll', 192000, 194500, 2500],
    ['2026-06-30', 'Jun', 'G&A', 'Office & Facilities', 'Metro Realty', 36000, 35500, -500],
    ['2026-07-31', 'Jul', 'Engineering', 'Cloud Infrastructure', 'AWS Cloud', 48000, 51200, 3200],
    ['2026-07-31', 'Jul', 'Marketing', 'Demand Generation', 'Paid Media Co', 70000, 72800, 2800],
    ['2026-08-31', 'Aug', 'Sales', 'Commissions & Travel', 'Field Sales', 62000, 66800, 4800],
    ['2026-08-31', 'Aug', 'Engineering', 'Payroll & Benefits', 'Internal Payroll', 196000, 198200, 2200],
    ['2026-09-30', 'Sep', 'G&A', 'Software Licenses', 'Enterprise SaaS', 34000, 37600, 3600],
    ['2026-09-30', 'Sep', 'Marketing', 'Events & Sponsorships', 'Summit Partners', 85000, 148000, 63000],
    ['2026-10-31', 'Oct', 'Engineering', 'Payroll & Benefits', 'Internal Payroll', 202000, 200800, -1200],
    ['2026-10-31', 'Oct', 'Engineering', 'Cloud Infrastructure', 'AWS Cloud', 52000, 54900, 2900],
    ['2026-11-30', 'Nov', 'Sales', 'Payroll & Benefits', 'Internal Payroll', 142000, 145600, 3600],
    ['2026-11-30', 'Nov', 'Marketing', 'Demand Generation', 'Paid Media Co', 76000, 82400, 6400],
    ['2026-12-31', 'Dec', 'Engineering', 'Payroll & Benefits', 'Internal Payroll', 208000, 211500, 3500],
    ['2026-12-31', 'Dec', 'G&A', 'Legal & Audit', 'Harbor LLP', 38000, 42500, 4500],
  ];
  const wsExp = XLSX.utils.aoa_to_sheet(expenseData);
  XLSX.utils.book_append_sheet(wb, wsExp, 'Operating Expenses');

  // 3. Balance Sheet
  const bsData: unknown[][] = [
    ['CONSOLIDATED BALANCE SHEET (QUARTERLY SNAPSHOT)'],
    [],
    ['Account Code', 'Account', 'Section', 'Category', 'Q1 2026', 'Q2 2026', 'Q3 2026', 'Q4 2026'],
    ['1010', 'Cash & Cash Equivalents', 'Assets', 'Current Assets', 1450000, 1890000, 2320000, 2890000],
    ['1100', 'Accounts Receivable', 'Assets', 'Current Assets', 620000, 740000, 810000, 920000],
    ['1200', 'Inventory', 'Assets', 'Current Assets', 280000, 310000, 295000, 330000],
    ['1500', 'Property & Equipment', 'Assets', 'Non-Current Assets', 1200000, 1280000, 1340000, 1420000],
    ['1600', 'Intangible Assets & Software', 'Assets', 'Non-Current Assets', 450000, 430000, 410000, 390000],
    ['2010', 'Accounts Payable', 'Liabilities', 'Current Liabilities', 380000, 420000, 445000, 460000],
    ['2100', 'Accrued Expenses', 'Liabilities', 'Current Liabilities', 240000, 265000, 290000, 310000],
    ['2200', 'Deferred Revenue', 'Liabilities', 'Current Liabilities', 510000, 620000, 680000, 740000],
    ['2500', 'Long-Term Debt', 'Liabilities', 'Non-Current Liabilities', 900000, 850000, 800000, 750000],
    ['3010', 'Common Stock & APIC', 'Equity', 'Shareholders Equity', 1200000, 1200000, 1200000, 1200000],
    ['3100', 'Retained Earnings', 'Equity', 'Shareholders Equity', 770000, 1295000, 1760000, 2490000],
  ];
  const wsBs = XLSX.utils.aoa_to_sheet(bsData);
  XLSX.utils.book_append_sheet(wb, wsBs, 'Balance Sheet');

  // 4. Cash Flow Statement
  const cfData: unknown[][] = [
    ['Month', 'Section', 'Line Item', 'Account', 'Amount', 'Prior Period'],
    ['Jan', 'Operating Activities', 'Customer Collections', '1010', 540000, 480000],
    ['Jan', 'Operating Activities', 'Payroll & Vendor Payments', '2010', -295000, -270000],
    ['Feb', 'Operating Activities', 'Customer Collections', '1010', 580000, 510000],
    ['Feb', 'Investing Activities', 'Cloud Hardware CapEx', '1500', -65000, -40000],
    ['Mar', 'Operating Activities', 'Customer Collections', '1010', 760000, 640000],
    ['Mar', 'Financing Activities', 'Debt Principal Repayment', '2500', -50000, -50000],
    ['Apr', 'Operating Activities', 'Customer Collections', '1010', 610000, 535000],
    ['May', 'Operating Activities', 'Customer Collections', '1010', 790000, 695000],
    ['Jun', 'Operating Activities', 'Customer Collections', '1010', 895000, 745000],
    ['Jun', 'Investing Activities', 'Office Fit-Out', '1500', -80000, -25000],
    ['Jun', 'Financing Activities', 'Debt Principal Repayment', '2500', -50000, -50000],
    ['Jul', 'Operating Activities', 'Customer Collections', '1010', 760000, 670000],
    ['Aug', 'Operating Activities', 'Customer Collections', '1010', 745000, 660000],
    ['Sep', 'Operating Activities', 'Customer Collections', '1010', 960000, 815000],
    ['Sep', 'Financing Activities', 'Debt Principal Repayment', '2500', -50000, -50000],
    ['Oct', 'Operating Activities', 'Customer Collections', '1010', 840000, 730000],
    ['Nov', 'Operating Activities', 'Customer Collections', '1010', 1090000, 895000],
    ['Dec', 'Operating Activities', 'Customer Collections', '1010', 1275000, 990000],
    ['Dec', 'Investing Activities', 'R&D Equipment Upgrade', '1500', -110000, -65000],
    ['Dec', 'Financing Activities', 'Debt Principal Repayment', '2500', -50000, -50000],
  ];
  const wsCf = XLSX.utils.aoa_to_sheet(cfData);
  XLSX.utils.book_append_sheet(wb, wsCf, 'Cash Flow');

  // 5. Budget vs Actual (with intentional slight variance vs Sales Ledger revenue for reconciliation alert)
  const bvaData: unknown[][] = [
    ['Month', 'Department', 'Category', 'Metric', 'Budget', 'Actual', 'Variance', 'Variance %'],
    ['Jan', 'Enterprise', 'Cloud Platform', 'Revenue', 560000, 588000, 28000, '5.0%'],
    ['Feb', 'Enterprise', 'Cloud Platform', 'Revenue', 590000, 597500, 7500, '1.3%'],
    ['Mar', 'Enterprise', 'Cloud Platform', 'Revenue', 720000, 771000, 51000, '7.1%'],
    ['Apr', 'Mid-Market', 'Analytics Suite', 'Revenue', 630000, 644000, 14000, '2.2%'],
    ['May', 'Enterprise', 'Cloud Platform', 'Revenue', 790000, 826000, 36000, '4.6%'],
    ['Jun', 'Enterprise', 'Cloud Platform', 'Revenue', 875000, 924000, 49000, '5.6%'],
    ['Jul', 'Mid-Market', 'Edge Connectors', 'Revenue', 780000, 798800, 18800, '2.4%'],
    ['Aug', 'Enterprise', 'Cloud Platform', 'Revenue', 775000, 791000, 16000, '2.1%'],
    ['Sep', 'Enterprise', 'Cloud Platform', 'Revenue', 930000, 965000, 35000, '3.8%'],
    ['Oct', 'Enterprise', 'Cloud Platform', 'Revenue', 845000, 867200, 22200, '2.6%'],
    ['Nov', 'Enterprise', 'Cloud Platform', 'Revenue', 1050000, 1128800, 78800, '7.5%'],
    ['Dec', 'Enterprise', 'Cloud Platform', 'Revenue', 1210000, 1295000, 85000, '7.0%'],
    ['Q1', 'Engineering', 'Payroll & Cloud', 'Operating Expenses', 530000, 559100, 29100, '5.5%'],
    ['Q2', 'All Depts', 'Payroll & Marketing', 'Operating Expenses', 550000, 578900, 28900, '5.3%'],
    ['Q3', 'All Depts', 'Events & Cloud', 'Operating Expenses', 497000, 574400, 77400, '15.6%'],
    ['Q4', 'All Depts', 'Payroll & Legal', 'Operating Expenses', 718000, 742000, 24000, '3.3%'],
  ];
  const wsBva = XLSX.utils.aoa_to_sheet(bvaData);
  XLSX.utils.book_append_sheet(wb, wsBva, 'Budget vs Actual');

  // 6. Workbook Notes (text-only sheet to exercise edge-case handling)
  const notesData: unknown[][] = [
    ['FP&A Workbook Notes — FY2026'],
    ['1. Sales Ledger includes gross bookings recognized prior to year-end credit memos ($68K pending in Sep/Dec).'],
    ['2. September Events & Sponsorships spike reflects annual flagship customer summit ($148K actual vs $85K budget).'],
    ['3. Balance Sheet Q4 retained earnings reflect preliminary unaudited close figures.'],
    ['4. All figures are reported in USD ($) unless otherwise labeled.'],
  ];
  const wsNotes = XLSX.utils.aoa_to_sheet(notesData);
  XLSX.utils.book_append_sheet(wb, wsNotes, 'Workbook Notes');

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return {
    buffer: out,
    fileName: 'Northstar_FY2026_Financial_Package.xlsx',
  };
}
