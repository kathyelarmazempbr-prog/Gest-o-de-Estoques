import {
  EnrichedNote,
  HectoEntry,
  ListaEntry,
  MetaDimKey,
  MetaPeriodInfo,
  MetaRestrictions,
  NoteRecord,
  SellInMeta,
  SellInNoFactorItem,
  SellInProductSummary,
} from '../types/dashboard';
import {
  acharColuna,
  acharColunaExata,
  chave,
  cnCategory,
  isoDate,
  NI,
  normText,
  numeroBR,
  palOf,
  pkField,
  ttl,
} from './formatters';

export type SellInFileKind = 'n' | 'h' | 'l' | null;

export function detectSellInFileKind(rows: Record<string, unknown>[]): SellInFileKind {
  if (!rows.length) return null;
  const k = rows[0];
  if ('Fator Hecto' in k || acharColunaExata(k, 'Fator Hecto')) return 'h';
  if (('CATEGORIA' in k || acharColuna(k, ['CATEGORIA'])) && ('COD' in k || acharColuna(k, ['COD', 'Código']))) {
    return 'l';
  }
  if (('Qtde' in k || acharColuna(k, ['Qtde'])) && ('Nota' in k || acharColuna(k, ['Nota']))) {
    return 'n';
  }
  return null;
}

export function findCaixasPalletKey(r0: Record<string, unknown> | undefined): string | null {
  if (!r0) return null;
  const keys = Object.keys(r0);

  const exactTargets = [
    'caixas pallet',
    'caixa pallet',
    'caixas/pallet',
    'caixa/pallet',
    'cx pallet',
    'cx. pallet',
    'cxs pallet',
    'caixas por palete',
    'caixas por pallet',
    'caixas palete',
    'caixa palete',
    'cx palete',
    'cx. palete',
  ];
  for (const target of exactTargets) {
    const k = keys.find((key) => normText(key).replace(/\s+/g, ' ') === target);
    if (k) return k;
  }

  // Coluna V no Excel é a 22ª coluna (índice 21 no array 0-based)
  if (keys.length > 21) {
    const vKey = keys[21];
    const n = normText(vKey);
    if (!n.includes('camada') && !n.includes('lastro')) {
      return vKey;
    }
  }

  const partial = keys.find((key) => {
    const nk = normText(key);
    return (
      (nk.includes('caixa') || nk.includes('cx')) &&
      (nk.includes('pal') || nk.includes('plet')) &&
      !nk.includes('camada') &&
      !nk.includes('lastro')
    );
  });
  if (partial) return partial;

  if (keys.length > 21) return keys[21];

  return (
    keys.find((key) => {
      const nk = normText(key);
      return (nk.includes('pallet') || nk.includes('palete')) && !nk.includes('camada');
    }) || null
  );
}

export function parseHectoRows(rows: Record<string, unknown>[]): Record<string, HectoEntry> {
  const out: Record<string, HectoEntry> = {};
  if (!rows.length) return out;
  const r0 = rows[0];
  const keys = Object.keys(r0);
  const colCod = acharColuna(r0, ['Código', 'Codigo', 'COD']) || 'Código';
  const colFator = acharColunaExata(r0, 'Fator Hecto') || 'Fator Hecto';
  const colDesc = acharColuna(r0, ['Descrição', 'Descricao']) || 'Descrição';
  const colTipo = acharColuna(r0, ['Tipo Marca', 'Marca']) || 'Tipo Marca';
  const colCxPallet = findCaixasPalletKey(r0);
  const colV = keys.length > 21 ? keys[21] : null;

  rows.forEach((r) => {
    const cod = chave(r[colCod]);
    if (!cod) return;

    let plVal: number | null = null;
    if (colCxPallet && r[colCxPallet] != null && r[colCxPallet] !== '') {
      const n = numeroBR(r[colCxPallet]);
      if (n > 0) plVal = n;
    }
    if (plVal === null && colV && r[colV] != null && r[colV] !== '') {
      const n = numeroBR(r[colV]);
      if (n > 0) plVal = n;
    }
    if (plVal === null) {
      for (const [k, v] of Object.entries(r)) {
        const nk = normText(k);
        if (
          (nk.includes('caixa') || nk.includes('cx')) &&
          (nk.includes('pal') || nk.includes('plet')) &&
          !nk.includes('camada') &&
          !nk.includes('lastro')
        ) {
          const n = numeroBR(v);
          if (n > 0) {
            plVal = n;
            break;
          }
        }
      }
    }

    const colVVal = colV && r[colV] != null && r[colV] !== '' ? numeroBR(r[colV]) : 0;

    out[cod] = {
      f: numeroBR(r[colFator]),
      pl: plVal,
      ...(colVVal > 0 ? { colV: colVVal } : {}),
      d: String(r[colDesc] ?? '').trim(),
      t: ttl(String(r[colTipo] ?? '').replace(/^\d+\s*-\s*/, '')),
    };
  });
  return out;
}

export function parseListaRows(rows: Record<string, unknown>[]): Record<string, ListaEntry> {
  const out: Record<string, ListaEntry> = {};
  if (!rows.length) return out;
  const r0 = rows[0];
  const colCod = acharColuna(r0, ['COD', 'Código', 'Cod']) || 'COD';
  const colCat = acharColuna(r0, ['CATEGORIA', 'Categoria']) || 'CATEGORIA';
  const colMarca = acharColuna(r0, ['MARCA', 'Marca']) || 'MARCA';

  rows.forEach((r) => {
    const cod = chave(r[colCod]);
    if (!cod) return;
    out[cod] = {
      c: String(r[colCat] ?? '').trim().toUpperCase() || 'SEM CATEGORIA',
      m: r[colMarca] ? ttl(String(r[colMarca]).trim()) : null,
      s: pkField(r, 'SUBCATEGORIA'),
      gr: pkField(r, 'GRUPO'),
      rt: pkField(r, 'RETORNABILIDADE'),
      e: pkField(r, 'EMBALAGEM'),
      pl: palOf(r),
    };
  });
  return out;
}

export function parseNoteRows(rows: Record<string, unknown>[]): NoteRecord[] {
  if (!rows.length) return [];
  const r0 = rows[0];
  const colProd = acharColuna(r0, ['Produto', 'Cod.Produto', 'COD']) || 'Produto';
  const colOp = acharColuna(r0, ['Operacao .', 'Operacao', 'Operação']) || 'Operacao .';
  const colDt = acharColuna(r0, ['Dt. Operacao', 'Dt Operacao', 'Data']) || 'Dt. Operacao';
  const colNf = acharColuna(r0, ['Nota', 'NF']) || 'Nota';
  const colOrig = acharColuna(r0, ['Nome', 'Origem']) || 'Nome';
  const colDesc = acharColuna(r0, ['Descrição', 'Descricao']) || 'Descrição';
  const colUn = acharColuna(r0, ['Unidade', 'UN']) || 'Unidade';
  const colQ = acharColuna(r0, ['Qtde', 'Quantidade']) || 'Qtde';
  const colV = acharColuna(r0, ['Total', 'Valor']) || 'Total';

  return rows
    .filter((r) => r[colProd] != null && String(r[colProd]).trim() !== '')
    .map((r) => ({
      op: numeroBR(r[colOp]),
      dt: isoDate(r[colDt]),
      nf: numeroBR(r[colNf]),
      orig: String(r[colOrig] ?? '').trim(),
      cod: chave(r[colProd]),
      desc: String(r[colDesc] ?? '').trim(),
      un: String(r[colUn] ?? '').trim(),
      q: numeroBR(r[colQ]),
      v: numeroBR(r[colV]),
    }));
}

export function enrichNote(
  r: NoteRecord,
  hecto: Record<string, HectoEntry>,
  lista: Record<string, ListaEntry>
): EnrichedNote {
  const h = hecto[r.cod];
  const l = lista[r.cod];
  const rawDesc = h ? h.d : r.desc;
  const fallbackMarca = rawDesc
    .split(' ')[0]
    .replace(/^./, (c) => c.toUpperCase())
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());

  const pl = (h && h.pl) || (l && l.pl) || null;

  return {
    ...r,
    f: h ? h.f : null,
    desc: rawDesc,
    g: l ? l.c : 'Sem categoria',
    s: (l && l.s) || NI,
    gr: (l && l.gr) || NI,
    rt: (l && l.rt) || NI,
    e: (l && l.e) || NI,
    pl,
    m: (l && l.m) || fallbackMarca,
  };
}

export interface SellInAggregateResult {
  totHl: number;
  nfCount: number;
  totalValor: number;
  byCategory: Record<string, number>;
  byOrigin: Record<string, number>;
  byBrand: Record<string, number>;
  byDay: Record<number, number>;
  products: SellInProductSummary[];
  noFactorItems: SellInNoFactorItem[];
}

export function aggregateSellIn(notes: EnrichedNote[]): SellInAggregateResult {
  let totHl = 0;
  let totalValor = 0;
  const nf = new Set<number>();
  const byCategory: Record<string, number> = {};
  const byOrigin: Record<string, number> = {};
  const byBrand: Record<string, number> = {};
  const byDay: Record<number, number> = {};
  const prodMap: Record<string, SellInProductSummary> = {};
  const semMap: Record<string, SellInNoFactorItem> = {};

  notes.forEach((r) => {
    nf.add(r.nf);
    totalValor += r.v;
    if (r.f == null) {
      if (!semMap[r.cod]) {
        semMap[r.cod] = { cod: r.cod, desc: r.desc, q: 0, v: 0 };
      }
      semMap[r.cod].q += r.q;
      semMap[r.cod].v += r.v;
      return;
    }
    const hl = r.q * r.f;
    totHl += hl;
    byCategory[r.g] = (byCategory[r.g] || 0) + hl;
    byOrigin[r.orig] = (byOrigin[r.orig] || 0) + hl;
    byBrand[r.m] = (byBrand[r.m] || 0) + hl;
    const d = Number(r.dt.slice(8));
    if (Number.isFinite(d) && d > 0) {
      byDay[d] = (byDay[d] || 0) + hl;
    }
    if (!prodMap[r.cod]) {
      prodMap[r.cod] = {
        cod: r.cod,
        desc: r.desc,
        g: r.g,
        s: r.s,
        gr: r.gr,
        rt: r.rt,
        e: r.e,
        m: r.m,
        pl: r.pl,
        pt: null,
        q: 0,
        f: r.f,
        hl: 0,
        v: 0,
      };
    }
    prodMap[r.cod].q += r.q;
    prodMap[r.cod].hl += hl;
    prodMap[r.cod].v += r.v;
  });

  const products = Object.values(prodMap);
  products.forEach((p) => {
    p.pt = p.pl ? p.q / p.pl : null;
  });

  return {
    totHl,
    nfCount: nf.size,
    totalValor,
    byCategory,
    byOrigin,
    byBrand,
    byDay,
    products,
    noFactorItems: Object.values(semMap),
  };
}

export function aggregateMonthly(notes: EnrichedNote[]): [string, number][] {
  const totals: Record<string, number> = {};
  notes.forEach((r) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.dt) || r.f == null) return;
    const key = r.dt.slice(0, 7);
    totals[key] = (totals[key] || 0) + r.q * r.f;
  });
  return Object.entries(totals).sort((a, b) => a[0].localeCompare(b[0]));
}

export const META_DIMS: MetaDimKey[] = ['g', 's', 'gr', 'rt', 'e', 'm', 'o'];

export const META_DIM_LABELS: Record<MetaDimKey, string> = {
  g: 'Categoria',
  s: 'Subcategoria',
  gr: 'Grupo',
  rt: 'Retornabilidade',
  e: 'Embalagem',
  m: 'Marca',
  o: 'Origem',
  p: 'Produto',
};

export function emptyRestrictions(): MetaRestrictions {
  return { g: [], s: [], gr: [], rt: [], e: [], m: [], o: [], p: [] };
}

export function dimVal(r: EnrichedNote, d: MetaDimKey): string {
  const map: Record<MetaDimKey, string> = {
    g: r.g,
    s: r.s,
    gr: r.gr,
    rt: r.rt,
    e: r.e,
    m: r.m,
    o: r.orig,
    p: r.cod,
  };
  return map[d];
}

export function hitMeta(r: EnrichedNote, f: MetaRestrictions): boolean {
  return (
    META_DIMS.every((d) => !f[d]?.length || f[d].includes(dimVal(r, d))) &&
    (!f.p?.length || f.p.includes(r.cod))
  );
}

export function inMetaPeriod(r: EnrichedNote, m: Pick<SellInMeta, 'ini' | 'fim'> | null): boolean {
  if (!m) return true;
  return (!m.ini || r.dt >= m.ini) && (!m.fim || r.dt <= m.fim);
}

export function calcMetaReal(
  notes: EnrichedNote[],
  f: MetaRestrictions,
  m: Pick<SellInMeta, 'ini' | 'fim'> | null
): number {
  return notes.reduce(
    (s, r) => (r.f != null && hitMeta(r, f) && inMetaPeriod(r, m) ? s + r.q * r.f : s),
    0
  );
}

export function getMetaPeriodInfo(
  m: Pick<SellInMeta, 'ini' | 'fim'>,
  todayIso?: string
): MetaPeriodInfo | null {
  if (!m.ini || !m.fim) return null;
  const diffDays = (a: string, b: string) =>
    Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 864e5);
  const tot = diffDays(m.ini, m.fim) + 1;
  const t = new Date();
  const h =
    todayIso ||
    `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  if (h < m.ini) return { st: 'fut', tot, rem: tot, dec: 0 };
  if (h > m.fim) return { st: 'fim', tot, rem: 0, dec: tot };
  return { st: 'run', tot, rem: diffDays(h, m.fim) + 1, dec: diffDays(m.ini, h) + 1 };
}

export function lblDim(d: MetaDimKey, v: string): string {
  return d === 'g' ? cnCategory(v) : v;
}

export function autoMetaName(f: MetaRestrictions): string {
  const p = META_DIMS.flatMap((d) => (f[d] || []).map((v) => lblDim(d, v)));
  if (f.p?.length) p.push(`${f.p.length} ${f.p.length > 1 ? 'produtos' : 'produto'}`);
  return p.length ? p.join(' · ') : 'Total geral';
}

export function subtMeta(f: MetaRestrictions, prodDescMap: Record<string, string>): string {
  const p = META_DIMS.flatMap((d) => (f[d] || []).map((v) => lblDim(d, v)));
  if (f.p?.length) {
    p.push(f.p.length === 1 ? prodDescMap[f.p[0]] || String(f.p[0]) : `${f.p.length} produtos`);
  }
  return p.length ? p.join(' · ') : 'Todos os produtos';
}

export function getMetaChipOptions(params: {
  enrichedNotes: EnrichedNote[];
  lista: Record<string, ListaEntry>;
  restrictions: MetaRestrictions;
  dims?: MetaDimKey[];
}): Record<MetaDimKey, string[]> {
  const {
    enrichedNotes,
    lista,
    restrictions,
    dims = ['g', 's', 'gr', 'rt', 'e'],
  } = params;

  const out: Record<MetaDimKey, string[]> = {
    g: [],
    s: [],
    gr: [],
    rt: [],
    e: [],
    m: [],
    o: [],
    p: [],
  };

  const catalogRows: EnrichedNote[] = Object.entries(lista).map(([cod, l]) => ({
    op: 0,
    dt: '',
    nf: 0,
    orig: '',
    cod,
    desc: '',
    un: '',
    q: 0,
    v: 0,
    f: null,
    g: l.c || 'SEM CATEGORIA',
    s: l.s || NI,
    gr: l.gr || NI,
    rt: l.rt || NI,
    e: l.e || NI,
    pl: l.pl ?? null,
    m: l.m || '',
  }));

  const pool = [...enrichedNotes, ...catalogRows];

  dims.forEach((d) => {
    const fCopy: MetaRestrictions = { ...restrictions, [d]: [] };
    const set = new Set<string>(restrictions[d] || []);
    pool.forEach((r) => {
      if (hitMeta(r, fCopy)) {
        const val = dimVal(r, d);
        if (val) set.add(val);
      }
    });
    out[d] = [...set].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  });

  return out;
}

