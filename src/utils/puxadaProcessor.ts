import {
  FabricaProcessed,
  HectoEntry,
  PuxadaDocument,
  PuxadaLoad,
  PuxadaLoadItem,
  PuxadaReguaConfig,
  PuxadaReportItem,
  PuxadaReportOrder,
  SkuItem,
  TempPuxadaState,
} from '../types/dashboard';
import { acharColuna, chave, cnCategory, isoDate, normFab, numeroBR } from './formatters';

export const PUXADA_TEMP_STORAGE_KEY = 'pau_brasil_puxada_temp_v2';

export const DEFAULT_PUXADA_REGUA: PuxadaReguaConfig = {
  minimo: 5,
  alvo: 12,
  maximo: 18,
};

export const EMPTY_TEMP_PUXADA_STATE: TempPuxadaState = {
  fileName: '',
  importedAt: '',
  orders: [],
  puxadas: [],
  nextNumber: 1,
};

export type ReguaItemStatus = 'na_regua' | 'acima' | 'curto' | 'sem_giro';

export interface ResolvedLoadItemMetrics {
  skuMatch: SkuItem | null;
  caixas: number;
  cxPallet: number;
  paletes: number;
  hl: number;
  estoqueAtual: number | null;
  vendaDia: number;
  diasDepois: number | null;
  reguaStatus: ReguaItemStatus;
  sobraCaixas: number;
}

export interface BasketHlMetric {
  label: string;
  hl: number;
  pct: number;
}

export interface VasilhameSummaryItem {
  codProduto: string;
  produto: string;
  embalagem: string;
  caixas: number;
  paletes: number;
}

export interface PuxadaConferenciaSummary {
  totalCargas: number;
  totalProdutos: number;
  totalCaixas: number;
  totalPaletes: number;
  totalHl: number;
  reguaCounts: {
    naRegua: number;
    acima: number;
    curto: number;
    semGiro: number;
  };
  hlPorCesta: BasketHlMetric[];
  vasilhames: VasilhameSummaryItem[];
}

export function cleanOrderNumber(v: unknown): string {
  return String(v ?? '')
    .trim()
    .replace(/^'+/, '')
    .trim();
}

export function normalizePlate(v: unknown): string {
  return String(v ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

export function parsePuxadaDateToIso(v: unknown): string {
  if (v === null || v === undefined || v === '') return '';
  if (v instanceof Date) {
    return Number.isNaN(v.getTime()) ? '' : isoDate(v);
  }
  if (typeof v === 'number' && Number.isFinite(v) && v > 20000 && v < 80000) {
    const utcMs = Math.round((v - 25569) * 86400 * 1000);
    return isoDate(new Date(utcMs));
  }
  const s = String(v).trim();
  if (!s) return '';
  const brMatch = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (brMatch) {
    return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`;
  }
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }
  return '';
}

const WEEKDAYS_PT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

export function formatShortWeekdayDateBR(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  if (Number.isNaN(dt.getTime())) return '';
  const wd = WEEKDAYS_PT[dt.getUTCDay()] ?? '';
  return `${wd} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
}

export function isItemMarkedInFactory(
  item: Pick<PuxadaReportItem, 'palletsMarcado' | 'skusMarcado' | 'hectoMarcado'>
): boolean {
  return item.palletsMarcado > 0 || item.skusMarcado > 0 || item.hectoMarcado > 0;
}

export function parsePuxadaReportRows(rows: Record<string, unknown>[]): PuxadaReportOrder[] {
  if (!rows.length) return [];

  const first = rows[0];
  const keys = Object.keys(first);
  const colDataPuxada = acharColuna(first, ['Data Puxada']);
  const colRevenda = acharColuna(first, ['Revenda']);
  const colComercial = acharColuna(first, ['Comercial']);
  const colFabrica = acharColuna(first, ['Fábrica', 'Fabrica']);
  const colEquipPal = acharColuna(first, ['Quantidade Pallets Equipamento']);
  const colEquipEixos = acharColuna(first, ['Quantidade Eixos Equipamento']);
  const colPlaca = acharColuna(first, ['Placa Veículo', 'Placa Veiculo', 'Placa']);
  const colViagem = acharColuna(first, ['Numero da Viagem', 'Número da Viagem']);
  const colPedido = acharColuna(first, ['Nº - Pedido', 'N° - Pedido', 'Pedido']);
  const colPalPedido = acharColuna(first, ['Qtde Pallets - Pedido']);
  const colHectoPedido = acharColuna(first, ['Qtde Hecto - Pedido']);
  const colPesoPedido = acharColuna(first, ['Peso Total - Pedido']);
  const colOrigemPedido = acharColuna(first, ['Origem - Pedido']);
  const colStatusPedido = acharColuna(first, ['Status - Pedido']);
  const colStatusItem = acharColuna(first, ['Status - Item']);
  const colOrdemVenda = acharColuna(first, ['Nº Ordem de Venda - Item', 'Ordem de Venda']);
  const colRemessa = acharColuna(first, ['Nº Remessa - Item', 'Remessa']);
  const colCodProd = acharColuna(first, ['Código Produto', 'Codigo Produto', 'SKU']);
  const colProduto = acharColuna(first, ['Produto - Item', 'Produto']);
  const colPalItem =
    acharColuna(first, ['Qtde Pallets - Item']) || (keys.length > 19 ? keys[19] : null);
  const colPalMarcado = acharColuna(first, ['Qtde Pallets - Item - Marcado']);
  const colSkusItem =
    acharColuna(first, ['QtdeSKUs - Item', 'Qtde SKUs - Item']) ||
    (keys.length > 21 ? keys[21] : null);
  const colSkusMarcado = acharColuna(first, ['QtdeSKUs - Item - Marcado', 'Qtde SKUs - Item - Marcado']);
  const colHectoItem = acharColuna(first, ['Qtde Hecto - Item']);
  const colHectoMarcado = acharColuna(first, ['Qtde Hecto - Item - Marcado']);
  const colPesoItem = acharColuna(first, ['Peso - Item']);
  const colDataStatus = acharColuna(first, ['Data Status - Item']);
  const colComplemento = acharColuna(first, ['Complemento - Item']);
  const colRealocacao = acharColuna(first, ['Realocação - Item', 'Realocacao - Item']);
  const colDataCriacao = acharColuna(first, ['Data Criação - Pedido', 'Data Criacao - Pedido']);
  const colFreteFo = acharColuna(first, ['Numero de Frete - FO', 'Número de Frete - FO']);

  if (!colPedido && !colProduto && !colCodProd) {
    throw new Error(
      'Arquivo inválido para Programação de Puxada. Envie a listagem de pedidos do Atlas (.csv ou .xlsx).'
    );
  }

  const orderMap = new Map<string, PuxadaReportOrder>();

  rows.forEach((row, idx) => {
    const rawPedido = colPedido ? cleanOrderNumber(row[colPedido]) : '';
    const dataPuxada = colDataPuxada ? parsePuxadaDateToIso(row[colDataPuxada]) : '';
    const fabrica = colFabrica ? String(row[colFabrica] ?? '').trim() : '';
    const placa = colPlaca ? normalizePlate(row[colPlaca]) : '';
    const codProduto = colCodProd ? chave(row[colCodProd]) : '';
    const produto = colProduto ? String(row[colProduto] ?? '').trim() : '';

    if (!rawPedido && !codProduto && !produto) return;

    const orderKey = rawPedido || `${fabrica || 'FAB'}|${placa || 'SEM-PLACA'}|${dataPuxada || idx}`;

    let order = orderMap.get(orderKey);
    if (!order) {
      order = {
        pedido: rawPedido || `Linha-${idx + 1}`,
        dataPuxada,
        dataCriacao: colDataCriacao ? parsePuxadaDateToIso(row[colDataCriacao]) : '',
        revenda: colRevenda ? String(row[colRevenda] ?? '').trim() : '',
        comercial: colComercial ? String(row[colComercial] ?? '').trim() : '',
        fabrica,
        equipamentoPallets: colEquipPal ? numeroBR(row[colEquipPal]) : 0,
        equipamentoEixos: colEquipEixos ? numeroBR(row[colEquipEixos]) : 0,
        placaVeiculo: placa,
        numeroViagem: colViagem ? String(row[colViagem] ?? '').trim() : '',
        palletsPedido: colPalPedido ? numeroBR(row[colPalPedido]) : 0,
        hectoPedido: colHectoPedido ? numeroBR(row[colHectoPedido]) : 0,
        pesoPedido: colPesoPedido ? numeroBR(row[colPesoPedido]) : 0,
        origemPedido: colOrigemPedido ? String(row[colOrigemPedido] ?? '').trim() : '',
        statusPedido: colStatusPedido ? String(row[colStatusPedido] ?? '').trim() : '',
        numeroFreteFo: colFreteFo ? cleanOrderNumber(row[colFreteFo]) : '',
        palletsMarcadosTotal: 0,
        skusMarcadosTotal: 0,
        hectoMarcadosTotal: 0,
        itensMarcadosCount: 0,
        itens: [],
      };
      orderMap.set(orderKey, order);
    }

    const item: PuxadaReportItem = {
      id: `${order.pedido}|${codProduto || idx}|${idx}`,
      pedido: order.pedido,
      codProduto,
      produto: produto || codProduto || 'Item sem descrição',
      statusItem: colStatusItem ? String(row[colStatusItem] ?? '').trim() : '',
      complemento: colComplemento ? String(row[colComplemento] ?? '').trim() : '',
      realocacao: colRealocacao ? String(row[colRealocacao] ?? '').trim() : '',
      ordemVenda: colOrdemVenda ? cleanOrderNumber(row[colOrdemVenda]) : '',
      remessa: colRemessa ? cleanOrderNumber(row[colRemessa]) : '',
      dataStatus: colDataStatus ? parsePuxadaDateToIso(row[colDataStatus]) : '',
      palletsPedidoItem: colPalItem ? numeroBR(row[colPalItem]) : 0,
      palletsMarcado: colPalMarcado ? numeroBR(row[colPalMarcado]) : 0,
      skusItem: colSkusItem ? numeroBR(row[colSkusItem]) : 0,
      skusMarcado: colSkusMarcado ? numeroBR(row[colSkusMarcado]) : 0,
      hectoItem: colHectoItem ? numeroBR(row[colHectoItem]) : 0,
      hectoMarcado: colHectoMarcado ? numeroBR(row[colHectoMarcado]) : 0,
      pesoItem: colPesoItem ? numeroBR(row[colPesoItem]) : 0,
    };

    order.itens.push(item);
    order.palletsMarcadosTotal += item.palletsMarcado;
    order.skusMarcadosTotal += item.skusMarcado;
    order.hectoMarcadosTotal += item.hectoMarcado;
    if (isItemMarkedInFactory(item)) {
      order.itensMarcadosCount += 1;
    }
  });

  const orders = Array.from(orderMap.values());
  orders.forEach((order) => {
    order.itens.sort((a, b) => {
      const am = isItemMarkedInFactory(a) ? 1 : 0;
      const bm = isItemMarkedInFactory(b) ? 1 : 0;
      if (am !== bm) return bm - am;
      if (b.palletsMarcado !== a.palletsMarcado) return b.palletsMarcado - a.palletsMarcado;
      return b.palletsPedidoItem - a.palletsPedidoItem;
    });
  });

  return orders.sort((a, b) => {
    if (a.dataPuxada !== b.dataPuxada) return a.dataPuxada.localeCompare(b.dataPuxada);
    return b.palletsMarcadosTotal - a.palletsMarcadosTotal;
  });
}

export function canonicalFactoryKey(name: unknown): string {
  const n = normFab(name)
    .replace(/^\d+\s+/, '') // strip branch prefix like "950 "
    .replace(/^F\s+/, '') // strip leading "F " or "F. "
    .trim();
  return n;
}

export function resolveCanonicalFactory(
  factoryName: string,
  fabricaData?: FabricaProcessed
): string {
  const trimmed = String(factoryName ?? '').trim();
  if (!trimmed) return '';
  const targetKey = canonicalFactoryKey(trimmed);
  if (!targetKey || !fabricaData?.fabOrigens.length) return trimmed;
  const match = fabricaData.fabOrigens.find((f) => {
    const fk = canonicalFactoryKey(f.nome);
    return fk === targetKey || fk.includes(targetKey) || targetKey.includes(fk);
  });
  return match ? match.nome : trimmed;
}

export function buildSkuLookupMap(skus: SkuItem[]): Map<string, SkuItem> {
  const m = new Map<string, SkuItem>();
  const addKey = (raw: string, s: SkuItem, overwrite: boolean) => {
    const k = chave(raw);
    if (!k) return;
    if (overwrite || !m.has(k)) m.set(k, s);
    if (/^\d+$/.test(k)) {
      const stripped = String(Number(k));
      if (stripped && (overwrite || !m.has(stripped))) {
        m.set(stripped, s);
      }
    }
  };
  skus.forEach((s) => {
    addKey(s.sku, s, true);
    addKey(s.codS4, s, false);
  });
  return m;
}

export function lookupSkuByCode(
  skuMap: Map<string, SkuItem> | undefined,
  code: unknown
): SkuItem | null {
  if (!skuMap) return null;
  const rawCode = chave(code);
  if (!rawCode) return null;
  return (
    skuMap.get(rawCode) ??
    (/^\d+$/.test(rawCode) ? skuMap.get(String(Number(rawCode))) : undefined) ??
    null
  );
}

export function lookupHectoByCode(
  hecto: Record<string, HectoEntry> | undefined,
  code: unknown
): HectoEntry | null {
  if (!hecto) return null;
  const rawCode = chave(code);
  if (!rawCode) return null;
  if (hecto[rawCode]) return hecto[rawCode];
  if (/^\d+$/.test(rawCode)) {
    const stripped = String(Number(rawCode));
    if (hecto[stripped]) return hecto[stripped];
  }
  return null;
}

export function getAtlasItemCxPerPallet(item: PuxadaReportItem): number {
  if (item.skusItem > 0 && item.palletsPedidoItem > 0) {
    return item.skusItem / item.palletsPedidoItem;
  }
  if (item.skusMarcado > 0 && item.palletsMarcado > 0) {
    return item.skusMarcado / item.palletsMarcado;
  }
  return 0;
}

export function buildAtlasPalletDivisorMap(
  orders: PuxadaReportOrder[] | undefined,
  skuMap?: Map<string, SkuItem>
): Map<string, number> {
  const m = new Map<string, number>();
  if (!orders?.length) return m;

  const codeVariants = (raw: unknown, skuMatch: SkuItem | null): string[] => {
    const out = new Set<string>();
    const add = (v: unknown) => {
      const k = chave(v);
      if (!k) return;
      out.add(k);
      if (/^\d+$/.test(k)) out.add(String(Number(k)));
    };
    add(raw);
    if (skuMatch) {
      add(skuMatch.sku);
      add(skuMatch.codS4);
    }
    return Array.from(out);
  };

  orders.forEach((order) => {
    const ordToken = cleanOrderNumber(order.pedido);
    order.itens.forEach((it) => {
      const ratio = getAtlasItemCxPerPallet(it);
      if (!(ratio > 0)) return;
      const skuMatch = lookupSkuByCode(skuMap, it.codProduto);
      const codes = codeVariants(it.codProduto, skuMatch);
      const remToken = cleanOrderNumber(it.remessa);

      codes.forEach((c) => {
        if (remToken) m.set(`ord:${remToken}|${c}`, ratio);
        if (ordToken) m.set(`ord:${ordToken}|${c}`, ratio);
        if (!m.has(`cod:${c}`)) m.set(`cod:${c}`, ratio);
      });
    });
  });

  return m;
}

export function lookupAtlasPalletDivisor(
  atlasDivisors: Map<string, number> | undefined,
  code: unknown,
  pedido?: string,
  skuMatch?: SkuItem | null
): number {
  if (!atlasDivisors?.size) return 0;
  const codes: string[] = [];
  const pushCode = (v: unknown) => {
    const k = chave(v);
    if (!k) return;
    codes.push(k);
    if (/^\d+$/.test(k)) codes.push(String(Number(k)));
  };
  pushCode(code);
  if (skuMatch) {
    pushCode(skuMatch.sku);
    pushCode(skuMatch.codS4);
  }
  const pedToken = cleanOrderNumber(pedido);
  if (pedToken) {
    for (const c of codes) {
      const v = atlasDivisors.get(`ord:${pedToken}|${c}`);
      if (v && v > 0) return v;
    }
  }
  for (const c of codes) {
    const v = atlasDivisors.get(`cod:${c}`);
    if (v && v > 0) return v;
  }
  return 0;
}

export function resolvePalletDivisor(
  code: unknown,
  skuMatch: SkuItem | null,
  hecto?: Record<string, HectoEntry>,
  atlasCxPallet?: number,
  atlasDivisors?: Map<string, number>,
  pedido?: string
): number {
  if (typeof atlasCxPallet === 'number' && Number.isFinite(atlasCxPallet) && atlasCxPallet > 0) {
    return atlasCxPallet;
  }
  const fromAtlas = lookupAtlasPalletDivisor(atlasDivisors, code, pedido, skuMatch);
  if (fromAtlas > 0) return fromAtlas;
  const hectoBySku = skuMatch ? lookupHectoByCode(hecto, skuMatch.sku) : null;
  const hectoByRaw = lookupHectoByCode(hecto, code);
  if (hectoBySku?.colV && hectoBySku.colV > 0) return hectoBySku.colV;
  if (hectoByRaw?.colV && hectoByRaw.colV > 0) return hectoByRaw.colV;
  if (hectoBySku?.pl && hectoBySku.pl > 0) return hectoBySku.pl;
  if (hectoByRaw?.pl && hectoByRaw.pl > 0) return hectoByRaw.pl;
  if (skuMatch?.cxPallet && skuMatch.cxPallet > 0) return skuMatch.cxPallet;
  return 0;
}

export function resolveLoadItemMetrics(
  item: PuxadaLoadItem,
  skuMap: Map<string, SkuItem>,
  regua: PuxadaReguaConfig,
  hecto?: Record<string, HectoEntry>,
  atlasDivisors?: Map<string, number>
): ResolvedLoadItemMetrics {
  const skuMatch = lookupSkuByCode(skuMap, item.codProduto);
  const caixas = Number.isFinite(item.caixas) ? Math.max(0, item.caixas) : 0;
  const cxPallet = resolvePalletDivisor(
    item.codProduto,
    skuMatch,
    hecto,
    item.cxPalletAtlas,
    atlasDivisors,
    item.pedido
  );
  const paletes =
    cxPallet > 0
      ? caixas / cxPallet
      : typeof item.paletesManual === 'number' && Number.isFinite(item.paletesManual)
      ? item.paletesManual
      : 0;
  const fatorHecto = skuMatch?.fatorHecto && skuMatch.fatorHecto > 0 ? skuMatch.fatorHecto : 0;
  const hl =
    fatorHecto > 0
      ? caixas * fatorHecto
      : typeof item.hectoManual === 'number' && Number.isFinite(item.hectoManual)
      ? item.hectoManual
      : 0;

  if (!skuMatch || skuMatch.vendaMedia <= 0) {
    return {
      skuMatch,
      caixas,
      cxPallet,
      paletes,
      hl,
      estoqueAtual: skuMatch ? skuMatch.disponivel : null,
      vendaDia: skuMatch ? skuMatch.vendaMedia : 0,
      diasDepois: null,
      reguaStatus: 'sem_giro',
      sobraCaixas: 0,
    };
  }

  const estoqueAtual = skuMatch.disponivel;
  const vendaDia = skuMatch.vendaMedia;
  const diasDepois = (estoqueAtual + caixas) / vendaDia;

  let reguaStatus: ReguaItemStatus = 'na_regua';
  let sobraCaixas = 0;

  if (diasDepois < regua.minimo) {
    reguaStatus = 'curto';
  } else if (diasDepois > regua.maximo) {
    reguaStatus = 'acima';
    sobraCaixas = Math.max(0, Math.round(estoqueAtual + caixas - regua.maximo * vendaDia));
  }

  return {
    skuMatch,
    caixas,
    cxPallet,
    paletes,
    hl,
    estoqueAtual,
    vendaDia,
    diasDepois,
    reguaStatus,
    sobraCaixas,
  };
}

export function summarizeLoad(
  load: PuxadaLoad,
  skuMap: Map<string, SkuItem>,
  regua: PuxadaReguaConfig,
  hecto?: Record<string, HectoEntry>,
  atlasDivisors?: Map<string, number>
): { totalItens: number; totalCaixas: number; totalPaletes: number; totalHl: number } {
  let totalCaixas = 0;
  let totalPaletes = 0;
  let totalHl = 0;

  load.itens.forEach((it) => {
    const m = resolveLoadItemMetrics(it, skuMap, regua, hecto, atlasDivisors);
    totalCaixas += m.caixas;
    totalPaletes += m.paletes;
    totalHl += m.hl;
  });

  return {
    totalItens: load.itens.length,
    totalCaixas,
    totalPaletes,
    totalHl,
  };
}

function isReturnablePackage(emb: string, produto: string): boolean {
  const txt = `${emb} ${produto}`.toUpperCase();
  if (/LONG NECK|LATA|LT|PET|SH\s*C\/|NPAL|MP\s*/i.test(txt) && !/RETORN|GFA|600ML|300ML|1L/i.test(txt)) {
    return false;
  }
  return /RETORN|GARRAFA|GFA|600\s*ML|300\s*ML|1000\s*ML|1\s*L\b/i.test(txt) && !/PET\s*1\s*L/i.test(txt);
}

export function summarizePuxadaConferencia(
  puxada: PuxadaDocument,
  skuMap: Map<string, SkuItem>,
  hecto?: Record<string, HectoEntry>,
  atlasDivisors?: Map<string, number>
): PuxadaConferenciaSummary {
  const productCodes = new Set<string>();
  let totalCaixas = 0;
  let totalPaletes = 0;
  let totalHl = 0;

  let naRegua = 0;
  let acima = 0;
  let curto = 0;
  let semGiro = 0;

  const basketMap = new Map<string, number>();
  const addBasket = (label: string, hl: number) => {
    if (hl <= 0) return;
    basketMap.set(label, (basketMap.get(label) || 0) + hl);
  };

  const vasilhameMap = new Map<string, VasilhameSummaryItem>();

  puxada.cargas.forEach((load) => {
    load.itens.forEach((item) => {
      const metrics = resolveLoadItemMetrics(item, skuMap, puxada.regua, hecto, atlasDivisors);
      const sku = metrics.skuMatch;
      const displayCod = sku ? sku.sku : item.codProduto;
      const codeKey = chave(displayCod) || item.produto;
      productCodes.add(codeKey);
      totalCaixas += metrics.caixas;
      totalPaletes += metrics.paletes;
      totalHl += metrics.hl;

      if (metrics.reguaStatus === 'na_regua') naRegua += 1;
      else if (metrics.reguaStatus === 'acima') acima += 1;
      else if (metrics.reguaStatus === 'curto') curto += 1;
      else semGiro += 1;

      if (sku) {
        const cat = cnCategory(sku.categoria);
        const emb = sku.embalagem.toUpperCase();
        const prodUp = sku.produto.toUpperCase();

        if (cat === 'Cerveja' || cat === 'High End' || cat === 'Chopp') {
          addBasket('Cerveja Total', metrics.hl);
          if (cat === 'High End') {
            addBasket('High End', metrics.hl);
          }
          if (isReturnablePackage(emb, prodUp)) {
            addBasket('Cerveja RGB', metrics.hl);
          } else {
            addBasket('Cerveja OW', metrics.hl);
          }
          if (/600/.test(`${emb} ${prodUp}`)) addBasket('600ml', metrics.hl);
          if (/300/.test(`${emb} ${prodUp}`)) addBasket('300ml', metrics.hl);
          if (/LN|LONG NECK/.test(`${emb} ${prodUp}`)) addBasket('LN Foco', metrics.hl);
        } else if (cat === 'NAB') {
          addBasket('NAB Total', metrics.hl);
          if (/ZERO/.test(prodUp)) addBasket('Refri Zero', metrics.hl);
        } else if (cat === 'Match') {
          addBasket('Match', metrics.hl);
        } else {
          addBasket(cat || 'Outros', metrics.hl);
        }
      } else if (metrics.hl > 0) {
        addBasket('Outros (fora do catálogo)', metrics.hl);
      }

      const embDesc = sku?.embalagem || '';
      if (isReturnablePackage(embDesc, item.produto)) {
        const existing = vasilhameMap.get(codeKey);
        if (existing) {
          existing.caixas += metrics.caixas;
          existing.paletes += metrics.paletes;
        } else {
          vasilhameMap.set(codeKey, {
            codProduto: displayCod,
            produto: sku?.produto || item.produto,
            embalagem: embDesc || 'Retornável',
            caixas: metrics.caixas,
            paletes: metrics.paletes,
          });
        }
      }
    });
  });

  const preferredOrder = [
    'Cerveja Total',
    'NAB Total',
    'Cerveja OW',
    'Cerveja RGB',
    '600ml',
    '300ml',
    'High End',
    'LN Foco',
    'Match',
    'Refri Zero',
  ];

  const entries = Array.from(basketMap.entries()).sort((a, b) => {
    const ia = preferredOrder.indexOf(a[0]);
    const ib = preferredOrder.indexOf(b[0]);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return b[1] - a[1];
  });

  const maxHl = entries.reduce((mx, [, val]) => Math.max(mx, val), 0);
  const hlPorCesta: BasketHlMetric[] = entries.map(([label, hl]) => ({
    label,
    hl,
    pct: maxHl > 0 ? Math.min(100, Math.round((hl / maxHl) * 100)) : 0,
  }));

  return {
    totalCargas: puxada.cargas.length,
    totalProdutos: productCodes.size,
    totalCaixas,
    totalPaletes,
    totalHl,
    reguaCounts: {
      naRegua,
      acima,
      curto,
      semGiro,
    },
    hlPorCesta,
    vasilhames: Array.from(vasilhameMap.values()),
  };
}

export function getMalhaPaletesForFactory(
  fabricaData: FabricaProcessed | undefined,
  factoryName: string
): number | null {
  if (!fabricaData?.dadosFab.length || !factoryName.trim()) return null;
  const target = canonicalFactoryKey(factoryName);
  if (!target) return null;
  const matching = fabricaData.dadosFab.filter((row) => {
    const rf = canonicalFactoryKey(row.fabrica);
    return rf === target || rf.includes(target) || target.includes(rf);
  });
  if (!matching.length) return null;
  const seenSku = new Set<string>();
  let totalDispPal = 0;
  matching.forEach((row) => {
    if (!seenSku.has(row.sku)) {
      seenSku.add(row.sku);
      totalDispPal += Math.max(0, row.dispPal || 0);
    }
  });
  return totalDispPal;
}

export function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createEmptyLoad(numero: number): PuxadaLoad {
  return {
    id: createId('cg'),
    numero,
    fabrica: '',
    placa: '',
    motorista: '',
    motorista2: '',
    dataSaida: '',
    dataPrevisao: '',
    lancadaSistema: false,
    chegou: false,
    chegouEm: '',
    editing: true,
    itens: [],
  };
}

export function getAssignedOrderTokens(puxadas: PuxadaDocument[]): Set<string> {
  const tokens = new Set<string>();
  puxadas.forEach((p) =>
    p.cargas.forEach((c) =>
      c.itens.forEach((it) => {
        const cleaned = cleanOrderNumber(it.pedido);
        if (cleaned) tokens.add(cleaned);
      })
    )
  );
  return tokens;
}

export function isAtlasOrderInAnyCarga(
  order: PuxadaReportOrder,
  assignedTokens: Set<string>
): boolean {
  const orderPed = cleanOrderNumber(order.pedido);
  if (orderPed && assignedTokens.has(orderPed)) return true;
  return order.itens.some((it) => {
    const rem = cleanOrderNumber(it.remessa);
    return Boolean(rem && assignedTokens.has(rem));
  });
}

export function getOrderDistinctRemessas(order: PuxadaReportOrder): string {
  const seen = new Set<string>();
  order.itens.forEach((it) => {
    const rem = cleanOrderNumber(it.remessa);
    if (rem) seen.add(rem);
  });
  return Array.from(seen).join(', ');
}

export interface AtlasItemUnitConversion {
  caixas: number;
  engrOriginal: number | null;
  paletes: number;
  hecto: number;
}

export function resolveAtlasItemUnits(
  item: PuxadaReportItem,
  onlyMarked: boolean,
  skuMatch: SkuItem | null,
  hecto?: Record<string, HectoEntry>
): AtlasItemUnitConversion {
  const useMarked = onlyMarked && (item.skusMarcado > 0 || item.palletsMarcado > 0);
  const rawCaixas = Math.round(useMarked ? item.skusMarcado : item.skusItem);
  const rawPaletes = useMarked ? item.palletsMarcado : item.palletsPedidoItem;
  const rawHecto = useMarked ? item.hectoMarcado : item.hectoItem;
  const atlasCxPerPallet = getAtlasItemCxPerPallet(item);
  const divisor = resolvePalletDivisor(item.codProduto, skuMatch, hecto, atlasCxPerPallet);

  return {
    caixas: rawCaixas,
    engrOriginal: null,
    paletes:
      rawPaletes > 0 ? rawPaletes : divisor > 0 ? rawCaixas / divisor : 0,
    hecto:
      skuMatch && skuMatch.fatorHecto > 0 ? rawCaixas * skuMatch.fatorHecto : rawHecto,
  };
}

export function convertAtlasOrderItemsToLoadItems(
  order: PuxadaReportOrder,
  onlyMarked: boolean,
  skuMap?: Map<string, SkuItem>,
  hecto?: Record<string, HectoEntry>
): PuxadaLoadItem[] {
  const sourceItems = onlyMarked
    ? order.itens.filter((it) => isItemMarkedInFactory(it))
    : order.itens;

  return sourceItems.map((it) => {
    const skuMatch = lookupSkuByCode(skuMap, it.codProduto);
    const resolved = resolveAtlasItemUnits(it, onlyMarked, skuMatch, hecto);
    const atlasCxPerPallet = getAtlasItemCxPerPallet(it);

    return {
      id: createId('it'),
      codProduto: skuMatch ? skuMatch.sku : it.codProduto,
      produto: skuMatch?.produto || it.produto,
      caixas: resolved.caixas,
      pedido: it.remessa || order.pedido,
      ...(atlasCxPerPallet > 0 ? { cxPalletAtlas: atlasCxPerPallet } : {}),
      paletesManual: resolved.paletes,
      hectoManual: resolved.hecto,
    };
  });
}

export function createNewPuxadaDocument(
  numero: number,
  revenda = 'Guarabira',
  presetOrder?: PuxadaReportOrder,
  onlyMarked = true,
  skuMap?: Map<string, SkuItem>,
  fabricaData?: FabricaProcessed,
  hecto?: Record<string, HectoEntry>
): PuxadaDocument {
  const cargas: PuxadaLoad[] = [];
  if (presetOrder) {
    const firstLoad = createEmptyLoad(1);
    firstLoad.fabrica = resolveCanonicalFactory(presetOrder.fabrica, fabricaData);
    firstLoad.placa = ''; // Plate and driver are entered manually
    firstLoad.dataSaida = presetOrder.dataPuxada;
    firstLoad.itens = convertAtlasOrderItemsToLoadItems(presetOrder, onlyMarked, skuMap, hecto);
    cargas.push(firstLoad);
  }

  return {
    id: createId('px'),
    numero,
    revenda,
    status: 'rascunho',
    anotacao: '',
    regua: { ...DEFAULT_PUXADA_REGUA },
    cargas,
    createdAt: new Date().toISOString(),
  };
}

export function loadTempPuxadaState(): TempPuxadaState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...EMPTY_TEMP_PUXADA_STATE };
  }
  try {
    const raw = window.localStorage.getItem(PUXADA_TEMP_STORAGE_KEY);
    if (!raw) return { ...EMPTY_TEMP_PUXADA_STATE };
    const parsed = JSON.parse(raw) as Partial<TempPuxadaState>;
    const puxadas = Array.isArray(parsed.puxadas) ? parsed.puxadas : [];
    const maxNum = puxadas.reduce((m, p) => Math.max(m, Number(p.numero) || 0), 0);
    return {
      fileName: typeof parsed.fileName === 'string' ? parsed.fileName : '',
      importedAt: typeof parsed.importedAt === 'string' ? parsed.importedAt : '',
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      puxadas,
      nextNumber:
        typeof parsed.nextNumber === 'number' && parsed.nextNumber > maxNum
          ? parsed.nextNumber
          : maxNum + 1,
    };
  } catch {
    return { ...EMPTY_TEMP_PUXADA_STATE };
  }
}

export function saveTempPuxadaState(state: TempPuxadaState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(PUXADA_TEMP_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors cleanly for temporary local data
  }
}

export function clearTempPuxadaState(): TempPuxadaState {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(PUXADA_TEMP_STORAGE_KEY);
    } catch {
      // Ignore storage access issues
    }
  }
  return { ...EMPTY_TEMP_PUXADA_STATE };
}
