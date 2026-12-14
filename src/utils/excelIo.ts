import * as XLSX from 'xlsx';
import {
  EnrichedNote,
  SellInMeta,
  SellInProductSummary,
} from '../types/dashboard';
import {
  chave,
  cnCategory,
  formatIsoDateBR,
  numeroBR,
  parseCsvToArray,
} from './formatters';
import { calcMetaReal, subtMeta } from './sellInProcessor';

export type ParsedWorkbook = Record<string, Record<string, unknown>[]> | Record<string, unknown>[];

export async function readSpreadsheetFile(
  file: File,
  options: { cellDates?: boolean } = {}
): Promise<ParsedWorkbook> {
  const buffer = await file.arrayBuffer();
  const nome = file.name.toLowerCase();
  if (nome.endsWith('.csv')) {
    const texto = new TextDecoder('utf-8').decode(buffer);
    return parseCsvToArray(texto);
  }
  const wb = XLSX.read(buffer, { type: 'array', cellDates: Boolean(options.cellDates) });
  const out: Record<string, Record<string, unknown>[]> = {};
  wb.SheetNames.forEach((s) => {
    out[s] = XLSX.utils.sheet_to_json(wb.Sheets[s], { defval: '' }) as Record<string, unknown>[];
  });
  return out;
}

export function rowsFromWorkbook(
  obj: ParsedWorkbook | null,
  preferSheet?: string
): Record<string, unknown>[] {
  if (!obj) return [];
  if (Array.isArray(obj)) return obj;
  if (preferSheet && obj[preferSheet]) return obj[preferSheet];
  const sheets = Object.values(obj);
  return sheets.length ? sheets[0] : [];
}

export async function readRawRowsFromFile(
  file: File,
  preferSheet?: string
): Promise<unknown[][]> {
  const nome = file.name.toLowerCase();
  const buffer = await file.arrayBuffer();
  if (nome.endsWith('.csv')) {
    const rr = parseCsvToArray(new TextDecoder('utf-8').decode(buffer));
    return rr.length ? [Object.keys(rr[0]), ...rr.map((o) => Object.values(o))] : [];
  }
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetName =
    preferSheet && wb.Sheets[preferSheet] ? preferSheet : wb.SheetNames[0];
  return XLSX.utils.sheet_to_json(wb.Sheets[sheetName], {
    header: 1,
    defval: '',
  }) as unknown[][];
}

export async function readTransitoRows(file: File): Promise<Record<string, unknown>[]> {
  const obj = await readSpreadsheetFile(file);
  if (!Array.isArray(obj) && obj['TRANSITO']) {
    const raw = await readRawRowsFromFile(file, 'TRANSITO');
    const idx = raw.findIndex((r) =>
      r.some((x) => String(x).toUpperCase().trim() === 'COD')
    );
    if (idx >= 0) {
      const headers = raw[idx].map((x) => String(x).trim());
      return raw.slice(idx + 1).map((r) => {
        const o: Record<string, unknown> = {};
        headers.forEach((h, i) => {
          o[h] = r[i] ?? '';
        });
        return o;
      });
    }
  }
  return rowsFromWorkbook(obj);
}

export async function readEntregaDiaFromFile(
  file: File,
  colCodNome: string
): Promise<Map<string, number>> {
  const mapa = new Map<string, number>();
  const nome = file.name.toLowerCase();
  const buf = await file.arrayBuffer();
  if (nome.endsWith('.csv')) {
    const rows = parseCsvToArray(new TextDecoder('utf-8').decode(buf));
    const kKey = Object.keys(rows[0] || {})[10];
    if (!kKey) {
      throw new Error('O relatório 02.05.02 não tem a coluna K (Entrega do dia).');
    }
    rows.forEach((r) => {
      const k = chave(r[colCodNome]);
      if (k) mapa.set(k, numeroBR(r[kKey]));
    });
    return mapa;
  }
  const wb = XLSX.read(buf, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws || !ws['!ref']) return mapa;
  const ref = XLSX.utils.decode_range(ws['!ref']);
  const K = 10; // coluna K (A=0)
  let cCod = -1;
  for (let c = ref.s.c; c <= ref.e.c; c++) {
    const cell = ws[XLSX.utils.encode_cell({ r: ref.s.r, c })];
    if (cell && String(cell.v).trim() === colCodNome) {
      cCod = c;
      break;
    }
  }
  if (cCod < 0) {
    throw new Error('Não achei a coluna de produto no relatório 02.05.02.');
  }
  for (let r = ref.s.r + 1; r <= ref.e.r; r++) {
    const a = ws[XLSX.utils.encode_cell({ r, c: cCod })];
    const k = a ? chave(a.v) : '';
    if (!k) continue;
    const v = ws[XLSX.utils.encode_cell({ r, c: K })];
    mapa.set(k, numeroBR(v ? v.v : 0));
  }
  return mapa;
}

export function downloadCsv(csvContent: string, filename: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportSellInWorkbook(
  products: SellInProductSummary[],
  notes: EnrichedNote[],
  allNotesForMetas: EnrichedNote[],
  metas: SellInMeta[],
  prodDescMap: Record<string, string>
): void {
  const dia = new Date().toISOString().slice(0, 10);
  const prod = products.map((p) => ({
    'Cód.': p.cod,
    Produto: p.desc,
    Categoria: cnCategory(p.g),
    Subcategoria: p.s,
    Grupo: p.gr,
    Retornabilidade: p.rt,
    Embalagem: p.e,
    Marca: p.m,
    Qtde: p.q,
    Paletes: p.pt == null ? null : +p.pt.toFixed(2),
    'Fator HL': p.f,
    HL: +p.hl.toFixed(4),
    'Valor (R$)': +p.v.toFixed(2),
  }));
  const nots = notes.map((r) => ({
    Data: r.dt,
    Operação: r.op,
    Nota: r.nf,
    Origem: r.orig,
    'Cód.': r.cod,
    Produto: r.desc,
    Categoria: cnCategory(r.g),
    Subcategoria: r.s,
    Grupo: r.gr,
    Retornabilidade: r.rt,
    Embalagem: r.e,
    Qtde: r.q,
    'Fator HL': r.f == null ? '' : r.f,
    HL: r.f == null ? '' : +(r.q * r.f).toFixed(4),
    'Valor (R$)': r.v,
  }));
  const mets = metas.map((m) => {
    const real = calcMetaReal(allNotesForMetas, m.f, m);
    return {
      Meta: m.name,
      Escopo: subtMeta(m.f, prodDescMap),
      Início: formatIsoDateBR(m.ini),
      Fim: formatIsoDateBR(m.fim),
      'Meta (HL)': m.target,
      'Real (HL)': +real.toFixed(2),
      'Atingimento (%)': m.target ? +((real / m.target) * 100).toFixed(1) : 0,
      'Faltam (HL)': +Math.max(m.target - real, 0).toFixed(2),
    };
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(prod), 'Produtos');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(nots), 'Notas');
  if (mets.length) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(mets), 'Metas');
  }
  XLSX.writeFile(wb, `painel_hectolitragem_${dia}.xlsx`);
}
