import { ToosBaseRow, ToosComputedRow, ToosStatus } from '../types/dashboard';

export const TOOS_EXTRA = 2; // HL somados à necessidade
export const TOOS_DEM_MULT = 1.5; // itens fora da cesta: demanda = coluna "Demanda" × 1,5

export function toosNormHeader(x: unknown): string {
  return String(x ?? '')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function toosNum(v: unknown): number {
  if (v == null || v === '') return NaN;
  if (typeof v === 'number') return v;
  const s = String(v).trim().replace(/\./g, '').replace(',', '.');
  return s === '' ? NaN : Number(s);
}

export function toosParseDisp(v: unknown): number {
  const s = String(v == null ? '' : v).trim();
  if (!s) return 0;
  if (s.endsWith('-') || s.startsWith('-')) return 0; // negativo → arredonda para zero
  const p = s.split('/');
  const a = parseInt(p[0].replace(/\./g, ''), 10) || 0;
  return a;
}

export function toosFindPolKey(headers: string[]): string | null {
  if (!headers.length) return null;
  const normalized = headers.map((x) => toosNormHeader(x).replace(/\s+/g, ' '));
  const exactIdx = normalized.findIndex((x) => x === 'PE MIN (HL)');
  if (exactIdx >= 0) return headers[exactIdx];
  const polIdx = normalized.findIndex((x) => x.includes('POLITICA') && x.includes('MIN'));
  return polIdx >= 0 ? headers[polIdx] : null;
}

function findHeaderKey(headers: string[], name: string): string | null {
  const target = name.trim();
  const exact = headers.find((h) => h.trim() === target);
  if (exact) return exact;
  const targetNorm = toosNormHeader(target);
  return headers.find((h) => toosNormHeader(h) === targetNorm) ?? null;
}

export interface ToosInputPayload {
  lista: Record<string, unknown>[];
  cad0111: Record<string, unknown>[];
  estoque: Record<string, unknown>[];
  saida: Record<string, unknown>[];
  demanda?: Record<string, unknown>[];
}

export function processToosData(payload: ToosInputPayload): ToosBaseRow[] {
  const { lista, cad0111, estoque, saida, demanda } = payload;
  if (!lista.length || !cad0111.length) return [];

  // 1. Cadastro 01.11 (Fator Hecto = col O fallback índice 14, Código, Código Produto SAP, Caixas Pallet)
  const fhHeaders = Object.keys(cad0111[0] || {});
  const kFhCode = findHeaderKey(fhHeaders, 'Código') || fhHeaders[0];
  const kFhHecto =
    findHeaderKey(fhHeaders, 'Fator Hecto') ||
    (fhHeaders.length > 14 ? fhHeaders[14] : undefined);
  const kFhSap = findHeaderKey(fhHeaders, 'Código Produto SAP');
  const kFhCpal = findHeaderKey(fhHeaders, 'Caixas Pallet');

  const fh: Record<number, number> = {};
  const sap: Record<number, number> = {};
  const cp: Record<number, number> = {};

  cad0111.forEach((r) => {
    const c = kFhCode ? toosNum(r[kFhCode]) : NaN;
    if (!Number.isNaN(c)) {
      fh[c] = kFhHecto ? toosNum(r[kFhHecto]) : NaN;
      cp[c] = kFhCpal ? toosNum(r[kFhCpal]) : NaN;
      const s = kFhSap ? toosNum(r[kFhSap]) : NaN;
      if (s > 0) sap[s] = c;
    }
  });

  // 2. Estoque 02.05.02 (Produto, Disponivel, Unidade)
  const estHeaders = estoque.length ? Object.keys(estoque[0]) : [];
  const kEstProd = findHeaderKey(estHeaders, 'Produto');
  const kEstDisp = findHeaderKey(estHeaders, 'Disponivel');
  const kEstUn = findHeaderKey(estHeaders, 'Unidade');

  const est: Record<number, { un: string; q: number }> = {};
  if (kEstProd && kEstDisp) {
    estoque.forEach((r) => {
      const c = toosNum(r[kEstProd]);
      if (Number.isNaN(c)) return;
      est[c] = {
        un: kEstUn ? String(r[kEstUn] ?? '').trim() : '–',
        q: toosParseDisp(r[kEstDisp]),
      };
    });
  }

  // 3. Saída do dia (CodigoProduto, Saida)
  const saiHeaders = saida.length ? Object.keys(saida[0]) : [];
  const kSaiCod = findHeaderKey(saiHeaders, 'CodigoProduto');
  const kSaiQtd = findHeaderKey(saiHeaders, 'Saida');

  const sa: Record<number, number> = {};
  if (kSaiCod && kSaiQtd) {
    saida.forEach((r) => {
      const c = toosNum(r[kSaiCod]);
      if (!Number.isNaN(c)) {
        sa[c] = (sa[c] || 0) + (toosNum(r[kSaiQtd]) || 0);
      }
    });
  }

  // 4. Demanda (liga pelo código SAP = 1º código do SKU)
  const autoPE: Record<number, number> = {};
  const autoD: Record<number, number> = {};
  const demHeaders = demanda?.length ? Object.keys(demanda[0]) : [];
  const kDemPol = toosFindPolKey(demHeaders);

  if (demanda && demanda.length) {
    const kDemSku = findHeaderKey(demHeaders, 'SKU');
    const kDemVal = findHeaderKey(demHeaders, 'Demanda');
    if (kDemSku) {
      demanda.forEach((r) => {
        const sp = parseInt(String(r[kDemSku] ?? '').split('/')[0], 10);
        const c = sap[sp];
        if (c == null) return;
        if (kDemPol) {
          const d = toosNum(r[kDemPol]);
          if (!Number.isNaN(d)) autoPE[c] = d;
        }
        if (kDemVal) {
          const d = toosNum(r[kDemVal]);
          if (!Number.isNaN(d)) autoD[c] = d;
        }
      });
    }
  }

  // Fallback: Política de estoque mín. HL na 01.11 quando não existir no arquivo de Demanda
  const kFhPol = toosFindPolKey(fhHeaders);
  if (kFhPol && !kDemPol) {
    cad0111.forEach((r) => {
      const c = kFhCode ? toosNum(r[kFhCode]) : NaN;
      const d = toosNum(r[kFhPol]);
      if (!Number.isNaN(c) && !Number.isNaN(d)) {
        autoPE[c] = d;
      }
    });
  }

  // 5. Lista de Produtos: ativos e DISP MKTPLACE === NAO (quando coluna existe)
  const listaHeaders = Object.keys(lista[0] || {});
  const kLCod = findHeaderKey(listaHeaders, 'COD');
  const kLProd = findHeaderKey(listaHeaders, 'PRODUTO');
  const kLAtivo = findHeaderKey(listaHeaders, 'ATIVO');
  const kLMkt = findHeaderKey(listaHeaders, 'DISP MKTPLACE');
  const kLCesta = listaHeaders.find((x) => /^CESTA STOCK OUT/.test(toosNormHeader(x))) ?? null;

  if (!kLCod || !kLProd || !kLAtivo) return [];

  const rows: ToosBaseRow[] = [];
  lista.forEach((r) => {
    if (toosNormHeader(r[kLAtivo]) !== 'SIM') return;
    if (kLMkt && toosNormHeader(r[kLMkt]) !== 'NAO') return;

    const cod = toosNum(r[kLCod]);
    if (Number.isNaN(cod)) return;

    const e = est[cod] || { un: '–', q: 0 };
    const f = fh[cod];
    const s = sa[cod] || 0;
    const cv = kLCesta ? toosNormHeader(r[kLCesta]) : '';
    const cesta = cv !== '' && cv !== 'NAO';
    const pe = autoPE[cod] ?? NaN;
    const dd = autoD[cod] ?? NaN;
    const auto = cesta ? pe : dd * TOOS_DEM_MULT;
    const saldo = e.q - s;
    const semF = f == null || Number.isNaN(f);

    rows.push({
      cod,
      desc: String(r[kLProd] ?? '').trim(),
      un: e.un,
      cesta,
      auto,
      fh: f,
      cpal: cp[cod],
      estq: e.q,
      estHl: semF ? NaN : e.q * f,
      saida: s,
      saldo,
      saldoHl: semF ? NaN : saldo * f,
      semF,
    });
  });

  return rows;
}

export function calcToosRow(
  r: ToosBaseRow,
  demOverrides: Record<number, string>
): ToosComputedRow {
  const auto = typeof r.auto === 'number' && Number.isFinite(r.auto) ? r.auto : NaN;
  const fh = typeof r.fh === 'number' && Number.isFinite(r.fh) ? r.fh : NaN;
  const cpal = typeof r.cpal === 'number' && Number.isFinite(r.cpal) ? r.cpal : NaN;
  const estHl = typeof r.estHl === 'number' && Number.isFinite(r.estHl) ? r.estHl : NaN;
  const saldoHl = typeof r.saldoHl === 'number' && Number.isFinite(r.saldoHl) ? r.saldoHl : NaN;

  const override = demOverrides[r.cod];
  const demVal = override === undefined || override === '' ? auto : Number(override);
  const bad = r.semF || !Number.isFinite(demVal);
  const falta = bad ? NaN : Math.max(0, demVal - saldoHl);
  const toos = bad ? NaN : falta > 0 ? falta + TOOS_EXTRA : 0;
  const okc = Number.isFinite(toos) && fh > 0;
  const toosPal = okc && cpal > 0 ? toos / fh / cpal : NaN;
  const toosCx = okc ? Math.ceil(toos / fh) : NaN;

  let st: ToosStatus;
  if (r.semF) st = 'sem fator';
  else if (!Number.isFinite(demVal)) st = 'sem demanda';
  else st = falta > 0 ? 'ressuprimento' : 'ok';

  return {
    ...r,
    auto,
    fh,
    cpal,
    estHl,
    saldoHl,
    dem: demVal,
    falta,
    toos,
    toosPal,
    toosCx,
    st,
  };
}

export const TOOS_COLS: { key: keyof ToosComputedRow; label: string; shortLabel: string }[] = [
  { key: 'cod', label: 'Código', shortLabel: 'Cód.' },
  { key: 'desc', label: 'Descrição', shortLabel: 'Descrição' },
  { key: 'un', label: 'Un', shortLabel: 'Un' },
  { key: 'cesta', label: 'Cesta Stock Out', shortLabel: 'Cesta' },
  { key: 'estq', label: 'Estoque (cx)', shortLabel: 'Estq.' },
  { key: 'estHl', label: 'Estoque (HL)', shortLabel: 'Estq. HL' },
  { key: 'saida', label: 'Saída (cx)', shortLabel: 'Saída' },
  { key: 'saldo', label: 'Saldo (cx)', shortLabel: 'Saldo' },
  { key: 'saldoHl', label: 'Saldo (HL)', shortLabel: 'Saldo HL' },
  { key: 'dem', label: 'Demanda (HL)', shortLabel: 'Demanda' },
  { key: 'falta', label: 'Necessidade (HL)', shortLabel: 'Necess.' },
  { key: 'toos', label: 'Necessidade TOOS (HL)', shortLabel: 'TOOS HL' },
  { key: 'toosPal', label: 'Necessidade TOOS (palete)', shortLabel: 'TOOS Pal' },
  { key: 'toosCx', label: 'Necessidade TOOS (cx)', shortLabel: 'TOOS Cx' },
  { key: 'st', label: 'Status', shortLabel: 'Status' },
];

export function buildToosCsv(rows: ToosComputedRow[]): string {
  const header = TOOS_COLS.map((c) => c.label).join(';');
  const decimals: Partial<Record<keyof ToosComputedRow, number>> = {
    cod: 0,
    toosCx: 0,
    estq: 0,
    saida: 0,
    saldo: 0,
    dem: 3,
  };
  const body = rows.map((r) =>
    TOOS_COLS.map(({ key }) => {
      const v = key === 'cesta' ? (r.cesta ? 'SIM' : 'NÃO') : r[key];
      if (v == null) return '';
      if (typeof v === 'number') {
        return !Number.isFinite(v) ? '' : v.toFixed(decimals[key] ?? 2).replace('.', ',');
      }
      return `"${String(v ?? '').replace(/"/g, '""')}"`;
    }).join(';')
  );
  return '\uFEFF' + [header, ...body].join('\r\n');
}
