import type { CurrencyCode } from '../types/workbook';

export function resolveCurrencyCode(
  preference: CurrencyCode,
  detected: 'USD' | 'INR' | 'EUR'
): 'USD' | 'INR' | 'EUR' {
  return preference === 'AUTO' ? detected : preference;
}

export function getCurrencySymbol(code: 'USD' | 'INR' | 'EUR'): string {
  if (code === 'INR') return '₹';
  if (code === 'EUR') return '€';
  return '$';
}

export function parseNumericString(raw: unknown): {
  value: number | null;
  currencySymbol: string | null;
  isPercentage: boolean;
} {
  if (raw === null || raw === undefined) {
    return { value: null, currencySymbol: null, isPercentage: false };
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      return { value: null, currencySymbol: null, isPercentage: false };
    }
    return { value: raw, currencySymbol: null, isPercentage: false };
  }
  if (typeof raw === 'boolean') {
    return { value: null, currencySymbol: null, isPercentage: false };
  }

  let str = String(raw).trim();
  if (!str || str === '-' || str === '—' || str === 'N/A' || str === 'n/a' || str === '#N/A' || str === '#DIV/0!') {
    return { value: null, currencySymbol: null, isPercentage: false };
  }

  let isNegative = false;
  if (str.startsWith('(') && str.endsWith(')')) {
    isNegative = true;
    str = str.slice(1, -1).trim();
  }

  let currencySymbol: string | null = null;
  if (str.includes('$') || /\bUSD\b/i.test(str)) currencySymbol = '$';
  else if (str.includes('₹') || /\bINR\b|\bRs\.?/i.test(str)) currencySymbol = '₹';
  else if (str.includes('€') || /\bEUR\b/i.test(str)) currencySymbol = '€';

  const isPercentage = str.endsWith('%');
  const cleaned = str
    .replace(/USD|INR|EUR|Rs\.?/gi, '')
    .replace(/[$₹€£¥,\s%]/g, '');

  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
    return { value: null, currencySymbol: null, isPercentage: false };
  }

  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) {
    return { value: null, currencySymbol: null, isPercentage: false };
  }

  const signed = isNegative ? -Math.abs(parsed) : parsed;
  return {
    value: signed,
    currencySymbol,
    isPercentage,
  };
}

export function formatCurrency(
  value: number | null | undefined,
  code: 'USD' | 'INR' | 'EUR' = 'USD',
  compact = false
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const locale = code === 'INR' ? 'en-IN' : code === 'EUR' ? 'de-DE' : 'en-US';
  if (compact) {
    const abs = Math.abs(value);
    const symbol = getCurrencySymbol(code);
    const sign = value < 0 ? '-' : '';
    if (code === 'INR') {
      if (abs >= 1e7) return `${sign}${symbol}${(abs / 1e7).toFixed(2)}Cr`;
      if (abs >= 1e5) return `${sign}${symbol}${(abs / 1e5).toFixed(2)}L`;
    }
    if (abs >= 1e9) return `${sign}${symbol}${(abs / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${sign}${symbol}${(abs / 1e6).toFixed(2)}M`;
    if (abs >= 1e3) return `${sign}${symbol}${(abs / 1e3).toFixed(1)}K`;
  }
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: code,
    maximumFractionDigits: Math.abs(value) >= 100 ? 0 : 2,
  }).format(value);
}

export function formatNumber(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: Number.isInteger(value) ? 0 : decimals,
  }).format(value);
}

export function formatPercent(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value.toFixed(decimals)}%`;
}

export function formatRatio(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value.toFixed(2)}x`;
}

/**
 * Prevents CSV formula injection when exporting spreadsheet cells.
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str) && isNaN(Number(str))) {
    str = `'${str}`;
  }
  if (str.includes('"') || str.includes(',') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvString(headers: string[], rows: Record<string, unknown>[]): string {
  const headerLine = headers.map(sanitizeCsvCell).join(',');
  const dataLines = rows.map((row) => headers.map((h) => sanitizeCsvCell(row[h])).join(','));
  return [headerLine, ...dataLines].join('\n');
}
