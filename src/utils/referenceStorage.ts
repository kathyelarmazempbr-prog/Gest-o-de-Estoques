import { SavedReferenceKind, SavedReferenceReport } from '../types/dashboard';
import { ParsedWorkbook } from './excelIo';
import { acharColuna, acharColunaExata } from './formatters';

const DB_NAME = 'pau_brasil_ref_db';
const DB_VERSION = 1;
const STORE_NAME = 'reference_reports';
const LS_PREFIX = 'pau_brasil_ref_v1_';

export function trimRowKeys(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    const key = k.trim();
    if (!key) continue;
    out[key] = v instanceof Date ? v.toISOString() : v;
  }
  return out;
}

function cleanNonEmptyRows(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  return rows
    .map(trimRowKeys)
    .filter((r) => Object.values(r).some((v) => v !== '' && v != null));
}

function getWorkbookSheets(wb: ParsedWorkbook, preferSheet?: string): Record<string, unknown>[][] {
  if (Array.isArray(wb)) return [wb];
  const entries = Object.entries(wb);
  if (!entries.length) return [];
  if (preferSheet && wb[preferSheet]) {
    const others = entries.filter(([name]) => name !== preferSheet).map(([, rows]) => rows);
    return [wb[preferSheet], ...others];
  }
  return entries.map(([, rows]) => rows);
}

export function extractCad0111Rows(wb: ParsedWorkbook): Record<string, unknown>[] {
  const sheets = getWorkbookSheets(wb, '01.11');
  for (const rawRows of sheets) {
    const rows = cleanNonEmptyRows(rawRows);
    if (!rows.length) continue;
    const first = rows[0];
    const hasCod = Boolean(acharColuna(first, ['Código', 'Codigo', 'COD']));
    const hasFator = Boolean(acharColunaExata(first, 'Fator Hecto'));
    if (hasCod && hasFator) {
      return rows;
    }
  }
  throw new Error(
    'Arquivo inválido para 01.11: esperado encontrar as colunas "Código" (ou COD) e "Fator Hecto".'
  );
}

export function extractListaProdutosRows(wb: ParsedWorkbook): Record<string, unknown>[] {
  const sheets = getWorkbookSheets(wb, 'Planilha1');
  for (const rawRows of sheets) {
    const rows = cleanNonEmptyRows(rawRows);
    if (!rows.length) continue;
    const first = rows[0];
    const hasCod = Boolean(acharColuna(first, ['COD', 'Código', 'Cod']));
    const hasMetaCol = Boolean(
      acharColuna(first, ['CATEGORIA', 'Categoria', 'PRODUTO', 'Descrição', 'DIAS MIN', 'ATIVO'])
    );
    const isHectoReport = Boolean(acharColunaExata(first, 'Fator Hecto')) && !acharColuna(first, ['DIAS MIN', 'Dias Min']);
    if (hasCod && hasMetaCol && !isHectoReport) {
      return rows;
    }
  }
  throw new Error(
    'Arquivo inválido para Lista de produto: esperado encontrar a coluna "COD" e colunas de produto/categoria (ex.: PRODUTO, CATEGORIA, DIAS MIN).'
  );
}

export interface ReferenceStorageAdapter {
  getItem: (kind: SavedReferenceKind) => Promise<SavedReferenceReport | null>;
  setItem: (report: SavedReferenceReport) => Promise<void>;
  removeItem: (kind: SavedReferenceKind) => Promise<void>;
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'kind' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

function isValidSavedReport(v: unknown, kind: SavedReferenceKind): v is SavedReferenceReport {
  if (!v || typeof v !== 'object') return false;
  const r = v as Partial<SavedReferenceReport>;
  return (
    r.kind === kind &&
    typeof r.fileName === 'string' &&
    typeof r.updatedAt === 'string' &&
    Array.isArray(r.rows)
  );
}

function readLocalFallback(kind: SavedReferenceKind): SavedReferenceReport | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(LS_PREFIX + kind);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isValidSavedReport(parsed, kind) ? parsed : null;
  } catch {
    return null;
  }
}

function writeLocalFallback(report: SavedReferenceReport): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LS_PREFIX + report.kind, JSON.stringify(report));
  } catch {
    // ignore storage quota errors on fallback
  }
}

function removeLocalFallback(kind: SavedReferenceKind): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(LS_PREFIX + kind);
  } catch {
    // ignore
  }
}

export const defaultReferenceStorageAdapter: ReferenceStorageAdapter = {
  async getItem(kind) {
    try {
      const db = await openIdb();
      const val = await new Promise<unknown>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(kind);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => reject(req.error);
      });
      db.close();
      if (isValidSavedReport(val, kind)) return val;
    } catch {
      // fall through to localStorage fallback
    }
    return readLocalFallback(kind);
  },

  async setItem(report) {
    try {
      const db = await openIdb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.put(report);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      // Keep localStorage fallback clear if IDB succeeded so stale data never lingers
      removeLocalFallback(report.kind);
      return;
    } catch {
      writeLocalFallback(report);
    }
  },

  async removeItem(kind) {
    removeLocalFallback(kind);
    try {
      const db = await openIdb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.delete(kind);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch {
      // ignore
    }
  },
};

export async function saveReferenceReport(
  report: SavedReferenceReport,
  adapter: ReferenceStorageAdapter = defaultReferenceStorageAdapter
): Promise<void> {
  await adapter.setItem(report);
}

export async function loadReferenceReports(
  adapter: ReferenceStorageAdapter = defaultReferenceStorageAdapter
): Promise<{ lista: SavedReferenceReport | null; cad0111: SavedReferenceReport | null }> {
  const [lista, cad0111] = await Promise.all([
    adapter.getItem('lista'),
    adapter.getItem('cad0111'),
  ]);
  return { lista, cad0111 };
}

export async function deleteReferenceReport(
  kind: SavedReferenceKind,
  adapter: ReferenceStorageAdapter = defaultReferenceStorageAdapter
): Promise<void> {
  await adapter.removeItem(kind);
}
