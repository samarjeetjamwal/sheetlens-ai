import type { WorkbookMappingConfig } from '../types/workbook';

const STORAGE_PREFIX = 'sheetlens_mapping_v1::';

export function buildMappingStorageKey(fileName: string, sheetNames: string[]): string {
  const cleanFile = fileName.toLowerCase().trim();
  const cleanSheets = [...sheetNames].map((s) => s.toLowerCase().trim()).sort().join('|');
  return `${STORAGE_PREFIX}${cleanFile}::${cleanSheets}`;
}

export function saveWorkbookMapping(
  fileName: string,
  sheetNames: string[],
  config: WorkbookMappingConfig
): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const key = buildMappingStorageKey(fileName, sheetNames);
    window.localStorage.setItem(key, JSON.stringify(config));
  } catch {
    // Ignore storage quota or private browsing errors gracefully
  }
}

export function loadWorkbookMapping(
  fileName: string,
  sheetNames: string[]
): WorkbookMappingConfig | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const key = buildMappingStorageKey(fileName, sheetNames);
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as WorkbookMappingConfig;
  } catch {
    return null;
  }
}

export function clearWorkbookMapping(fileName: string, sheetNames: string[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const key = buildMappingStorageKey(fileName, sheetNames);
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}
